// @ts-check
// =============================================================================
// EXPORT SANITIZATION (device-local data)
// -----------------------------------------------------------------------------
// Backups and exports carry portable training data and preferences, never
// device-local map tile consent or dashboard presentation/layout preferences.
// Portable dashboard layout transfer is a separate explicit opt-in action.
// =============================================================================
import { stripDeviceLocalMapConsentForExport } from '../map/map-preferences.js';
import { stripDeviceLocalDashboardForExport } from '../ui/customize.js';

/** Strip device-local fields for a portable backup/export without mutation. */
export function stripDeviceLocalForExport(state) {
  return stripDeviceLocalDashboardForExport(stripDeviceLocalMapConsentForExport(state));
}
