import type { SchemaDraft } from '../src/types.js';

export const drafts: SchemaDraft[] = ['4', '7', '2019-09', '2020-12'];

// Follow validation/check_validation_suite.py's dialect_applies. The first
// boundary at or above the target decides. Beyond the last boundary, use
// its result. For example, "<=4,7" includes draft 4 and drafts 7 and later.
export function appliesToDraft(draft: SchemaDraft, compatibility?: string) {
  if (compatibility === undefined) return true;

  const target = parseInt(draft, 10);
  let matches = true;
  for (const constraint of compatibility.split(',')) {
    const match = /^(<=|=)?(\d+)$/.exec(constraint);
    if (!match) throw new Error(`Invalid compatibility: ${compatibility}`);
    const version = Number(match[2]);
    switch (match[1]) {
      case '=':
        matches = target === version;
        break;
      case '<=':
        matches = target <= version;
        break;
      default:
        matches = target >= version;
    }
    if (target <= version) break;
  }
  return matches;
}
