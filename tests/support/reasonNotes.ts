/**
 * The evidence of a reason a setting or list is left out. Players may read the reason, so its source (a file and line of
 * the game's code, a section of a research note) is in the comment just before the string: read here from the source.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SCHEMA = join(__dirname, '../../src/core/schema');

export interface ReasonNote {
  /** The reason, as the app holds it. */
  reason: string;
  /** The comment before it. */
  note: string;
  /** The source just before the comment: it names the column the reason is for (two settings may share the words). */
  before: string;
}

let cache: ReasonNote[] | undefined;
export function reasonNotes(): ReasonNote[] {
  return (cache ??= readdirSync(SCHEMA, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .flatMap((f) => {
      const source = readFileSync(join(SCHEMA, f), 'utf8');
      return [...source.matchAll(/\/\*((?:[^*]|\*(?!\/))*)\*\/\s*(?:'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`)/g)].map((m) => ({
        reason: (m[2] ?? m[3]!).replace(/\\(.)/g, '$1'),
        note: m[1]!.trim(),
        before: source.slice(Math.max(0, m.index - 300), m.index),
      }));
    }));
}

/** The comment beside a reason, or '' (a reason with a filled-in part is found by its start). */
export function noteBeside(reason: string): string {
  return reasonNotes().find((n) => n.reason === reason || (n.reason.includes('${') && reason.startsWith(n.reason.split('${')[0]!) && n.reason.indexOf('${') > 8))?.note ?? '';
}
