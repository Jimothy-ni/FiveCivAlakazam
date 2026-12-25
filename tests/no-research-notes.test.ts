/**
 * No research note in words a player may read. The app's strings are read from its source (every string, template and
 * piece of JSX text with a space in it), so a hint, caution, message or reason written anywhere is covered: none may
 * hold a game test's number (G495), a source file's name or line, or a function of the game's code. Those references
 * belong in a comment beside the string. And one phrase says that something is not tried: "Not tried in a game yet."
 *
 * Not read: strings under the names in NOT_SHOWN, which no screen shows outside "Technical details".
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { allSettings } from '../src/core/settings';
import { repoPath } from './support/repoPath';

const ROOT = join(__dirname, '..');

const NOTES: { why: string; found: RegExp }[] = [
  { why: 'a game test’s number', found: /\bG\d{2,3}[a-z]?\b/ },
  { why: 'a source file', found: /\b[\w-]+\.(?:csv|cpp|h|md|tsx?|lua|exe)\b|\bdocs\// },
  { why: 'a line of a file', found: /\blines? \d{2,}|\b\d{3,}-\d{3,}\b/ },
  { why: 'a function of the game’s code', found: /\b[A-Z]\w+::~?\w+/ },
  { why: 'another way to say “Not tried in a game yet.”', found: /not yet (?:been )?(?:tried|confirmed) in a game|\bUntested\.|[Ff]rom the game[’']s code \(|the code read\b|\(read in the/ },
];

/** Names whose strings no screen shows as plain words, and why. */
const NOT_SHOWN: Record<string, string> = {
  cite: 'the place in the game’s code a strategy’s words were read from; used by tests',
  source: 'the research note a caution was written from; used by tests',
  lines: 'the evidence of a guarded divisor; used by tests',
  technical: 'the “Technical details” folds',
  summary: 'the method catalogue’s own account, written only to its reference document',
  GUARDED_DIVISORS: 'evidence; only its keys are used',
  UNNAMED_DIVISORS: 'evidence; only its keys are used',
  ONE_MODE_RULES: 'why a check stays with one mode; used by tests',
};

/** Files with no words of the app's own, or whose words are references by design. */
const SKIPPED = /vendor|generated|gameTests/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
}

function words(file: string, text: string): { line: number; text: string }[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: { line: number; text: string }[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isThrowStatement(n)) return;
    if ((ts.isPropertyAssignment(n) || ts.isVariableDeclaration(n)) && n.name.getText().replace(/['"]/g, '') in NOT_SHOWN) return;
    const value = ts.isTemplateExpression(n)
      ? n.head.text + n.templateSpans.map((s) => `…${s.literal.text}`).join('')
      : ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n) ? n.text : '';
    // A comment in a written file (SQL) is read with that file, under Files.
    if (/\S\s+\S/.test(value) && !value.trimStart().startsWith('--')) out.push({ line: source.getLineAndCharacterOfPosition(n.getStart()).line + 1, text: value });
    ts.forEachChild(n, visit);
  };
  visit(source);
  return out;
}

const problems = (text: string) => NOTES.filter((n) => n.found.test(text)).map((n) => n.why);

describe('no research notes in visible words', () => {
  it('no string of the app holds one', () => {
    const found = files(join(ROOT, 'src')).filter((f) => !SKIPPED.test(repoPath(f)))
      .flatMap((f) => words(f, readFileSync(f, 'utf8')).flatMap((w) => problems(w.text).map((why) => `${repoPath(f)}:${w.line} ${why}: ${w.text.trim().slice(0, 140)}`)));
    expect(found).toEqual([]);
  }, 300_000);

  it('no setting’s label or hint holds one', () => {
    expect(allSettings().flatMap((s) => problems(`${s.label} ${s.hint ?? ''}`).map((why) => `${s.id} ${why}`))).toEqual([]);
  });

  it('the scan sees a note in each kind of string', () => {
    const seen = words('x.tsx', "const a = { hint: 'Up (game test G495).' }; const b = `See ${a} CvUnit.cpp 12`; const c = <p>Read at lines 100-120</p>; const cite = 'CvUnit.cpp 12 here';");
    expect(seen.map((w) => problems(w.text)[0])).toEqual(['a game test’s number', 'a source file', 'a line of a file']);
  });
});
