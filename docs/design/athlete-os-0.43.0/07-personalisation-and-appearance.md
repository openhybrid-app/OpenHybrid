# 07 — M1: Personalisation and visual customisation

*Status: proposed. Prototype evidence: `01-home-*`, `02-home-photo-*`,
`15-appearance-*`, `alt-background-options-*`; live routes `#/home`,
`#/home-photo`, `#/appearance`, `#/home-background-options`.*

## 1. Scope and non-negotiable preservation

*Implementation status: M1 is implemented on `opencode/0.43.0-m1-personalisation`;
see [M1-PERSONALISATION.md](M1-PERSONALISATION.md) for code, tests, gallery and
measured evidence. This document remains the design contract; sections below
record the implemented shape where the original proposal changed (no schema
v25, dedicated `HybridAppearanceDB`, actual preset fields).*

M1 completes the shipped Studio 3.0 personalisation without creating a second
theme system or compromising Studio/accessibility:

- Extend existing `settings.studio3` (`js/theme/tokens.studio3.js`,
  `js/theme/tokens.js`, `js/studio3/runtime.js`, `js/studio3/appearance-page.js`)
  and the existing `settings.textSize`, `settings.ui`, `settings.reducedMotion`
  owners. Do not add a parallel appearance store.
- Preserve all 0.42.1 appearance modes, 12 accents + custom hex, surface style,
  seasonal windows/art/animations/opt-out, text size, reduced motion, existing
  launcher icon selections and Android repair behaviour.
- Preserve Studio tokens, typography, flat/divider surfaces, chart/data
  semantics and existing navigation (New five-item default Home | Train | History |
  Analytics | Plans, optional four-item mode and Classic). New features are
  preferences, not a visual redesign.
- Every choice is **device-local by default**, reversible, and separated from
  training data; nothing is uploaded.

## 2. Appearance

### 2.1 Themes, accents, seasons

| Feature | Proposal | Guardrails |
| --- | --- | --- |
| Light / Dark / System / AMOLED | Keep exactly as Studio 3.0; audit every new surface in all four modes | System follows OS; AMOLED keeps true `#000` canvas with raised charcoal surfaces; semantic status colours unchanged |
| 12 accents + custom hex | Keep 12 curated accents and validated custom colour; add contrast-calculated text/action tokens for any newly themed surface | Derivation stays in one pure owner (`tokens.studio3.js`); contrast audit must pass on all new components; custom input validated/normalised; no stored raw CSS |
| Additional professionally designed palettes | Do not add a competing palette set. Studio's 12 accents + surface tint already cover personality; if owner later wants more named palettes, they must map through the same semantic tokens and pass contrast audit | Avoid brand drift/palette proliferation |
| Seasonal themes (incl. Christmas) | Keep existing windows/art/intensity/animations and `showDuringWorkouts` opt-out; audit performance-off state; ensure seasonal accents never change semantic domains or controls | Off by default; optional Birthday requires stored birthday; animation respects reduced motion; art local/inline/LICENCE-clean |
| Typography and density | Keep existing text sizes (Default/Large/Extra large) and system font stack; add **Density** `comfortable` / `compact` for list/card spacing where meaningful; ensure primary touch targets remain ≥44 px and 200% reflow still passes | No remote font; no font-size below readable floor; density is device-local presentation, doesn't hide critical metadata |
| Reduced motion | Preserve System/Reduce/Full selection; new motion (photo preview, presets) respects it; no automatic/looping animation | Test `prefers-reduced-motion` and `html[data-reduced-motion]` |

### 2.2 Contrast and theming contract

- Reuse `ensureReadable`/contrast helpers from `tokens.studio3.js`; expose a
  visible contrast readout in Appearance (prototype shows `AA 12.5:1` for the
  selected accent on current surfaces).
- Any new surface must consume semantic tokens (`--bg`, `--surface-1..3`,
  `--text*`, `--accent*`, `--action-*`, `--divider`, status/data tokens).
