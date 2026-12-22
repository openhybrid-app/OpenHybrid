// @ts-check
// =============================================================================
// BUNDLED PROGRAMME EXERCISE FREQUENCY (js/exercises/program-frequency.js)
//
// Pure helper shared by alternative ranking, catalogue curation and coverage
// reports. It counts how often each canonical exercise appears in the bundled
// plan/template catalogue; it never invents programme usage or personal data.
// =============================================================================
import { PROGRAMS } from '../constants.js';
import { PROGRAM_CATALOG } from '../programs/catalog.js';
import { resolveExercise } from './catalog.js';

let cached = null;

/**
 * @returns {{ byId: Map<string, number>, byName: Map<string, number>, programs: number, references: number, unresolved: string[] }}
 */
export function bundledProgramFrequency() {
  if (cached) return cached;
  const programs = [...Object.values(PROGRAMS), ...PROGRAM_CATALOG];
  const byId = new Map();
  const byName = new Map();
  const unresolved = new Set();
  let references = 0;
  for (const program of programs) {
    for (const day of Object.values(program?.days || {})) {
      for (const raw of Array.isArray(day?.lifts) ? day.lifts : []) {
        references += 1;
        const item = resolveExercise(raw);
        if (!item) {
          unresolved.add(String(raw));
          continue;
        }
        byId.set(item.id, (byId.get(item.id) || 0) + 1);
        byName.set(item.name, (byName.get(item.name) || 0) + 1);
      }
    }
  }
  cached = { byId, byName, programs: programs.length, references, unresolved: [...unresolved].sort() };
  return cached;
}

/** Frequency for a canonical id/name, or 0. */
export function bundledProgramCount(value) {
  const item = resolveExercise(value);
  if (!item) return 0;
  return bundledProgramFrequency().byId.get(item.id) || 0;
}

/** Unique resolved canonical exercise IDs used by bundled programmes, most frequent first. */
export function bundledProgramExerciseIds() {
  return [...bundledProgramFrequency().byId.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => id);
}
