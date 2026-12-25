// @vitest-environment jsdom
/**
 * Wiring: every link and every "go there" in the app lands somewhere real, and
 * every relative link in the README and docs/codebase resolves.
 *
 * In the renderer (src/renderer/src/**):
 *  - read with the TypeScript parser: every id an element is pointed at by
 *    (href="#x", aria-controls/-labelledby/-describedby/-activedescendant,
 *    htmlFor, popoverTarget, list, document.getElementById(...), with string
 *    constants such as FIND_COMPONENT_ID followed to their value) is an id some
 *    element is given in the source (or in src/renderer/index.html);
 *  - run: the real app is mounted on several projects and walked through every
 *    sidebar row, every editor tab, every preview view, the Welcome page (with
 *    recent projects and an inspected mod) and the delete dialog; in each state
 *    every id reference in the DOM resolves, and every id the source looks up
 *    (literal, constant or template such as `explain-${selection}`) is seen;
 *  - the navigation buttons (a problem's "Open X", "Show it" beside the export
 *    button, a civilization's unique-unit links, each sidebar row) open the
 *    component they name. Roster links focus its civilization control.
 * In the docs: every relative link in README.md and docs/codebase/*.md points
 * at a file that exists, and at a heading that exists when it has an anchor.
 */

import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import { act } from 'react';
import { click, mountApp, wait, waitForFrame } from './support/renderer';
import { loadProject } from '../src/core/migrate';
import { newProject } from '../src/core/factory';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import type { ModProject } from '../src/core/types';
import { isNew } from '../src/core/types';
import { repoPath } from './support/repoPath';

const ROOT = join(__dirname, '..');
const RENDERER = join(ROOT, 'src/renderer/src');

function walk(dir: string, keep: (f: string) => boolean): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p, keep));
    else if (keep(p)) out.push(p);
  }
  return out.sort();
}

// ---------- static: what the source points at ----------

const ID_REF_ATTRS = ['href', 'aria-controls', 'aria-labelledby', 'aria-describedby', 'aria-activedescendant', 'aria-owns', 'aria-errormessage', 'aria-details', 'htmlFor', 'popoverTarget', 'list'];
/** The same attributes as the DOM names them. */
const DOM_REF_ATTRS = ['aria-controls', 'aria-labelledby', 'aria-describedby', 'aria-activedescendant', 'aria-owns', 'aria-errormessage', 'aria-details', 'for', 'popovertarget', 'list'];

/** An id the source names: a fixed string, or a pattern for one built from a template. */
interface IdRef {
  where: string;
  id?: string;
  pattern?: RegExp;
}

const sources = walk(RENDERER, (f) => /\.tsx?$/.test(f)).map((f) => ({
  file: repoPath(f),
  sf: ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS),
}));

function visit(node: ts.Node, fn: (n: ts.Node) => void): void {
  fn(node);
  node.forEachChild((c) => visit(c, fn));
}