- `npm run contrast:audit` and `theme:guard` remain gates; new CSS must not add
  hard-coded colour literals except in the token owner/evidence where existing
  rules allow.
- Personal backgrounds use a fixed dark scrim independent of Light/Dark so
  contrast is predictable; the preview reports actual calculated contrast.

## 3. Personal backgrounds

### 3.1 UX flow (prototype `#/home-photo`)

1. Settings → Appearance & personalisation → **Home background photo** opens a
   preview with the current Home hero and controls.
2. **Choose photo** opens the platform file picker (`accept="image/*"`; on
   Android the system picker/photo picker; no direct filesystem path exposed).
3. After decode, show a crop/focus/scale editor (pan/zoom with sliders and
   accessible focus controls; separate **mobile** and **desktop** focus
   positions optional; independent crop framing per breakpoint).
4. Controls: Dimming (0–85%, constrained to keep contrast), Blur (0–12 px),
   Overlay/scrim style (Studio default dark scrim; no arbitrary colours in
   v1), focus X/Y, show on Home toggle, Reset, Remove/Restore default, Cancel/
   Save. Live preview updates without writing persistent state.
5. Save writes image blob + metadata atomically; Cancel/Back leaves previous
   background untouched (no writes on cancel). Remove asks confirmation where
   appropriate and offers Undo in the editor; removing an image frees blob when
   no longer referenced.
6. **Contrast guard:** live calculated minimum contrast; Save is disabled with
   inline explanation if text over the hero would fail 4.5:1. No silent slider
   overrides.

Prototype interaction evidence: dimming/blur sliders update live, focus sliders
work, photo picker sheet selects synthetic variants, Remove restores Studio
surface, Restore returns hero; 3 background treatment alternatives compared
(full-bleed hero recommended, contained card, subtle top wash).

### 3.2 Image processing and storage

| Concern | Proposal |
| --- | --- |
| Accepted input | `image/jpeg`, `image/png`, `image/webp`, `image/heic`/`heif` where browser/Android decode supports (fallback error if unsupported); reject animated/GIF/SVG uploads; max input file e.g. 25 MB before decode |
| Orientation/EXIF | Use `createImageBitmap`/`Image` + canvas/`OffscreenCanvas`; respect orientation; **re-encode** to strip EXIF/GPS/device metadata (privacy requirement); optionally verify no metadata chunks survive |
| Output | Max edge 2048 px; WebP quality ~82 with JPEG fallback; keep aspect ratio; store only the re-encoded bytes; target typically 150–600 KB, hard cap 12 MB per stored image |
| Storage location | **Implemented:** dedicated IndexedDB database `HybridAppearanceDB` (demo-namespaced via `demoDatabaseName`), store `backgrounds` keyed by opaque `bg_…` id. `HybridTrainingDB` is untouched (no v5→v6 bump). Blobs never enter `appState`/localStorage; metadata is bounded under `settings.studio3.backgrounds`. Prototype remains a local SVG fixture only. |
| Metadata in state | `settings.studio3.appearance.backgrounds` (or new additive `settings.studio3.backgrounds` versioned shape): { enabled, mediaId, mime, width, height, bytes, sha256?, fit/scale, mobileFocus, desktopFocus, dim, blur, scrim, updatedAt }. Local-only; never includes base64 image |
| Limits | At most 3 stored background images per device (current + previous choices), total appearance media cap 24 MB; check `navigator.storage.estimate()`/quota before write; show clear error if quota exceeded and keep previous image |
| Backup/export | Backgrounds are **not** in automatic sync. Full export includes background **only when the athlete opts in** (`Include appearance photos` checkbox in backup sheet explaining size/privacy); standard appearance metadata may be included without blobs but must not create broken state on restore. Encrypted backup preserves opt-in; restore validates metadata/blob matches and offers re-pick if missing |
| Sync | Explicitly device-local; never synced by default (window size, orientation, device-specific framing/dimming). If later “sync appearance” requested, it requires separate decision; do not include images in entity sync |
| Removal/cleanup | Removing or replacing triggers GC of unreferenced blobs; deleting profile/demo reset clears media; failed save leaves old tokens intact; no orphan accumulation (mirror existing photo-library cleanup pattern) |
| Failure states | Decode failure, unsupported format, too large, quota, storage unavailable, background image missing after restore → keep/default Studio surface + clear inline message, never broken Home |

