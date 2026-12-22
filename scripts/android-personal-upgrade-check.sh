#!/usr/bin/env bash
# =============================================================================
# REAL-DEVICE / EMULATOR ANDROIDKEYSTORE + IN-PLACE UPGRADE CHECK
#
# Runs the instrumentation tests in android/app/src/androidTest against a
# connected device/emulator using adb:
#   1. genuine AndroidKeyStore credential tests (key generation, encrypt/
#      decrypt, persistence, token expiry, replacement, secure deletion,
#      existing app-data preservation);
#   2. a real process restart (force-stop between two instrumentation runs)
#      proving API key + cached token survive;
#   3. optionally an in-place APK upgrade from --base-apk to --upgrade-apk,
#      proving existing app data survives `adb install -r` and the corrected
#      store works after the upgrade.
#
# Build the debug APKs first:
#   (cd android && gradle assembleDebug assembleDebugAndroidTest)
# Then run:
#   scripts/android-personal-upgrade-check.sh --base-apk <previous-debug.apk>
# or restart-only:
#   scripts/android-personal-upgrade-check.sh
#
# The script is destructive to the connected device's openHybrid install
# (uninstalls it at start and end unless --keep is passed). Never use it on a
# device holding real athlete data without a backup.
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/Library/Android/sdk}}"
ADB="${ADB:-$SDK/platform-tools/adb}"
APP_APK="$ROOT/android/app/build/outputs/apk/debug/app-debug.apk"
TEST_APK="$ROOT/android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
BASE_APK=""
SERIAL="${ANDROID_SERIAL:-}"
KEEP=0
PACKAGE="app.openhybrid.android"
TEST_PACKAGE="app.openhybrid.android.test"
RUNNER="$TEST_PACKAGE/androidx.test.runner.AndroidJUnitRunner"

usage() {
  sed -n '2,25p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --base-apk) BASE_APK="${2:-}"; shift 2 ;;
    --upgrade-apk) APP_APK="${2:-}"; shift 2 ;;
    --test-apk) TEST_APK="${2:-}"; shift 2 ;;
    --serial) SERIAL="${2:-}"; shift 2 ;;
    --adb) ADB="${2:-}"; shift 2 ;;
    --keep) KEEP=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

[[ -x "$ADB" ]] || { echo "adb not found at $ADB (set ANDROID_SDK_ROOT or --adb)" >&2; exit 1; }
[[ -f "$APP_APK" ]] || { echo "Upgrade APK not found: $APP_APK" >&2; exit 1; }
[[ -f "$TEST_APK" ]] || { echo "Instrumentation test APK not found: $TEST_APK" >&2; exit 1; }
if [[ -n "$BASE_APK" ]]; then
  [[ -f "$BASE_APK" ]] || { echo "Base APK not found: $BASE_APK" >&2; exit 1; }
fi

if [[ -n "$SERIAL" ]]; then
  ADB_CMD=("$ADB" -s "$SERIAL")
else
  ADB_CMD=("$ADB")
fi

adb_shell() { "${ADB_CMD[@]}" shell "$@"; }

instrument() {
  local phase="$1" class_name="$2" output
  echo "→ am instrument $class_name ($phase)"
  output="$(adb_shell am instrument -w -e openhybridPhase "$phase" -e class "$class_name" "$RUNNER" 2>&1)"
  echo "$output"
  if ! printf '%s\n' "$output" | grep -qE 'OK \([0-9]+ test'; then
    echo "Instrumentation phase failed: $phase" >&2
    exit 1
  fi
}

version_code() {
  adb_shell dumpsys package "$PACKAGE" | grep -m1 'versionCode=' | sed 's/^ *//' || true
}

cleanup() {
  if [[ "$KEEP" -eq 0 ]]; then
    "${ADB_CMD[@]}" uninstall "$TEST_PACKAGE" >/dev/null 2>&1 || true
    "${ADB_CMD[@]}" uninstall "$PACKAGE" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

echo "Resetting test install on device (synthetic data only)…"
"${ADB_CMD[@]}" uninstall "$TEST_PACKAGE" >/dev/null 2>&1 || true
"${ADB_CMD[@]}" uninstall "$PACKAGE" >/dev/null 2>&1 || true

if [[ -n "$BASE_APK" ]]; then
  echo "Installing base debug APK (pre-upgrade)…"
  "${ADB_CMD[@]}" install -t "$BASE_APK"
  echo "Base: $(version_code)"
  "${ADB_CMD[@]}" install -t "$TEST_APK"
  instrument "upgrade-seed" "app.openhybrid.android.GarminCredentialUpgradeSeedInstrumentedTest"
  adb_shell am force-stop "$PACKAGE"
  echo "Upgrading in place with adb install -r…"
  "${ADB_CMD[@]}" install -r -t "$APP_APK"
  echo "Upgraded: $(version_code)"
  "${ADB_CMD[@]}" install -r -t "$TEST_APK"
  instrument "upgrade-verify" "app.openhybrid.android.GarminCredentialRestartVerifyInstrumentedTest"
  adb_shell am force-stop "$PACKAGE"
else
  echo "Installing debug APK and instrumentation test APK…"
  "${ADB_CMD[@]}" install -t "$APP_APK"
  "${ADB_CMD[@]}" install -t "$TEST_APK"
fi

# Warm the freshly installed debug package once so ART verifies the AndroidX
# startup classes before the instrumentation runner attaches under its startup
# timeout (emulator-only; synthetic install).
adb_shell am start -W -n "$PACKAGE/.MainActivity" >/dev/null 2>&1 || true
sleep 2
adb_shell am force-stop "$PACKAGE"
adb_shell cmd package compile -m quicken "$PACKAGE" >/dev/null 2>&1 || true

echo "Running genuine AndroidKeyStore credential instrumentation tests…"
app_output="$(adb_shell am instrument -w -e class app.openhybrid.android.GarminCredentialStoreInstrumentedTest "$RUNNER" 2>&1)"
echo "$app_output"
if ! printf '%s\n' "$app_output" | grep -qE 'OK \([0-9]+ test'; then
  echo "AndroidKeyStore instrumentation tests failed." >&2
  exit 1
fi

echo "Running durable staged-sync and metadata instrumentation tests…"
staged_output="$(adb_shell am instrument -w -e class app.openhybrid.android.GarminStagedSyncInstrumentedTest "$RUNNER" 2>&1)"
echo "$staged_output"
if ! printf '%s\n' "$staged_output" | grep -qE 'OK \([0-9]+ test'; then
  echo "Garmin staged-sync instrumentation tests failed." >&2
  exit 1
fi

echo "Seeding credentials, force-stopping and verifying in a fresh process…"
instrument "restart-seed" "app.openhybrid.android.GarminCredentialRestartSeedInstrumentedTest"
adb_shell am force-stop "$PACKAGE"
instrument "restart-verify" "app.openhybrid.android.GarminCredentialRestartVerifyInstrumentedTest"

echo "PASS — AndroidKeyStore instrumentation${BASE_APK:+, in-place APK upgrade} and process-restart persistence verified."
