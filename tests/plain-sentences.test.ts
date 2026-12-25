/**
 * The sentences 5CAM makes about a mod ("What this mod does", export's warnings, a refused project file, the report on
 * another mod, the answers to a goal) keep out what each was once full of: two halves joined by a dash, and the words of
 * the app's own code for a part, a change, a picture and a civilization's choice.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { repoPath } from './support/repoPath';

const ROOT = join(__dirname, '..');
const CORE = join(ROOT, 'src/core');
const generate = readdirSync(join(CORE, 'generate'), { recursive: true }).map(String).filter((f) => f.endsWith('.ts')).map((f) => join(CORE, 'generate', f));
const FILES = [
  ...generate,
  ...['gameplay', 'goalAnswers', 'greatWorkReach', 'health', 'inspect', 'migrate', 'damagedProject', 'methodCatalog', 'methods', 'mapPacks', 'mapScriptInfo'].map((f) => join(CORE, `${f}.ts`)),
  join(ROOT, 'src/main/inspectSources.ts'),
];

const FAULTS: { found: RegExp; say: string }[] = [
  { found: /\S — \S/, say: 'two sentences, or a comma' },
  { found: /\btweaks?\b/i, say: '“change”' },
  { found: /\blinked\b/, say: '“chosen”, and where to choose it' },
  { found: /\bcorrupt/, say: '“damaged”, or “cannot be read”' },
  { found: /\bis not tried\b/, say: 'what may happen, then “Not tried in a game yet.”' },
  { found: /\b(?:manifest|virtual file system|clon(?:e|ed|ing))\b/i, say: 'what it is to a player' },
];

/** Strings no player reads as a sentence: the "Technical details" folds, comments written into a mod's files, a developer's error. */
const NOT_SHOWN = new Set(['technical', 'header', 'cite']);

function sentences(file: string): { line: number; text: string }[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const out: { line: number; text: string }[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n)) return;
    if (ts.isPropertyAssignment(n) && NOT_SHOWN.has(n.name.getText())) return;
    const text = ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s) => `…${s.literal.text}`).join('')
      : ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) ? n.text : '';
    if (/\p{L}\S*\s+\S+\s+\p{L}/u.test(text) && !text.trimStart().startsWith('--')) out.push({ line: source.getLineAndCharacterOfPosition(n.getStart()).line + 1, text });
    ts.forEachChild(n, visit);
  };
  visit(source);
  return out;
}

it('no sentence is joined by a dash or speaks in the code’s words', () => {
  const all = FILES.flatMap((f) => sentences(f).map((s) => ({ ...s, file: repoPath(f) })));
  expect(all.length).toBeGreaterThan(500);
  const wrong = all.flatMap((s) => FAULTS.filter((x) => x.found.test(s.text)).map((x) => `${s.file}:${s.line} say ${x.say}: ${s.text.slice(0, 160)}`));
  expect(wrong).toEqual([]);
});

it('sees each fault', () => {
  const samples = ['It has none — add one.', 'This tweak does nothing.', 'No civilization is linked.', 'It may be corrupt.', 'This is not tried in a game yet.', 'Clone a row of the game.'];
  expect(samples.map((s, i) => FAULTS[i]!.found.test(s))).toEqual(samples.map(() => true));
});