### 3.3 Accessibility and safety

- Background is decorative; accessible name/label describes “Home background
  photo (decorative)” and no information is conveyed only by the image.
- Hero text remains real text with sufficient contrast; touch targets/readable
  controls unaffected; blur/dim not applied to interactive overlays.
- No photo upload, remote processing, AI tagging or location extraction.
- A user's private photograph stays in app-private storage; screenshot/share
  features must not accidentally include the Home background when sharing a
  workout unless the existing share flow intentionally renders a Studio template
  (Workout Share Studio remains separate and does not pull Home background).

## 4. Android launcher icons

### 4.1 Existing capability to preserve

- 9 existing device-local icons (`original`, `studio`, `midnight`, `arctic`,
  `signature-teal`, `performance-blue`, `stealth`, `christmas`, `halloween`)
  implemented as `activity-alias` entries targeting `MainActivity` plus
  `Studio3LauncherIconBridge.kt` (safe switching, verification, rollback, launch
  `repair()`), `pnpm/Studio3` preview page in web is preview-only.
- Existing icons are official/approved project art; do not replace or alter
  their look without owner design approval. Preserve selections across upgrades
  and never leave zero or duplicate enabled launcher entries.

### 4.2 Implemented 0.43.0 additions

- **Adaptive variants:** add light, dark and monochrome/themed adaptive icon
  layers (`ic_launcher_*` foreground/background/monochrome) using existing icon
  visual language; Android 13+ themed icons supported via monochrome layer.
  `minSdk 26` so adaptive icons apply to all supported devices.
- **Seasonal icon options (implemented):** added New Year, Easter and Birthday
  icons (12 total); every icon has adaptive XML plus background/foreground/
  monochrome vector drawables. Optional seasonal automatic icon switching is
  **off by default** (`season.iconAuto`), uses the calendar windows (and
  opted-in birthday), preserves the chosen base icon in storage and restores it
  outside windows through the verified native switch. Web/PWA remains
  preview-only.
- **Safe switching/recovery contract:**
  1. Only one launcher alias enabled at a time; package manager calls
     enable target → verify enabled state via `getComponentEnabledSetting` →
     disable previous; continue only when verified; on failure re-enable
     previous and report failure without saving preference.
  2. `repair()` on every launch detects zero/multiple enabled aliases and
     restores the saved/ original icon.
  3. Upgrade migrations add new aliases `enabled=false` and keep existing
     enabled alias; no duplicate/missing icon after in-place upgrade.
  4. If the launcher app caches icons, the bridge does not promise immediate
     visual refresh; UI explains it may take a moment; retry/verify supported.
  5. Web/PWA shows preview only and never changes an icon. Backup/restore on a
     different device stores the preference but native reconciliation only
     applies the saved icon when the same platform/compatible icon exists;
     otherwise falls back to original with honest status (existing
     `syncNativeLauncherIconPreference` pattern).
- **Verification:** JVM unit tests for alias selection/state; instrumentation
  tests on API 26–36 emulator for enable/disable/repair/upgrade; physical Pixel
  8 Pro gate for launcher appearance/cache and each new variant. New icons also
  need a licence/ownership record in `NOTICE.md`/design docs.

## 5. Dashboard personalisation

Build on `js/ui/customize.js` (`HOME_CARDS`, `HOME_SECTION_GROUPS`,
`orderedCards`, `moveCard`, `resetSurface`, `settings.ui`), the Classic/New
dashboard preference, and the 0.42.1 restored Home modules.