/** String and string-array constants anywhere in the renderer (`const X = 'a'`, `const Y = ['a', 'b'] as const`). */
const constants = new Map<string, string[]>();
for (const { sf } of sources) {
  visit(sf, (n) => {
    if (!ts.isVariableDeclaration(n) || !ts.isIdentifier(n.name) || !n.initializer) return;
    let init: ts.Expression = n.initializer;
    if (ts.isAsExpression(init)) init = init.expression;
    if (ts.isStringLiteralLike(init)) constants.set(n.name.text, [init.text]);
    else if (ts.isArrayLiteralExpression(init) && init.elements.every(ts.isStringLiteralLike)) {
      constants.set(n.name.text, init.elements.map((e) => (e as ts.StringLiteralLike).text));
    }
  });
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function templatePattern(t: ts.TemplateExpression): RegExp {
  let re = escapeRe(t.head.text);
  for (const span of t.templateSpans) re += '.+' + escapeRe(span.literal.text);
  return new RegExp(`^${re}$`);
}

/** The ids an expression can stand for, following constants, `.map` over a constant array, and local template variables. */
function idsOf(expr: ts.Expression, where: string): IdRef[] {
  if (ts.isStringLiteralLike(expr)) return expr.text.split(/\s+/).filter(Boolean).map((id) => ({ where, id }));
  if (ts.isTemplateExpression(expr)) return [{ where, pattern: templatePattern(expr) }];
  if (ts.isParenthesizedExpression(expr)) return idsOf(expr.expression, where);
  if (ts.isConditionalExpression(expr)) return [...idsOf(expr.whenTrue, where), ...idsOf(expr.whenFalse, where)];
  if (ts.isIdentifier(expr)) {
    if (expr.text === 'undefined') return [];
    const known = constants.get(expr.text);
    if (known) return known.map((id) => ({ where, id }));
    // A parameter of `CONST.map((id) => ...)`.
    const decl = findDeclaration(expr);
    if (decl && ts.isParameter(decl)) {
      const fn = decl.parent;
      const call = fn.parent;
      if (ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'map' && ts.isIdentifier(call.expression.expression)) {
        const arr = constants.get(call.expression.expression.text);
        if (arr) return arr.map((id) => ({ where, id }));
      }
    }
    if (decl && ts.isVariableDeclaration(decl) && decl.initializer) {
      if (ts.isTemplateExpression(decl.initializer)) return [{ where, pattern: templatePattern(decl.initializer) }];
      // useId() and other run-time ids: only the run-time walk can check them.
      return [{ where, pattern: /.*/ }];
    }
    return [{ where, pattern: /.*/ }];
  }
  return [{ where, pattern: /.*/ }];
}

function findDeclaration(id: ts.Identifier): ts.Node | undefined {
  for (let scope: ts.Node | undefined = id.parent; scope; scope = scope.parent) {
    let found: ts.Node | undefined;
    scope.forEachChild(function look(n): void {
      if (found) return;
      if ((ts.isVariableDeclaration(n) || ts.isParameter(n)) && ts.isIdentifier(n.name) && n.name.text === id.text && n.pos <= id.pos) found = n;
      if (ts.isVariableStatement(n)) n.declarationList.declarations.forEach(look);
      if (ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n)) {
        if (n.pos <= id.pos && id.pos <= n.end) n.parameters.forEach(look);
      }
    });
    if (found) return found;
  }
  return undefined;
}

const definedIds = new Set<string>();
const definedPatterns: RegExp[] = [];
const staticRefs: IdRef[] = [];

