/**
 * Help names a control by the words on it. Every name in “quotes” in the Troubleshooting guide, and every name a message
 * or hint tells you to look under, choose or tick, is the words of a control, tab, heading or option the app shows: a
 * control that is renamed or removed fails here until the help follows it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { DEBUG_TOPICS, LOGGING_HELP } from '../src/core/debugging';
import { allSettings } from '../src/core/settings';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { repoPath } from './support/repoPath';

const ROOT = join(__dirname, '..');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /(?<!generated)\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));

/** Alike whatever the quotes, spaces, and the unit or "…" a label ends with. */
const plain = (s: string) => s.replace(/\s+/g, ' ').replace(/[‘’]/g, "'").trim().replace(/ \([^()]*\)$/, '').replace(/[….,:]+$/, '').toLowerCase();

interface Words { file: string; line: number; text: string; parts: boolean }
const said: Words[] = files(join(ROOT, 'src')).flatMap((file) => {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: Words[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
    const parts = ts.isTemplateExpression(n);
    const text = parts ? n.head.text + n.templateSpans.map((s) => `\0${s.literal.text}`).join('')
      : ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n) ? n.text : '';
    if (text.trim()) out.push({ file: repoPath(file), line: source.getLineAndCharacterOfPosition(n.getStart()).line + 1, text, parts });
    ts.forEachChild(n, visit);
  };
  visit(source);
  return out;
});

/** Everything that can be the words of a control: any whole string of the app but the help itself, and every label the settings and kinds have. */
const shown = new Set([
  ...said.filter((w) => !w.parts && !w.file.endsWith('core/debugging.ts')).map((w) => plain(w.text)),
  ...allSettings().map((s) => plain(s.label)),
  ...TWEAK_TARGETS.flatMap((t) => [plain(t.areaLabel), plain(t.label)]),
]);

/** Quoted in the guide and not a control of the app. */
const NOT_OURS = new Set(['columns Language, Tag are not unique', 'Walls now give +8 defence.'].map(plain));
/** Said beside "under" or "choose" and not a control of the app: words of the game's own screens, or the start of a longer label. */
const ELSEWHERE: Record<string, string> = {
  other: 'the game’s production list has the heading',
  'remove every entry … gives this item': 'the button names what the rows give in the middle',
  fill: 'the fit choices all start with it: “Fill (crop the edges, keep the middle)”',
};

describe('help names what the app shows', () => {
  it('every name the Troubleshooting guide quotes', () => {
    const guide = JSON.stringify([DEBUG_TOPICS, LOGGING_HELP]);
    const names = [...guide.matchAll(/“([^”]+)”/g)].map((m) => m[1]!);
    expect(names.length).toBeGreaterThan(5);
    expect(names.filter((n) => !shown.has(plain(n)) && !NOT_OURS.has(plain(n)))).toEqual([]);
  });

  it('every name a message, hint or note sends you to', () => {
    const wrong: string[] = [];
    let seen = 0;
    for (const w of said) for (const m of w.text.matchAll(/\b(?:under|choose|tick|untick|press|with|use) (?:“([^”\0]+)”|"([^"\0]+)")/gi)) {
      const name = (m[1] ?? m[2])!;
      seen++;
      if (!shown.has(plain(name)) && !(plain(name) in ELSEWHERE)) wrong.push(`${w.file}:${w.line} ${name}`);
    }
    expect(seen).toBeGreaterThan(100);
    expect(wrong).toEqual([]);
  });
});
