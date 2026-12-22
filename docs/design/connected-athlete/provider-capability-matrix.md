# Provider capability matrix

*Researched from current official primary sources on 2026-12-21. This matrix is
maintained alongside the provider contract; update it when Garmin/Android
documentation, the Personal API Swagger/client, or our tests change.*

## 1. Official provider routes and constraints

### Garmin Connect Personal API — **optional Android build-flag integration**

- **Official basis:**
  - <https://developer.garmin.com/gc-developer-program/overview/> — “Personal:
    Secure access to your own Garmin Connect data… Activity Data JSON & .FIT,
    Health Data JSON, Women's Health Data JSON. Delivery: Pull only.”
  - <https://developer.garmin.com/gc-developer-program/personal/personal-api/> —
    create a key in Garmin Connect Web
    (<https://connect.garmin.com/app/settings/personalApiToken>), exchange it at
    `POST https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token`
    with `Authorization: ApiKey <key>`.
  - <https://developer.garmin.com/gc-developer-program/personal/personal-faq> —
    personal/hobbyist use; key expires after 30/90/180 days or 1 year; access
    token valid 24h; no refresh token (re-exchange the key); rate limits apply
    but no numeric rate is published; the owner is responsible for securely
    storing retrieved data; commercial use is prohibited by Garmin Terms;
    derived personal insights/recommendations are allowed; attributes may change.
  - Official Garmin example client (Apache-2.0):
    <https://github.com/garmin/connect-personal-api-python> — documents supported
    GET endpoint paths, plain-text JWT token response, and activity ZIP download.
- **What a personal Android app can do:** hold the owner's own generated key in
  Android Keystore, exchange it directly for a 24h bearer token, pull supported
  health JSON and activity summaries/FIT files, and operate without an
  OpenHybrid-hosted backend. This is designed for personal, non-commercial use; each user must review Garmin's terms.
- **What it cannot do:** serve other users/commercial distribution as a public
  feature under the Personal API terms; obtain a secretless OAuth public-client
  flow (the Business programme requires a server and client secret); guarantee
  every Garmin Connect dashboard metric (the FAQ says some attributes/activities
  may be absent); use undocumented web endpoints or scrape Garmin Connect.
- **Isolation decision:** the provider is opt-in at Android build time
  (`openhybrid.garminPersonal=true`) and default-off in public builds. The
  personal APK uses the owner's existing application ID/signing for an in-place
  upgrade, with on-device key setup only. No keys/tokens/health data are embedded
  in the repository or APK.

### Garmin Connect Developer Programme (Business) — **not selected**

- **Official basis:** <https://developer.garmin.com/gc-developer-program/overview/>,
  <https://developerportal.garmin.com/developer-programs/connect-developer-api>,
  Program Start Guide 2.0 (2026-10-28), OAuth2 PKCE spec (2026-10-12),
  Activity API/Health API fact sheets (2026-10-30).
- **Starter Business:** Activity API (JSON/.FIT), Health API (JSON), Training API
  (JSON), Courses API, Women's Health API; **push-only**, no historical data, up
  to 1,000 users, server-to-server HTTPS webhook delivery, OAuth authorization
  code token exchange **must happen on a backend** (no secretless/public client).
- **Enterprise Business:** adds historical data (1 month+), ping/pull, larger
  scale, commercial terms, Training/Courses/Golf options; still server-based and
  contracted.
- **Why not used now:** OpenHybrid intentionally has no backend/account/cloud
  service. A personal, local-only Android app cannot satisfy the business
  programme's server-to-server OAuth/webhook architecture. It is the route for a
  future approved public integration with a backend and legal agreement, not the
  optional Garmin-enabled Android build.

### Garmin FIT SDK and profiles — **used via existing local FIT engine**

- **Official basis:** <https://developer.garmin.com/fit/overview/>,
  <https://developer.garmin.com/fit/get-the-sdk/>,
  <https://developer.garmin.com/fit/file-types>,
  <https://developer.garmin.com/fit/cookbook/decoding-activity-files>,
  <https://github.com/garmin/fit-sdk-tools>. Official SDKs are available for
  C/C++/C#/Java/JavaScript/Python/Objective-C/Swift (21.223.00 current at
  research date); the FIT profile defines global message/field types; Activity
  files use file_id/activity/session/lap/length/event/record plus optional
  device/sensor/developer messages.
