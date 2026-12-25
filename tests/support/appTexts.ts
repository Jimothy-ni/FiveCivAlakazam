/**
 * Every text written in the source, read from its syntax tree: strings, templates, the words between JSX tags, and
 * strings joined with "+" as the one text they make. A part put in while the app runs stands as {@link PART}, so what
 * is written right after a name ("}’s") is read with it. {@link isSeen} says which of them a person can come to see.
 */
import ts from 'typescript';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Stands for a part filled in while the app runs. */
export const PART = '◦';

export interface AppText {
  file: string;
  line: number;
  text: string;
  /** The property, attribute, function or tag it is given to. */
  of: string;
}

const isText = (n: ts.Node): n is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral | ts.TemplateExpression =>
  ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n);
const isJoin = (n: ts.Node): n is ts.BinaryExpression => ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken;

/** The text an expression makes, or null where it holds none. */
function madeText(n: ts.Expression): string | null {
  if (ts.isParenthesizedExpression(n)) return madeText(n.expression);
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
  if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s) => PART + s.literal.text).join('');
  if (isJoin(n)) {
    const [a, b] = [madeText(n.left), madeText(n.right)];
    return a === null && b === null ? null : `${a ?? PART}${b ?? PART}`;
  }
  return null;
}

/** The words a JSX element shows in one run: its own text, with a tag or an expression inside as a part, unless that is a plain string. */
function jsxRun(n: ts.JsxElement | ts.JsxFragment): string {
  return n.children
    .map((c) => (ts.isJsxText(c) ? c.text : ts.isJsxExpression(c) ? (c.expression ? (madeText(c.expression) ?? PART) : '') : PART))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

function givenTo(n: ts.Node): string {
  let p = n.parent;
  while (ts.isParenthesizedExpression(p) || ts.isConditionalExpression(p) || ts.isBinaryExpression(p) || ts.isJsxExpression(p) || ts.isArrayLiteralExpression(p) || ts.isAsExpression(p)) p = p.parent;
  if (ts.isPropertyAssignment(p) || ts.isJsxAttribute(p) || ts.isVariableDeclaration(p)) return p.name.getText();
  if (ts.isCallExpression(p) || ts.isNewExpression(p)) return `${p.expression.getText().replace(/\s+/g, ' ').slice(0, 60)}()`;
  if (ts.isJsxElement(p)) return `<${p.openingElement.tagName.getText()}>`;
  return ts.SyntaxKind[p.kind];
}

export function textsOfSource(file: string, source: string): AppText[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: AppText[] = [];
  const add = (n: ts.Node, text: string): void => {
    if (/\p{L}/u.test(text)) out.push({ file, line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, text, of: givenTo(n) });
  };
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isLiteralTypeNode(n) || ts.isImportTypeNode(n)) return;
    if (ts.isJsxElement(n) || ts.isJsxFragment(n)) {
      const run = jsxRun(n);
      if (n.children.some((c) => ts.isJsxText(c) && /\p{L}/u.test(c.text))) out.push({ file, line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, text: run, of: ts.isJsxElement(n) ? `<${n.openingElement.tagName.getText()}>` : '<>' });
    } else if (isJoin(n) && !isJoin(n.parent)) {
      const text = madeText(n);
      if (text !== null) add(n, text);
    } else if (isText(n) && !isJoin(n.parent)) add(n, madeText(n)!);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === 'vendor' || name === 'public' ? [] : walk(p);
    return /\.tsx?$/.test(name) && !/\.generated\.ts$|\.d\.ts$/.test(name) ? [p] : [];
  });

/** Every text of src, the look-up data and the shared modules left out. */
export function allTexts(root = process.cwd()): AppText[] {
  return walk(join(root, 'src')).flatMap((p) => textsOfSource(p.slice(root.length + 1).replace(/\\/g, '/'), readFileSync(p, 'utf8')));
}

/** Files that hold no words of 5CAM's own for a person: what a mod's files are made with, words to find things by, and the made-up mods. */
const NOT_OURS =
  /^src\/core\/(?:vocabulary|modelArt|packPlan|packFiles|languages|exampleWords\/.*|example[A-Z]\w*|emit\/.*|manifest|gameTests|registry|schema\/(?:cloneCoverage|languages))\.ts$/;
/** What a text is given to that nobody sees: search words, a place in the code, a reason kept for the next developer, a mod's file. */
const NOT_SEEN =
  /^(?:search|forms|cite|"cite"|source|asked|keywords|reason|why|note\d|byOwnType|noEffect|rule|phrase|key|id|kind|table|tables|column|columns|cols|className|type|field|scope|comment|header|technical|htmlFor|role|path|file|code|content|scripts|carries|words\[\]|data-[\w-]+|rememberKey)$|querySelector|closest\(|matches\(|getElementById|useFocusAfterRemove|Error\(\)|Set\(\)|statements\.push|sqlStatements|sections\.push|console\.|RegExp|startsWith|endsWith|includes\(\)|split\(\)|join\(\)|execFile|renderGameDataXml|create\(\)|\bbad\(\)|corrupt\(\)|damaged\(\)|\bt\.add\(\)/;
/** SQL and Lua for the mod, a code name, a path or a selector. */
const NOT_WORDS = /^\s*--|^\s*(?:SELECT|INSERT|UPDATE|DELETE|CREATE|DROP|WHERE|SET|FROM|AND)\b|^[\w.◦/:-]+$|^[#.[]|\bGameInfo\b|\bGame\.Rand\b|Modding\.|\bPlayers\[|GetCivilizationType|\bEXISTS \(|\bLIKE ◦|" ?\.\. |\.\. "|^a an the my /;


/** Whether a person can come to see a text: not a mod's file, a search word, a code name or a note for developers. */
export const isSeen = (t: AppText): boolean => {
  if (NOT_OURS.test(t.file)) return false;
  if (/plural\(\)$/.test(t.of)) return true;
  return !NOT_SEEN.test(t.of) && !NOT_WORDS.test(t.text);
};