| Feature | Design | Data/guardrails |
| --- | --- | --- |
| Drag-and-drop ordering | Pointer/touch drag handles in Customise Home, with live position feedback; existing 44 px up/down move buttons remain as the keyboard/accessible equivalent | Writes ordered ids to `settings.ui.home.order`; no new card-id catalogue; reduced motion disables animation only |
| Widget visibility | Existing toggles + grouped Studio 3.0 sections; pinned weekStrip can be hidden but stays pinned; readiness/Today action/safety alerts cannot be hidden | Hidden never deletes data; deep links still work; at least Today/safety remain; Reset with Undo |
| Compact / expanded cards | Implemented card size standard/compact/spacious for New dashboard cards plus existing Classic Home preview density standard/compact; Today remains expandable as 0.42.1 requires | Bounded `settings.ui.home.cardSize` and existing `previewDensity`; default standard preserves current state; CSS adjusts spacing only, never values, targets or data |
| Adjustable card sizes (implementation note) | Implemented as global card size (standard/compact/spacious) and quick-action/greeting layout controls; per-card 12-col span presets are not added in M1 (deferred to M2 desktop work if needed) | Constrained global choice under `ui.home.cardSize`; Today/safety remain full-width and protected |
| Quick actions | Reorder/hide optional quick actions (weigh-in, check-in, empty workout, log activity, log past, active fast, Log food when module enabled); Today primary pinned | Existing actions preserved; keyboard reorder; no control duplication with dock |
| Personalised greeting | Use stored profile first name (never fabricated); optional greeting style/“show greeting” preference; date/locale aware; no emoji chrome | No new personal data collection; missing name falls back to “Good morning” or wordmark; settings copy explicit |
| Curated layout presets (implemented) | Seven layout-only starting layouts: Balanced, Strength, Running & endurance, Hybrid, Conditioning, Motorsport, Minimal. Existing experience presets (`strength`, `hybrid`, `running`, `custom`) remain unchanged. | `HOME_PRESET_DEFS` + `applyHomePreset` map to canonical `ui.home` fields, existing dashboard card order/hidden and Studio home display; never touch programmes, history, goals or calculations |
| User-defined dashboard presets (implemented) | Save named snapshots of current Home layout/presentation (card order/visibility, card size, Classic density, quick-action order/visibility, greeting flag, New-dashboard card order/hidden, Studio home display values, optional background id); apply, duplicate, rename, delete+Undo, reset to default | Stored under `settings.ui.home.presets` bounded to **12** custom presets; names sanitised ≤48 chars, unique case-insensitive; validation repairs/drops invalid ids; saved metadata only (never binaries) in backup/export; device-local by default; applying never touches records |
| Restore/reset | Per-area Reset restores Studio defaults with Undo; Reset all appearance/layout separated from reset data | Reset uses existing `resetSurface` semantics; no hidden destructive data action |

Avoid a settings maze: all Home layout/customisation lives in one Customise
Home page reached from the Home sliders icon; Appearance holds theme/icons/
backgrounds; presets are a disclosure inside Customise Home, not a new top-level
settings category.

## 6. Canonical storage ownership (R3 resolved)

- **Home layout configuration** is owned by the existing canonical
  `settings.ui.home` (`js/ui/customize.js` + settings store): order, hidden,
  card compact/expanded display, meaningful card span/size, quick-action order/
  visibility, named dashboard presets and greeting presentation. Presets live
  under `settings.ui.home.presets` as bounded saved snapshots; applying one
  writes the canonical fields in one validated transaction, never a second
  authoritative store.
- **Appearance** is owned by the existing Studio owner
  `settings.studio3` (`js/theme/tokens.studio3.js`, `studio3/runtime.js`):
  mode, accent/custom hex, surface style, density, seasonal prefs, app icon and
  seasonal auto-icon, background metadata (blob in local binary store), and the
  already-shipped `studio3.home.readinessMode`/`metrics` display preferences.
  Presets capture those display values as saved snapshots but current authority
  remains canonical.
