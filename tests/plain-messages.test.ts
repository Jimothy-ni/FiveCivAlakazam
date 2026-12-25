/**
 * Messages keep to plain words. The app's strings are read from its source, as in no-research-notes.test.ts, so a
 * message written anywhere is covered: no dash joins two sentences, a crash is never said to "end the game" (it reads as
 * if someone had won), and nothing is called by a word of the database or of the project's files.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { repoPath } from './support/repoPath';

const ROOT = join(__dirname, '..');

/** The checks, the failures and the screens. */
const CHECKS = /^src\/(?:core\/validate|main|renderer\/src)\/|^src\/core\/(?:write|build)\.ts$/;

/** `only`: the files a fault is looked for in, where the word is right elsewhere. `sample`: a sentence that has it. */
const FAULTS: { why: string; found: RegExp; instead: string; sample: string; only?: RegExp }[] = [
  { why: 'a dash between two sentences', found: /[a-z)”"…] [—–] [a-z…]/i, instead: 'a comma, a colon or a full stop', sample: 'no value — type one' },
  { why: 'a crash called the end of the game', found: /\bdivides? by zero\b|, which (?:stops|ends) (?:the game|it)\b/, instead: 'the game would stop working', sample: 'a 0, which ends the game.' },
  { why: 'a word of the database', found: /\bdatabase name\b|\bunder one text key\b|\brow number\b|\(NOT NULL\)/, instead: 'what the player sees of it', sample: 'its database name was fixed' },
  { why: 'the project’s files by their folder', found: /\bproject['’]s assets\b(?! folder)/, instead: '“the project’s folder”', sample: "in the project’s assets." },
  { why: 'a kind of thing named by the code', found: /\bThis component\b|\b[Cc]ompatibility (?:dependency|reference|block)\b|\btech-enhanced\b/, instead: '“part”, or the name of the box', sample: 'This component has no name' },
  { why: 'an unknown value with nothing to do about it', found: /is not one the game or this mod has/, instead: 'what to do: choose another, or remove it', sample: 'X is not one the game or this mod has.' },
  { why: 'a code where a name belongs', found: /…,? which is not one\b|\bneither (?:a|the) base-game\b|^… is not (?:a|one)\b/, instead: 'what is set to it, the code in “(Modders: …)”, and what to do', sample: '“…” names …, which is not one the game has.', only: CHECKS },
  { why: 'linked, with no word on where', found: /\blinked to a civilization\b/, instead: '“needs a civilization”, and where to choose it', sample: 'It must be linked to a civilization.', only: CHECKS },
  { why: 'a name only the code has', found: /\bthe generator\b|\bguided editors?\b|\bglobal rules?\b|\bmods? read here\b/, instead: 'the app’s own name for it', sample: 'There is no guided editor for it.', only: CHECKS },
  { why: 'bytes', found: /\bbytes\b/, instead: 'how much too long it is, in letters', sample: 'It takes … bytes too many.', only: CHECKS },
];

/** Files whose strings are read elsewhere, and why. */
const SKIPPED: { path: RegExp; why: string }[] = [
  { path: /vendor|generated|gameTests/, why: 'not the app’s own words, or evidence' },
  { path: /core\/(?:inspect|migrate|methodCatalog|debugging)\.ts$|main\/inspectSources\.ts$|Welcome\.tsx$/, why: 'a report, a guide or a generated document with words of its own' },
  { path: /core\/schema\/cloneCoverage\.ts$|core\/exampleTools\.ts$|core\/mapScriptInfo\.ts$|core\/manifest\.ts$/, why: 'notes for this repository, or words written into a mod' },
];
/** A dash that sets a name apart in a list of choices ("Art of War — China"), the window’s title, a fold for modders. */
const NAMES = /^… — …(?: \(…\))?$|^…: … — …$|^FiveCivAlakazam — |^InGameUIAddin — /;

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));

function words(file: string, text: string): { line: number; text: string }[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: { line: number; text: string }[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
    const value = ts.isTemplateExpression(n)
      ? n.head.text + n.templateSpans.map((s) => `…${s.literal.text}`).join('')
      : ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n) ? n.text : '';
    if (/\S\s+\S/.test(value) && !value.trimStart().startsWith('--')) out.push({ line: source.getLineAndCharacterOfPosition(n.getStart()).line + 1, text: value.replace(/\s+/g, ' ').trim() });
    ts.forEachChild(n, visit);
  };
  visit(source);
  return out;
}

const problems = (text: string, file?: string) => (NAMES.test(text) ? [] : FAULTS.filter((f) => (!f.only || file === undefined || f.only.test(file)) && f.found.test(text)).map((f) => f.why));

describe('messages in plain words', () => {
  it('no string of the app has a fault once cleared', () => {
    const found = files(join(ROOT, 'src')).filter((f) => !SKIPPED.some((s) => s.path.test(repoPath(f))))
      .flatMap((f) => words(f, readFileSync(f, 'utf8')).flatMap((w) => problems(w.text, repoPath(f)).map((why) => `${repoPath(f)}:${w.line} ${why}: ${w.text.slice(0, 140)}`)));
    expect(found).toEqual([]);
  }, 300_000);

  it('the scan sees each fault', () => {
    for (const f of FAULTS) expect(problems(words('x.ts', `const a = ${JSON.stringify(f.sample)};`)[0]!.text), f.why).toContain(f.why);
  });
});

it('“Not tried in a game yet” stands only beside what 5CAM is unsure of: on the rest it would make the unmarked look tested', () => {
  const unsure = /very likely|probably|\bmay \w|as far as is known|\bwhether\b|\bshould\b|is not known|seems|if the game uses|\b(?:are|is) not tried in a game yet|\w: not tried in a game yet/i;
  // The head of the list of things nobody has tried, in Health and in the mod's folder.
  const listHead = /^Not tried in a game yet(?:: "…" \(version …\))?$/;
  const bare = files(join(ROOT, 'src')).filter((f) => !/vendor|generated|vocabulary/.test(f))
    .flatMap((f) => words(f, readFileSync(f, 'utf8')).filter((w) => /not tried in a game yet/i.test(w.text) && !unsure.test(w.text) && !listHead.test(w.text)).map((w) => `${repoPath(f)}:${w.line} ${w.text.slice(0, 160)}`));
  expect(bare).toEqual([]);
  // What holds for everything is said once, where a mod begins.
  expect(readFileSync(join(ROOT, 'src/renderer/src/Welcome.tsx'), 'utf8').replace(/\s+/g, ' ')).toContain('Most of what it can make has not been tried in the real game yet, so some of it may not work');
});