- **OpenHybrid use:** existing vendored parser + `js/fit/fit-engine.js` already
  decodes activity records, laps, sets, HR zones, devices, training effect,
  power/cadence/elevation/GPS and streams locally. No new Garmin SDK binary or
  licence was added by this milestone. Personal API activity download returns a
  ZIP whose FIT bytes feed this existing local engine.

### Android Health Connect from Garmin Connect — **fallback and complementary source**

- **Official basis:** Garmin support “Garmin Connect and Health Connect”
  (<https://support.garmin.com/en-US/?faq=JToBEy0jfe6pIygark2Ui5>); Google
  Health & Fitness developer newsletter Aug 2025 (Garmin Connect supports Health
  Connect; Android 14+); Google Health Connect data-types documentation
  (<https://developer.android.com/health-and-fitness/health-connect/data-types>).
- **Documented behaviour:** Garmin Connect writes a one-way export to Health
  Connect on Android 14+ after a watch sync. Garmin's published categories
  include activity data (active/total calories, cycling pedal cadence, distance,
  elevation gained, heart rate, speed, steps, swimming strokes) and wellness
  data (body fat, calories burned, floors climbed, heart rate, sleep, steps/step
  distance, weight). Garmin Connect does not read data back.
- **Important exclusions:** Garmin's Health Connect list does not include Body
  Battery, stress, HRV/HRV status, training load, training readiness, recovery
  time, VO₂ max, SpO₂ or running dynamics (secondary reporting and Garmin's
  published list agree; treat as excluded until confirmed by the owner's
  permission screen). `READ_RESTING_HEART_RATE`/`READ_HEART_RATE_VARIABILITY`
  records can still be present on some devices from other writers — our
  contract requests them explicitly and reports per-field status.
- **OpenHybrid support:** four end-to-end fields — daily steps, resting heart
  rate, HRV RMSSD, sleep (duration + stage totals + source metadata). Permission
  is requested only for selected fields plus history; reads are paged; denial,
  revocation, errors and missing data are distinct; background worker caches a
  bounded 24h snapshot only while permission is granted.

### User-controlled export / file import — **always available**

- Garmin Connect account data export / per-activity `.FIT` download (and other
  providers' FIT exports) continue to work through the existing manual FIT
  import path (20 MB per file, local parsing, IndexedDB streams). This is the
  fallback when a user does not want API access or a field is unavailable.

## 2. Metric capability matrix

Legend: **PAPI** = official Garmin Connect Personal API (personal use, pull,
key + 24h token). **HC** = Garmin Connect → Android Health Connect documented
export. **FIT** = original activity FIT file parsed locally by OpenHybrid's
existing engine. *Device* = expected/possible on a compatible Garmin watch from
Garmin's general feature set, but **owner-device confirmation is NOT RUN**.
**Verification** refers to this repository: “synthetic” = fixture/contract tests
only; “live” = authenticated Garmin account verification **NOT RUN** anywhere
below. No Garmin value is shown as Garmin-provided unless it came from PAPI/HC/FIT.

| Metric | Actual supported provider (official evidence) | Type & units | OpenHybrid handling | Owner-device availability (determinable) | Historical availability | Permission | Verification | Limitations / fallback |
|---|---|---|---|---|---|---|---|---|
| Daily steps | PAPI `dailysummaries` + `stats/steps/daily`; HC documented wellness | count/day | PAPI mapped to `garmin.daily.steps`; HC `steps` series | Expected via FR255 + phone | PAPI range up to key/token window and account data; HC 30d without history permission, longer with it | PAPI key; HC `READ_STEPS` (+ history) | Synthetic mappers + contract tests; live NOT RUN | Phone-only steps miss wrist-only time; HC fallback; conflicts surfaced not averaged |
| Walking/running distance | PAPI `dailysummaries` (`totalDistanceMeters`); HC activity distance | metres → km | PAPI `distanceM`; used in diagnostics/summary | Expected | Same | PAPI key; HC distance permission not requested | Synthetic; live NOT RUN | Garmin daily distance can include non-running movement; not added to run distance totals automatically |
| Resting heart rate | PAPI `dailysummaries` + `dailyHeartRate`; HC `RESTING_HEART_RATE` | bpm | PAPI `restingHR`; HC `restingHR` | Expected | Same | PAPI key; HC `READ_RESTING_HEART_RATE` | Synthetic; live NOT RUN | Single reading noise; personal baseline is the owner's own trend |
| Continuous heart rate | PAPI `dailyHeartRate` endpoint exists; HC heart-rate series exists but not in our contract | bpm samples | PAPI stores only resting/min/max for recent days, not full continuous series | Expected from optical HR | Per-day endpoint; app fetches only recent days | PAPI key | Contract URL test only; live NOT RUN | High-frequency storage intentionally bounded; no all-day chart yet |
| Overnight heart rate | No separate documented PAPI endpoint; may be in daily HR payload | bpm | Not separately ingested | Not determinable | — | — | Not implemented | Do not infer from resting HR |
| Heart rate variability (HRV) | PAPI `hrv/daily/{start}/{end}`; HC `HEART_RATE_VARIABILITY_RMSSD` | ms RMSSD | PAPI `hrv` (last night avg); HC `hrv` | Expected overnight HRV on FR255 | PAPI range; HC 30d/history | PAPI key; HC `READ_HEART_RATE_VARIABILITY` | Synthetic; live NOT RUN | Individual baseline only; measurement conditions matter |
| HRV status | PAPI HRV summary includes status field | status string | Normalized to `balanced`/`unbalanced`/`low`/`high` when present | Expected | Same | PAPI key | Synthetic; live NOT RUN | Proprietary provider interpretation; not counted as an extra independent evidence source alongside raw HRV |
| Sleep duration | PAPI `dailySleepSummariesByDate`; HC `SLEEP` | hours | PAPI `sleepHours`; HC `sleep[].hours` | Expected | PAPI range; HC history | PAPI key; HC `READ_SLEEP` | Synthetic; live NOT RUN | Self-reported wellness sleep remains separate; device duration is not sleep quality |
| Sleep stages | PAPI sleep summaries (deep/light/REM/awake seconds); HC sleep sessions stages | minutes per stage | PAPI `sleepStages`; HC `sleep[].stages` | Expected | Same | PAPI key; HC `READ_SLEEP` | Synthetic mapper + HC mapper tests; live NOT RUN | Stage classification is device-estimated |
| Sleep score | PAPI sleep summaries (`sleepScores`); not in HC list | 0–100 | PAPI `sleepScore` when returned | Expected | Same | PAPI key | Synthetic mapper; live NOT RUN | Proprietary score; never presented as measured sleep quality |
| Stress | PAPI `stats/stress/daily` + daily summaries; HC excluded | 0–100 avg/max | PAPI `stressAvg`/`stressMax` | Expected | Same | PAPI key | Synthetic; live NOT RUN | Proprietary Garmin stress estimate; not a medical measure |
| Body Battery | PAPI `bodyBattery/reports/daily`; HC excluded | 0–100 min/max/at-wake | PAPI `bodyBatteryMin/Max/AtWake` | Expected | Same | PAPI key | Synthetic; live NOT RUN | Proprietary composite; avoid double counting with sleep/HRV |
| Respiration | No Personal API wrapper in official client; Health API business only; HC excluded | breaths/min | Not ingested | Not determinable | — | — | Not implemented | Do not estimate |
| Pulse oxygen (SpO₂) | PAPI `daily/spo2acclimation/{date}`; HC excluded | % avg/min | PAPI recent-day `spo2Avg/Min` | FR255 supports Pulse Ox (device setting dependent) | Per-day endpoint; app fetches recent days only | PAPI key | Synthetic; live NOT RUN | Not a medical oximeter; no continuous chart |
| Weight | PAPI `weight/range/{start}/{end}`; HC `WEIGHT` documented | kg (API grams normalized) | PAPI `weightKg`; HC field not in contract | Scale/phone dependent | PAPI range; HC history | PAPI key | Synthetic mapper; live NOT RUN | Never auto-overwrites OpenHybrid weigh-in log |
| Body fat | PAPI weight records (`bodyFat`); HC documented | % | PAPI `bodyFatPct` | Index/BMI scale dependent | Same | PAPI key | Synthetic; live NOT RUN | Device estimate, not a measurement |
| Body composition | Not documented in Personal API wrapper/Swagger DTOs beyond weight/body fat; HC list limited | — | Not ingested | Not determinable | — | — | Not implemented | Do not estimate muscle/bone/water |
| Active calories | PAPI `dailysummaries`; HC documented activity | kcal | PAPI `activeCalories` | Expected | Same | PAPI key | Synthetic; live NOT RUN | Device estimate; not double counted as a second activity record |
| Resting calories | PAPI daily summary may include `bmrKilocalories`; not separately mapped | kcal | Not separately stored | Expected | Same | PAPI key | Not mapped | Could be added with a real consumer |
| Intensity minutes | PAPI `dailysummaries` moderate/vigorous; HC excluded | minutes (vigorous ×2) | PAPI `moderate/vigorous/intensityMinutes` | Expected | Same | PAPI key | Synthetic; live NOT RUN | Garmin's convention: vigorous counts double |
| VO₂ max | PAPI `metrics/maxmet/daily`; HC excluded | mL/kg/min | PAPI `vo2max` (highest valid sport estimate per day) | FR255 supports running/cycling VO₂ max with conditions | Same | PAPI key | Synthetic; live NOT RUN | Sport-specific; never averaged across sports |
| Training status | Not in official Personal API wrapper/Swagger DTOs; HC excluded | — | Not ingested | — | — | — | Not implemented | Never inferred from ACWR |
| Training readiness | Not in official Personal API wrapper; HC excluded | — | Not ingested | — | — | — | Not implemented | OpenHybrid uses its own readiness model |
| Recovery time | Not a PAPI health endpoint; may appear in FIT session metadata | minutes | Existing FIT engine accepts `recoveryTimeMin` if present | Device/workout dependent | Per FIT file | File access | Existing FIT fixtures; live NOT RUN | Not a Garmin daily health metric |
| Acute training load | Not a PAPI endpoint; may be FIT session field | load units | Existing FIT engine can carry `trainingLoad`; OpenHybrid load model is canonical | Device dependent | Per FIT file | File access | Existing FIT tests; live NOT RUN | Never labelled as Garmin ATL without provider field |
| Chronic training load | Not a PAPI endpoint | — | Not ingested | — | — | — | Not implemented | OpenHybrid computes its own rolling load; not a Garmin value |
| Aerobic training effect | FIT activity session field | 0.0–5.0 | Existing FIT engine extracts `aerobicTrainingEffect` | Expected on FR255 workouts | Per FIT file | PAPI download/file | Existing FIT fixtures; live NOT RUN | Provider estimate |
| Anaerobic training effect | FIT activity session field | 0.0–5.0 | Existing FIT engine extracts `anaerobicTrainingEffect` | Expected | Per FIT file | PAPI download/file | Existing FIT fixtures; live NOT RUN | Many activities omit it |
| Lactate threshold | Not documented in Personal API wrappers; may be FIT/user metrics | — | Not ingested | Device/accessory dependent | — | — | Not implemented | Do not estimate from pace/HR |
| Activity summaries | PAPI `activities/search/activities` (+ activity detail); HC exercise records not in contract | JSON summary | PAPI normalized summaries; paged search; idempotent by provider id | Expected | Range query; complete-list deletion detection only for fetched range | PAPI key | Synthetic extraction + ingestion tests; live NOT RUN | Edited activities non-destructively updated; deleted source never deletes OpenHybrid history |
| Original activity files | PAPI `download-service/files/activity/{id}` (ZIP with FIT) | ZIP → FIT bytes | Downloaded on-device, unzipped with caps, parsed by existing FIT engine | Expected | Per activity | PAPI key | ZIP extraction JVM tests; synthetic FIT ingestion; live NOT RUN | 40 MB download/20 MB FIT cap; no upload of files |
| GPS routes | FIT record positions | lat/lng | Existing FIT engine stores bounded generalised route in local IndexedDB | Expected for outdoor activities | Per FIT file | PAPI download/file | Existing FIT tests; live NOT RUN | Stored locally; diagnostics/export exclude precise coordinates; route privacy controls preserved |
| Elevation | FIT session/record altitude/ascent/descent | metres | Existing FIT engine summary/stream | Expected (barometric altimeter) | Per FIT file | PAPI download/file | Existing FIT tests; live NOT RUN | Device/terrain dependent |
| Heart rate zones | FIT session `timeInHrZone`; PAPI `heartRateZones/v2` exists | seconds/zone | FIT zones displayed in activity detail; account zones endpoint not fetched | Expected | Per FIT file | PAPI key/file | Existing FIT fixtures; live NOT RUN | Zones may be device-configured; missing zones not invented |
| Running dynamics | FIT session/record developer & standard fields | mm/ms/% etc. | Existing FIT engine parses when present | FR255 supports some dynamics; advanced fields may need HRM-Pro/strap | Per FIT file | PAPI download/file | Existing FIT fixtures; live NOT RUN | Many watches/straps do not record; empty fields hidden |
| Cycling power | FIT record/session power fields | watts | Existing FIT engine parses; activity detail shows when present | Needs power meter/smart trainer | Per FIT file | PAPI download/file | Existing FIT tests (cycling fixture); live NOT RUN | FR255 itself does not measure power; sensor-dependent |
| Cadence | FIT record/session cadence (run/cycling) | spm/rpm | Existing FIT engine parses | Expected running/cycling (sensor for cycling) | Per FIT file | PAPI download/file | Existing FIT tests; live NOT RUN | Walk/strength cadence not displayed as running cadence |
| Laps and intervals | FIT lap/length/event messages | lap list | Existing FIT engine stores laps/lengths and shows splits/laps | Expected | Per FIT file | PAPI download/file | Existing FIT tests; live NOT RUN | Paused/multisport sessions preserved |
| Recorded strength activity information | FIT strength session/set messages; PAPI activity summary | sets (time/HR, limited exercise codes) | Strength recording enriches a matched OpenHybrid workout (HR/zones/duration/calories/TE/sensor streams) or becomes an external activity with no invented exercises/sets | Device strength profile | Per FIT file | PAPI download/file | Synthetic strength FIT attach/unmatched tests; live NOT RUN | OpenHybrid never loses authority for exercise identity/order/sets/reps/load/RIR/RPE/PRs/progression; no exercise names guessed from category codes |
| Device and recording metadata | FIT file_id/device_info/sensor messages; PAPI activity summary device fields | manufacturer/product/software/sensors | Existing FIT recording summary (bounded; no serial exposure in diagnostics/export) | Expected | Per FIT file | PAPI download/file | Existing FIT tests; live NOT RUN | Serial numbers/raw identifiers excluded from diagnostics; privacy-safe |
| Women's Health | PAPI officially includes Women's Health JSON endpoints (menstrual cycle summary/day view) | JSON | Not ingested in this programme | Device/account dependent | Per API | PAPI key | Not implemented | Out of current strength/hybrid scope; documented for future explicit approval |

## 3. Fallback and honesty rules

1. A metric absent from PAPI and HC stays **absent** — never estimated from
   heart rate, pace or another provider field.
2. When Garmin and Health Connect both have a date, the preferred source wins;
   the alternative is kept for conflict detection and the pair is never averaged.
3. Provider freshness is explicit: stale readings are not treated as current or
   as zero/poor recovery.
4. The sanitized diagnostic export contains counts/dates/sources/errors, not
   health values, credentials, activity titles or precise location.
5. Owner-device and live-account verification remain human gates; synthetic
   fixtures only prove contract/mapping/ingestion behaviour.