- **Backup/migration/merge/restore:** both owners are validated additive
  preference shapes; existing v24 validation/normalisation is extended without
  a schema bump for M1 (no new root data required). Import/merge/restore keep
  device-local appearance/background metadata according to the existing
  device-local preference policy; an explicit full backup may include
  preference metadata (and opt-in background blobs per D3); reset uses the
  owning surface with Undo; future sync treats both owners as device-local by
  default unless explicitly opted in.

## 7. Data model additions (proposed; additive schema v25 assessment)

```ts
// settings.studio3 v2 (device-local preference extension; validated/migrated)
interface Studio3PrefsV2 {
  version: 2;
  appearance: {
    mode: 'system' | 'light' | 'dark' | 'black';
    accent: string;            // existing 12 + 'custom'
    customHex: string;
    surfaceStyle: 'neutral' | 'tinted';
    recent: string[];
    density: 'comfortable' | 'compact';          // new
    backgrounds: {                               // new; device-local
      enabled: boolean;
      mediaId: string | null;                    // opaque IndexedDB key
      mime: 'image/webp' | 'image/jpeg' | null;
      width: number; height: number; bytes: number;
      sha256?: string;
      mobileFocus: { x: number; y: number; scale: number }; // 0..1 / ≥1
      desktopFocus: { x: number; y: number; scale: number } | null;
      dim: number;                               // 0..85 constrained
      blur: number;                              // 0..12
      scrim: 'studio';
      updatedAt: string;
    };
  };
  home: { readinessMode: ...; metrics: string[]; presets: HomePreset[] }; // additive
  // existing season/appIcon kept unchanged
}
// settings.ui.home adds cardStyles map only; existing order/hidden remain canonical.
```

No new storage key for appearance; IndexedDB `appearanceMedia` store holds
blobs. Migration v24→v25 normalizes `studio3` version 2/defaults additively and
preserves existing values; import/merge/restore sanitize shape and repair
invalid ids; older app versions still read version-1 fields? Forward
compatibility: v25 migrations in later app versions only; older clients must
treat unknown fields safely (existing import/export pattern) and not crash.

## 8. M1 acceptance criteria (implementation gate)

- **AC-M1-1:** Existing 0.42.1 appearance choices (all modes/accents/surface/
  seasons/text size/reduced motion/launcher icons) survive upgrade and behave
  identically; existing Studio 3.0 tests/contrast audit pass.
- **AC-M1-2:** All new surfaces/pages pass `theme:guard`, `contrast:audit`,
  Light/Dark/AMOLED visual inspection and 200% text at 320/360/390/412; no
  horizontal scroll or clipped control; 44 px targets measured.
- **AC-M1-3:** Choosing a photo shows live preview; Cancel/Back makes zero
  persistent writes; Save strips metadata, caps size, stores blob in IndexedDB
  and metadata in appState; quota/decode/unsupported failures keep old
  background and explain inline; Remove/Restore/Undo work.
- **AC-M1-4:** Background contrast is maintained with a theme-aware scrim and
  surface panels and is verified in Light/Dark/AMOLED; the photo never uploads,
  never appears in sync or ordinary backups, and travels only via the explicit
  opt-in background pack (missing blobs surface recovery).
- **AC-M1-5:** Dashboard reorder/visibility/compact-expanded/quick actions/
  presets write only presentation prefs; Today/safety/History/record data
  unchanged; reset/Undo restores exact prior layout; invalid/legacy ids repaired.
- **AC-M1-6:** Android launcher icon switching/repair/upgrade tests pass for
  existing and new variants with one enabled alias; physical device gate
  completed before release; web preview never triggers native change.
- **AC-M1-7:** Backup/export/import/merge/restore round-trips additive v24
  preferences and optional background pack metadata without leaking
  device-local data or breaking older backups; validation/merge/recovery tests
  cover malformed settings; no data writes on cancel.
