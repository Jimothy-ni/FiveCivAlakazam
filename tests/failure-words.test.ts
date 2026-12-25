/**
 * Every failure of an export, a save, an opened project and an import says its own words in the open, and only the
 * system's error text is folded away (src/core/failureWords.ts). The messages are read from the source of the files on
 * those paths, so a new one is covered: each must pass the rule the window uses, or be listed as one no person meets.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getSystemErrorMap } from 'node:util';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { addSentence, failureWords, SYSTEM_CODES, SYSTEM_SAID, withSystemWords } from '../src/core/failureWords';

const ROOT = join(__dirname, '..');
const FILES = [
  ...readdirSync(join(ROOT, 'src/main')).filter((f) => f.endsWith('.ts')).map((f) => `src/main/${f}`),
  ...['write', 'build', 'packFiles', 'art/wav', 'art/pngFile', 'art/soundEdit'].map((f) => `src/core/${f}.ts`),
];

/** Messages that are no sentence for a person, by a part of their words, and why no one reads them so. */
const NOT_FOR_A_PERSON: Record<string, string> = {
  'was not written whole': 'the system’s part of the failure to write the mod (write.ts writeFailure)',
  'Too deep': 'ends the look at one file of another mod, never shown',
  'Not a regular': 'ends the look at one file of another mod, never shown',
};

/** The texts an expression can give: each string, each branch of a choice, with X for what is filled in. */
function texts(n: ts.Expression): string[] {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return [n.text];
  if (ts.isTemplateExpression(n)) return [n.head.text + n.templateSpans.map((s) => `X${s.literal.text}`).join('')];
  if (ts.isConditionalExpression(n)) return [...texts(n.whenTrue), ...texts(n.whenFalse)];
  if (ts.isParenthesizedExpression(n)) return texts(n.expression);
  // Words for a person, then the system's: the words are checked.
  if (ts.isCallExpression(n) && n.expression.getText() === 'withSystemWords') return texts(n.arguments[0]!);
  return [];
}

function messages(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true);
  const out: string[] = [];
  const visit = (n: ts.Node): void => {
    if ((ts.isNewExpression(n) || ts.isCallExpression(n)) && /^(?:Error|withSystemWords)$/.test(n.expression.getText()) && n.arguments?.[0]) out.push(...texts(n.arguments[0]));
    ts.forEachChild(n, visit);
  };
  visit(source);
  // What is filled in after a full stop is a sentence of its own.
  return [...new Set(out.map((text) => text.replace(/([.!?]) ?X$/, '$1')))];
}

describe('a failure’s own words', () => {
  const all = FILES.flatMap((file) => messages(file).map((text) => ({ file, text })));

  it('are shown whole for every message the app writes', () => {
    expect(all.length).toBeGreaterThan(50);
    const hidden = all.filter(({ text }) => !Object.keys(NOT_FOR_A_PERSON).some((part) => text.includes(part)))
      // The way it reaches the window: the system's words may follow it.
      .filter(({ text }) => failureWords(text).said !== text.trim() || failureWords(withSystemWords(text, 'EACCES: no')).said !== text.trim())
      .map(({ file, text }) => `${file}: ${text}`);
    expect(hidden).toEqual([]);
  });

  it('the list of exceptions names only messages there are', () => {
    expect(Object.keys(NOT_FOR_A_PERSON).filter((part) => !all.some(({ text }) => text.includes(part)))).toEqual([]);
  });

  it('good messages that hold a folder are not taken for the system’s', () => {
    for (const said of [
      'The export would replace the folder “C:\\MODS\\My Mod (v 1)”, which holds your project. Nothing was written. Choose another MODS folder, or move the project to a folder of its own.',
      'The folder in the way could not be moved to the bin, so nothing was exported. Move or rename “/home/me/MODS/My Mod (v 1)” yourself, then export again.',
      '“flag.png” is too large (70 MB). Use a picture under 64 MB.',
    ]) expect(failureWords(new Error(said))).toEqual({ said, technical: null });
  });

  it('good messages that name an item in capitals are not taken for the system’s', () => {
    for (const name of ['EPIC: Unit', 'ELVES: The Return', 'EAST: 1900', 'ERROR: the unit']) {
      const said = `“${name}”: its picture is missing. Import it again.`;
      expect(failureWords(new Error(said))).toEqual({ said, technical: null });
    }
  });

  it('every code the system can give is known', () => {
    const codes = [...getSystemErrorMap().values()].map(([code]) => code).filter((code) => /^E(?!AI_)/.test(code));
    expect(codes.length).toBeGreaterThan(50);
    expect(codes.filter((code) => !SYSTEM_CODES.includes(code))).toEqual([]);
    for (const code of codes) expect(failureWords(`Reading failed, ${code}: no.`).said).toBeNull();
  });

  it('the system’s own are folded away', () => {
    for (const text of [
      "ENOSPC: no space left on device, open '/p/x'",
      "Cannot read properties of undefined (reading 'x')",
      'Unexpected token } in JSON at position 5',
      'RangeError: Invalid array length.',
      'x.map is not a function',
    ]) expect(failureWords(text)).toEqual({ said: null, technical: text });
  });

  it('a sentence added later stays before the system’s words', () => {
    const message = addSentence(withSystemWords('It was not written.', new Error('EIO: i/o error')), ' Your files are safe.');
    expect(message).toBe(`It was not written. Your files are safe.${SYSTEM_SAID}EIO: i/o error`);
    expect(failureWords(message)).toEqual({ said: 'It was not written. Your files are safe.', technical: 'EIO: i/o error' });
  });
});