// The page the renderer mounts into (src/renderer/index.html): always present in the app.
const pageIds = [...readFileSync(join(ROOT, 'src/renderer/index.html'), 'utf8').matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]!);
for (const id of pageIds) definedIds.add(id);
for (const { file, sf } of sources) {
  visit(sf, (n) => {
    const where = `${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
    if (ts.isJsxAttribute(n) && ts.isIdentifier(n.name)) {
      const name = n.name.text;
      const value = n.initializer;
      const expr = !value ? undefined : ts.isStringLiteral(value) ? value : ts.isJsxExpression(value) ? value.expression : undefined;
      if (!expr) return;
      if (name === 'id') {
        for (const r of idsOf(expr, where)) {
          if (r.id) definedIds.add(r.id);
          else if (r.pattern) definedPatterns.push(r.pattern);
        }
      } else if (ID_REF_ATTRS.includes(name)) {
        if (name === 'href') {
          if (ts.isStringLiteralLike(expr)) {
            expect(expr.text.startsWith('#'), `${where}: only in-page links in the app (href ${expr.text})`).toBe(true);
            staticRefs.push({ where, id: expr.text.slice(1) });
          } else staticRefs.push(...idsOf(expr, where));
        } else staticRefs.push(...idsOf(expr, where));
      }
    }
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'getElementById' && n.arguments[0]) {
      staticRefs.push(...idsOf(n.arguments[0], where));
    }
    // An element given an id outside JSX: `el.id = '...'` or setAttribute('id', ...).
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(n.left) && n.left.name.text === 'id') {
      for (const r of idsOf(n.right, where)) if (r.id) definedIds.add(r.id);
    }
  });
}

// ---------- run-time walk ----------

/** Every id seen in any state of the walk. */
const seenIds = new Set<string>(pageIds);
let statesChecked = 0;
let refsChecked = 0;

/** Every id reference in the document resolves; record the ids present. */
function checkDom(state: string): void {
  statesChecked++;
  const broken: string[] = [];
  const ids = new Set<string>();
  for (const el of Array.from(document.querySelectorAll('[id]'))) {
    if (ids.has(el.id)) broken.push(`id “${el.id}” is given twice`);
    ids.add(el.id);
    seenIds.add(el.id);
  }
  for (const a of Array.from(document.querySelectorAll('a[href]'))) {
    const href = a.getAttribute('href')!;
    refsChecked++;
    if (!href.startsWith('#')) broken.push(`a href="${href}" leaves the app`);
    else if (!document.getElementById(decodeURIComponent(href.slice(1)))) broken.push(`a href="${href}"`);
  }
  for (const attr of DOM_REF_ATTRS) {
    for (const el of Array.from(document.querySelectorAll(`[${attr}]`))) {
      for (const id of el.getAttribute(attr)!.split(/\s+/).filter(Boolean)) {
        refsChecked++;
        if (!document.getElementById(id)) broken.push(`<${el.tagName.toLowerCase()} ${attr}="${id}"> (${(el.textContent ?? '').trim().slice(0, 40)})`);
      }
    }
  }
  expect(broken, `broken id references in state: ${state}`).toEqual([]);
}

/** Mod properties, then a row per component (the side list's other places, Game rules and the rest, are pages). */
const sideRows = (c: HTMLElement) => [
  c.querySelector<HTMLButtonElement>('.fc-side button.fc-nav')!, ...c.querySelectorAll<HTMLButtonElement>('#component-rows button.fc-nav'),
];
const heading = () => document.getElementById('editor-heading');

/** A roster link goes straight to the existing item's owner without changing it. */
async function expectRosterTarget(c: HTMLElement, name: string, ownerId: string, how: string): Promise<void> {
  const current = c.querySelector('.fc-side button.fc-nav[aria-current] .fc-nav-name')?.textContent;
  expect(current, `${how}: opens ${name}`).toBe(name);
  const owner = () => c.querySelector<HTMLSelectElement>('.editor [data-field="ext.availability"] select');
  // focusField retries while the destination tab mounts.
  for (let attempt = 0; attempt < 14 && document.activeElement !== owner(); attempt++) await wait(25);
  const control = owner();
  expect(control, `${how}: civilization control`).toBeTruthy();
  expect(control!.value, `${how}: keeps its civilization`).toBe(ownerId);
  expect(document.activeElement, `${how}: focuses its civilization`).toBe(control);
}

async function clickTabs(c: HTMLElement, scope: string, state: string): Promise<number> {
  const single = c.querySelector<HTMLElement>(`${scope} h2.fc-only-section`);
  const count = single ? 1 : c.querySelectorAll(`${scope} [role=tab]`).length;
  for (let i = 0; i < count; i++) {
    const tab = single ?? c.querySelectorAll<HTMLElement>(`${scope} [role=tab]`)[i];
    if (!tab) throw new Error('Section disappeared during the link walk');
    if (!single) await click(tab);
    checkDom(`${state}, tab ${tab.textContent}`);
    // Each searchable list, opened: its options and group labels are id-linked.
    const boxes = Array.from(c.querySelectorAll(`${scope} input[role=combobox]`)) as HTMLInputElement[];
    for (const box of boxes) {
      await act(async () => { box.focus(); box.click(); });
      checkDom(`${state}, tab ${tab.textContent}, list ${box.getAttribute('aria-label')}`);
      await act(async () => box.blur());
      combosOpened++;
    }
  }
  return count;
}

/** Walk one project: every row, every editor tab, every preview view, the navigation buttons, the delete dialog. */
async function walkProject(project: ModProject, label: string): Promise<void> {
  const c = await mountApp(project);
  checkDom(`${label}: opened`);
  const rowCount = sideRows(c).length;
  expect(rowCount, `${label}: a row per component plus Mod properties`).toBe(project.components.length + 1);

  for (let r = 0; r < rowCount; r++) {
    const row = sideRows(c)[r]!;
    const name = row.querySelector('.fc-nav-name')!.textContent!;
    await click(row);
    checkDom(`${label}: ${name}`);
    expect(c.querySelector('.fc-side button.fc-nav[aria-current]'), `${label}: row ${name} is current`).toBe(sideRows(c)[r]);
    await clickTabs(c, '.editor', `${label}: ${name}`);
    // "What this mod does" scrolls to the open component's section (explain-<id>).
    await clickTabs(c, '#preview', `${label}: ${name} preview`);
    const explainTab = Array.from(c.querySelectorAll('#preview [role=tab]')).find((t) => t.textContent?.startsWith('What this mod does')) as HTMLElement;
    await click(explainTab);
    checkDom(`${label}: ${name} explain`);
    // The section it scrolls to exists for every component (rows: Mod properties, then the components in order).
    if (r > 0) {
      expect(document.getElementById(`explain-${project.components[r - 1]!.id}`), `${label}: explain section for ${name}`).toBeTruthy();
      explainSections++;
    }
  }

  // The side list's places: the chooser (its search, its folds) and Look up the game (an item and its links).
  const side = c.querySelector<HTMLElement>('#side')!;
  const button = (scope: ParentNode, words: RegExp) => Array.from(scope.querySelectorAll('button')).find((b) => words.test(b.textContent ?? '')) as HTMLButtonElement;
  await click(button(side, /^Add to your mod$/));
  checkDom(`${label}: the chooser`);
  for (const summary of Array.from(c.querySelectorAll<HTMLElement>('#main details > summary'))) await click(summary);
  checkDom(`${label}: the chooser, unfolded`);
  const search = c.querySelector<HTMLInputElement>('#main .fc-add-search input')!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(search, 'swordsman');
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  checkDom(`${label}: the chooser's search`);
  await act(async () => {
    button(side, /^Look up the game/).click();
    await import('../src/renderer/src/GameTables');
  });
  checkDom(`${label}: Look up the game`);
  await click(c.querySelector<HTMLElement>('#main .gt-rows .rj-browse-row')!);
  checkDom(`${label}: a game item`);
  await click(sideRows(c)[0]!);

  // Every file link in "What this mod does" opens that file in the Files view, with focus on its contents.
  const fileLinks = () => Array.from(c.querySelectorAll('#preview [role=tabpanel] .rj-text-btn')).filter((b) => /\.(xml|sql|modinfo|dds)$/i.test(b.textContent?.trim() ?? '')) as HTMLButtonElement[];
  const total = fileLinks().length;
  expect(total, `${label}: file links`).toBeGreaterThan(0);
  for (let i = 0; i < total; i++) {
    const link = fileLinks()[i]!;
    const path = link.textContent!.trim();
    await click(link);
    await waitForFrame();
    const selected = c.querySelector('#preview [role=tab][aria-selected="true"]')?.textContent ?? '';
    expect(selected.startsWith('Files'), `${label}: ${path} opens the Files view`).toBe(true);
    expect(document.activeElement?.getAttribute('aria-label'), `${label}: ${path} is shown and focused`).toBe(`Contents of ${path}`);
    checkDom(`${label}: file ${path}`);
    fileLinksFollowed++;
    await click(Array.from(c.querySelectorAll('#preview [role=tab]')).find((t) => t.textContent?.startsWith('What this mod does')) as HTMLElement);
  }

  /** Focus is on the opened editor's heading, or on the box in it the problem names. */
  const landed = () => document.activeElement === heading() || !!document.activeElement?.closest('.editor');

  // A problem's "Open X": each one opens X and lands on the box it names, or its heading.
  for (let guard = 0; guard < 50; guard++) {
    const open = Array.from(c.querySelectorAll('.fc-issues button')).find((b) => /^Open /.test(b.textContent ?? '')) as HTMLButtonElement | undefined;
    if (!open) break;
    const target = open.textContent!.replace(/^Open /, '').trim();
    await click(open);
    await waitForFrame();
    checkDom(`${label}: after ${open.textContent}`);
    const current = c.querySelector('.fc-side button.fc-nav[aria-current] .fc-nav-name')?.textContent ?? '';
    expect(target.includes(current) || current.includes(target.replace(/^"|"$/g, '')) || (target === 'Mod properties' && current === 'Mod properties'), `${label}: "Open ${target}" opened ${current}`).toBe(true);
    expect(landed(), `${label}: Open ${target} focuses its box or the heading`).toBe(true);
    problemLinks++;
    // Each issue's button disappears once its component is open; stop when none is left for others.
    if (c.querySelectorAll('.fc-issues button').length === 0) break;
  }

  // "Show it" / "Show the first" beside a blocked export.
  const blocked = document.getElementById('export-blocked-show');
  if (blocked) {
    await click(sideRows(c)[0]!);
    await click(document.getElementById('export-blocked-show')!);
    await waitForFrame();
    checkDom(`${label}: after Show it`);
    expect(landed(), `${label}: Show it focuses its box or the heading`).toBe(true);
    showIt++;
  }

  // A civilization's unique units/buildings/improvements link to their editors.
  for (let r = 0; r < sideRows(c).length; r++) {
    const row = sideRows(c)[r]!;
    if (!row.textContent?.includes('Civilization')) continue;
    const civName = row.querySelector('.fc-nav-name')!.textContent!;
    await click(row);
    for (const tab of Array.from(c.querySelectorAll('.editor [role=tab]')) as HTMLElement[]) {
      await click(tab);
      const links = Array.from(c.querySelectorAll('.editor [data-field="uniques"] .rj-row .rj-text-btn'))
        .filter((b) => !/remove/i.test(b.getAttribute('aria-label') ?? b.textContent ?? '')) as HTMLButtonElement[];
      for (let i = 0; i < links.length; i++) {
        const link = (Array.from(c.querySelectorAll('.editor [data-field="uniques"] .rj-row .rj-text-btn')).filter((b) => !/remove/i.test(b.getAttribute('aria-label') ?? b.textContent ?? '')) as HTMLButtonElement[])[i];
        if (!link) break;
        const name = link.textContent!.trim();
        await click(link);
        await expectRosterTarget(c, name, project.components[r - 1]!.id, `${label}: ${civName} unique link`);
        uniqueLinks++;
        // Back to the civilization, on the same tab.
        await click(sideRows(c)[r]!);
        await click(Array.from(c.querySelectorAll('.editor [role=tab]')).find((t) => t.textContent === tab.textContent) as HTMLElement);
      }
    }
  }

  // The delete dialog's labels resolve too (then Cancel).
  await click(sideRows(c)[1]!);
  const del = c.querySelector('.fc-delete .rj-btn.rj-danger') as HTMLButtonElement | null;
  if (del) {
    await click(del);
    expect(c.querySelector('dialog.rj-dialog'), `${label}: delete dialog`).toBeTruthy();
    checkDom(`${label}: delete dialog`);
    const cancel = Array.from(c.querySelectorAll('dialog.rj-dialog button')).find((b) => b.textContent?.trim() === 'Cancel') as HTMLButtonElement;
    await click(cancel);
  }
}
let uniqueLinks = 0;
let combosOpened = 0;
let problemLinks = 0;
let showIt = 0;
let explainSections = 0;
let fileLinksFollowed = 0;

function everyKind(withCities: boolean): ModProject {
  const project = newProject('Every Kind', 'Wiring');
  for (const kind of COMPONENT_KINDS) {
    const c = COMPONENT_DEFS[kind].create(`Wiring ${kind}`);
    if (isNew(c, 'civilization') && withCities) c.lists = { ...c.lists, Civilization_CityNames: { added: [{ CityName: 'Wiring Town' }] } };
    project.components.push(c);
  }
  return project;
}

describe('C: links in the app', () => {
  it('every id the source points at is an id the source gives', () => {
    expect(staticRefs.length).toBeGreaterThan(15);
    const missing = staticRefs.filter((r) => r.id !== undefined && !definedIds.has(r.id) && !definedPatterns.some((p) => p.test(r.id!)));
    expect(missing.map((r) => `${r.where}: #${r.id}`)).toEqual([]);
  });

  it('walks Atlantis', async () => {
    await walkProject(loadProject(JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/examples/atlantis/project.5cam.json'), 'utf8'))), 'atlantis');
  }, 120_000);
  it('walks a fresh project of every kind, with an error that blocks export', async () => {
    await walkProject(everyKind(false), 'every kind, with errors');
  }, 120_000);
  it('walks a fresh project of every kind, exportable', async () => {
    await walkProject(everyKind(true), 'every kind');
  }, 120_000);

  it('the walk followed every kind of link', () => {
    expect(uniqueLinks, 'unique-unit links followed').toBeGreaterThan(0);
    expect(combosOpened, 'searchable lists opened').toBeGreaterThan(10);
    expect(problemLinks, 'problem “Open X” links followed').toBeGreaterThan(0);
    expect(showIt, '“Show it” followed').toBeGreaterThan(0);
    expect(explainSections, 'explain sections found').toBeGreaterThan(20);
    expect(fileLinksFollowed, 'file links followed').toBeGreaterThan(20);
  });

  it('walks the Welcome page: recent projects and an inspected mod', async () => {
    const c = await mountApp(null, {
      recentProjects: () =>
        Promise.resolve([
          { dir: '/p/here', name: 'Here', available: true },
          { dir: '/p/gone', name: 'Gone', available: false },
        ]),
      inspectMod: () =>
        Promise.resolve({
          file: '/mods/x.modinfo',
          inspection: { name: 'X', authors: 'Y', version: 1, counts: { sql: 1 }, dlcDependencies: [], modDependencies: [], modReferences: [], modBlocks: [], notes: ['a note'],
            warnings: ['Check the entry point'], entrySources: [{ line: 3, declaration: '<EntryPoint file="intro.mp3" />', warningIndex: 0 }] } as never,
        }),
    });
    await waitForFrame();
    checkDom('welcome');
    const inspect = Array.from(c.querySelectorAll('button')).find((b) => b.textContent?.startsWith('Choose the mod’s file')) as HTMLButtonElement;
    await click(inspect);
    await waitForFrame();
    expect(document.getElementById('inspect-name')).toBeTruthy();
    checkDom('welcome, inspected');
  });

  it('every id the source looks up was present in some state of the walk', () => {
    expect(statesChecked).toBeGreaterThan(50);
    expect(refsChecked).toBeGreaterThan(200);
    const unseen = staticRefs.filter((r) => (r.id !== undefined ? !seenIds.has(r.id) : ![...seenIds].some((s) => r.pattern!.test(s))));
    expect(unseen.map((r) => `${r.where}: ${r.id ?? r.pattern}`)).toEqual([]);
  });
});

// ---------- docs ----------

/** GitHub's heading anchors for a markdown file (duplicates get -1, -2...). */
function anchorsOf(markdown: string): Set<string> {
  const out = new Set<string>();
  const counts = new Map<string, number>();
  let fenced = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) continue;
    const m = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const text = m[1]!
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/[`*]/g, '');
    const base = text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M} _-]/gu, '')
      .replace(/ /g, '-');
    const n = counts.get(base) ?? 0;
    counts.set(base, n + 1);
    out.add(n === 0 ? base : `${base}-${n}`);
  }
  return out;
}

/** Links in a markdown file, outside code: [text](target), reference definitions and <a href>. */
function linksOf(markdown: string): { target: string; line: number }[] {
  const out: { target: string; line: number }[] = [];
  let fenced = false;
  markdown.split(/\r?\n/).forEach((raw, i) => {
    if (/^\s*(```|~~~)/.test(raw)) {
      fenced = !fenced;
      return;
    }
    if (fenced) return;
    const line = raw.replace(/`[^`]*`/g, '');
    for (const m of line.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) out.push({ target: m[1]!, line: i + 1 });
    for (const m of line.matchAll(/^\s*\[[^\]]+\]:\s*<?(\S+?)>?(?:\s|$)/g)) out.push({ target: m[1]!, line: i + 1 });
    for (const m of line.matchAll(/<a\s[^>]*href="([^"]+)"/g)) out.push({ target: m[1]!, line: i + 1 });
  });
  return out;
}

describe('C: links in the README and docs/codebase', () => {
  const files = [join(ROOT, 'README.md'), ...walk(join(ROOT, 'docs/codebase'), (f) => f.endsWith('.md'))];

  it('finds the docs', () => {
    expect(files.length).toBeGreaterThan(2);
  });

  it('slugs headings as GitHub does (the anchor rule the check below relies on)', () => {
    const a = anchorsOf('# Files and the `.modinfo`\n## Files and the .modinfo\n```\n# not a heading\n```\n### What [this](x.md) does: A/B\n');
    expect([...a]).toEqual(['files-and-the-modinfo', 'files-and-the-modinfo-1', 'what-this-does-ab']);
    expect(linksOf('[a](b.md#c) `[x](y.md)` [d]: e.md\n```\n[f](g.md)\n```').map((l) => l.target)).toEqual(['b.md#c']);
  });

  it('every relative link resolves to a file, and to a heading when it has an anchor', () => {
    const broken: string[] = [];
    let checked = 0;
    for (const file of files) {
      const md = readFileSync(file, 'utf8');
      for (const { target, line } of linksOf(md)) {
        if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue; // http:, https:, mailto:
        checked++;
        const [pathPart, anchor] = target.split('#') as [string, string | undefined];
        const where = `${repoPath(file)}:${line} → ${target}`;
        const dest = pathPart === '' ? file : resolve(dirname(file), decodeURIComponent(pathPart));
        if (!existsSync(dest)) {
          broken.push(`${where} (no such file)`);
          continue;
        }
        if (anchor && dest.endsWith('.md') && !anchorsOf(readFileSync(dest, 'utf8')).has(decodeURIComponent(anchor).toLowerCase())) {
          broken.push(`${where} (no such heading)`);
        }
      }
    }
    expect(checked).toBeGreaterThan(5);
    expect(broken).toEqual([]);
  });
});
