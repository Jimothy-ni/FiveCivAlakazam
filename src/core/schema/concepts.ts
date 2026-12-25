/**
 * Encyclopedia pages (Concepts): where a page is listed in its section, and the traps of its
 * settings, over the game's pages and this mod's as they end. One place for the editor (its pickers and its "Where it
 * appears" preview), validation (a new page and a change to a game page alike), the generator (the place it writes)
 * and "What this mod does". Every claim is from docs/reference/game-code/encyclopedia-and-screens.md (read in the game's
 * CivilopediaScreen.lua and AdvisorInfoPopup.lua, not run in a game). The data (sections, advisors, the game's pages
 * and their names) is in ./conceptPages.ts. Pure data and functions, browser-safe.
 */

import type { ConceptComponent, ModComponent, ModProject, TweakComponent } from '../types';
import { isNew, isTweak, textOf } from '../types';
import { componentTypeName } from '../ids';
import { orderForGeneration } from '../generate/order';
import { CONCEPT_ADVISORS, GAME_PAGES, RELATED_TABLE, SECTION_BY_HEADER, gameConceptValue, gamePageLabel, isGamePage, sectionLabel } from './conceptPages';
import { searchNames } from './conceptSearch';
import { quotedName } from '../format';

export * from './conceptPages';

// ---------------------------------------------------------------- pages as they end in this mod

/** A page as it ends in this mod: one of the game's after this mod's changes, or one of this mod's own. */
export interface PageEnd {
  type: string;
  /** Its name in words (a game page's name in words; this mod's own page's name, or the new title a change gives). */
  label: string;
  /** Its section (`CivilopediaHeaderType`) as it ends; undefined for none. */
  section: string | undefined;
  before: string | undefined;
  /** Its `InsertAfter` as written: the game's, or the one the app writes with a place of this mod's ({@link placedAfter}). */
  after: string | undefined;
  /** This mod's own page. */
  own?: ConceptComponent | undefined;
  /** This mod's changes to this game page, in project order. */
  changes: TweakComponent[];
  /** Whether it is one of the game's pages. */
  game: boolean;
  /** This mod places it before a page itself (a new page's place, or a change's), so the app writes its `InsertAfter`. */
  placedByMod?: boolean | undefined;
}

const isSet = (v: unknown) => v !== undefined && v !== null && v !== '';

/** A column of a game page after this mod's changes: the last change that sets it wins (changes are written in order); `null` set means none. */
function changedValue(type: string, changes: readonly TweakComponent[], column: string): string | undefined {
  for (let i = changes.length - 1; i >= 0; i--) {
    const t = changes[i]!;
    if (!(column in t.columns)) continue;
    const v = t.columns[column];
    if (v === null) return undefined;
    if (isSet(v)) return String(v);
  }
  return gameConceptValue(type, column);
}

/** Whether a change of these sets the column (to something or to nothing). */
const setsColumn = (changes: readonly TweakComponent[], column: string) => changes.some((t) => column in t.columns && t.columns[column] !== '');

/** A new page's own value of a column (blank and "none" are none: a new page is written fresh). */
const ownValue = (c: ConceptComponent, column: string): string | undefined => (isSet(c.columns[column]) ? String(c.columns[column]) : undefined);

/** Everything worked out about the pages of one project, once per project object and prefix (an edit makes a new project). */
interface PagesModel {
  all: PageEnd[];
  byType: Map<string, PageEnd>;
  /** Each section's order, worked out once. */
  orders: Map<string, SectionOrder>;
  /** The order each section would have without one page of this mod's places, by that page's Type (worked out when asked). */
  without: Map<string, SectionOrder>;
}

const MODELS = new WeakMap<ModProject, Map<string, PagesModel>>();
const NO_PROJECT = new Map<string, PagesModel>();

/**
 * Every page as it ends in this mod, in table order: the game's pages (IDs 0-504) after this mod's changes, then
 * this mod's own pages in the order the mod writes them (generate/order.ts: each gets the next ID as it loads). A
 * page this mod places before another also gets the `InsertAfter` the app writes for it ({@link placedAfter}).
 * Worked out once per project object and prefix.
 */
export function pagesAsTheyEnd(project: ModProject | undefined, prefix: string): PageEnd[] {
  return model(project, prefix).all;
}

function model(project: ModProject | undefined, prefix: string): PagesModel {
  const byPrefix = project ? (MODELS.get(project) ?? MODELS.set(project, new Map()).get(project)!) : NO_PROJECT;
  const hit = byPrefix.get(prefix);
  if (hit) return hit;
  const built = buildModel(project, prefix);
  byPrefix.set(prefix, built);
  return built;
}

function buildModel(project: ModProject | undefined, prefix: string): PagesModel {
  const components = project?.components ?? [];
  // This mod's changes by the page they change, in one pass, in project order.
  const changesOf = new Map<string, TweakComponent[]>();
  for (const c of components) {
    if (!isTweak(c) || c.area !== 'concept' || !c.row.existing) continue;
    (changesOf.get(c.row.existing) ?? changesOf.set(c.row.existing, []).get(c.row.existing)!).push(c);
  }
  const all: PageEnd[] = [];
  for (const type of GAME_PAGES) {
    const changes = changesOf.get(type) ?? [];
    const renamed = changes.map((t) => textOf(t, 'Description').trim()).filter(Boolean).pop();
    all.push({
      type,
      label: renamed ?? gamePageLabel(type),
      section: changedValue(type, changes, 'CivilopediaHeaderType'),
      before: changedValue(type, changes, 'InsertBefore'),
      after: gameConceptValue(type, 'InsertAfter'),
      changes,
      game: true,
      placedByMod: setsColumn(changes, 'InsertBefore') && changedValue(type, changes, 'InsertBefore') !== undefined,
    });
  }
  // This mod's own pages in the order they are written, which is the order their rows get their IDs.
  const own = (project ? orderForGeneration(components, prefix) : []).filter((c): c is ConceptComponent => isNew(c, 'concept'));
  for (const c of own) {
    all.push({
      type: componentTypeName('concept', c, prefix),
      label: c.name.trim() || 'Unnamed page',
      section: ownValue(c, 'CivilopediaHeaderType'),
      before: ownValue(c, 'InsertBefore'),
      after: undefined,
      own: c,
      changes: [],
      game: false,
      placedByMod: ownValue(c, 'InsertBefore') !== undefined,
    });
  }
  const byType = new Map(all.map((p) => [p.type, p]));
  const m: PagesModel = { all, byType, orders: new Map(), without: new Map() };
  // A page this mod places before another also waits for the page before that one (the game's own 15 places are
  // written so): only "before" lets an earlier page in table order (a game page) be taken before its place
  // (encyclopedia-and-screens.md K10.4). In the order the mod writes them, each against the pages as the earlier ones leave them.
  const placed = [...all.filter((p) => p.game && p.placedByMod), ...all.filter((p) => !p.game && p.placedByMod)];
  for (const p of placed) {
    if (!p.section || !p.before) continue;
    const others = sectionOrder(all.filter((x) => x !== p), p.section);
    if (others.broken.length > 0 || others.loop) continue;
    const at = others.pages.findIndex((x) => x.type === p.before);
    if (at < 0) continue;
    p.after = at > 0 ? others.pages[at - 1]!.type : undefined;
    m.without.set(p.type, others);
  }
  return m;
}

/** A section's order in the model, worked out once. */
function orderIn(m: PagesModel, header: string): SectionOrder {
  const hit = m.orders.get(header);
  if (hit) return hit;
  const o = sectionOrder(m.all, header);
  m.orders.set(header, o);
  return o;
}

/** The `InsertAfter` the app writes for a page this mod places before another (the page before that one), or undefined. */
export function placedAfter(project: ModProject | undefined, prefix: string, type: string): string | undefined {
  const p = model(project, prefix).byType.get(type);
  return p?.placedByMod ? p.after : undefined;
}

/** How the encyclopedia orders one section (encyclopedia-and-screens.md K10), and what went wrong doing it. */
interface SectionOrder {
  pages: PageEnd[];
  /** A page placed against one that is not a page of this section: the game stops setting up the encyclopedia (K10.5). */
  broken: { page: PageEnd; column: 'InsertBefore' | 'InsertAfter'; names: string }[];
  /** Pages placed against each other in a ring: the game keeps the section in table order (K10.6). */
  loop: boolean;
}

/**
 * The order the encyclopedia lists a section in, worked out as its script does (CivilopediaScreen.lua 276-389):
 * gathered in table order; a page with no place of its own is placed after the nearest earlier page with none; then,
 * over and over, the first page in table order with nothing left to wait for is taken (a page with "before X" makes X
 * wait for it, one with "after X" waits for X). A ring leaves the table order.
 */
export function sectionOrder(all: readonly PageEnd[], header: string): SectionOrder {
  const pages = all.filter((p) => p.section === header);
  const byType = new Map(pages.map((p) => [p.type, p]));
  const after = pages.map((p) => p.after);
  // Keeping the order: read the original places (an earlier page is never changed before it is looked at).
  for (let i = pages.length - 1; i >= 0; i--) {
    const p = pages[i]!;
    if (p.before !== undefined || p.after !== undefined) continue;
    for (let j = i - 1; j >= 0; j--) {
      const q = pages[j]!;
      if (q.before === undefined && q.after === undefined) {
        after[i] = q.type;
        break;
      }
    }
  }
  const waits = new Map<PageEnd, Set<PageEnd>>(pages.map((p) => [p, new Set<PageEnd>()]));
  const broken: SectionOrder['broken'] = [];
  pages.forEach((p, i) => {
    if (p.before !== undefined) {
      const x = byType.get(p.before);
      if (x) waits.get(x)!.add(p);
      else broken.push({ page: p, column: 'InsertBefore', names: p.before });
    }
    const a = after[i];
    if (a !== undefined) {
      const x = byType.get(a);
      if (x) waits.get(p)!.add(x);
      else broken.push({ page: p, column: 'InsertAfter', names: a });
    }
  });
  if (broken.length > 0) return { pages, broken, loop: false };
  const sorted: PageEnd[] = [];
  while (sorted.length < pages.length) {
    const next = pages.find((p) => waits.get(p)?.size === 0);
    if (!next) return { pages, broken, loop: true };
    sorted.push(next);
    waits.delete(next);
    for (const w of waits.values()) w.delete(next);
  }
  return { pages: sorted, broken, loop: false };
}

/** A page's name in words for a message: this mod's own in quotes, a game page as "the game's page …". */
function pageWords(project: ModProject | undefined, type: string, prefix: string): string {
  const p = model(project, prefix).byType.get(type);
  if (p && !p.game) return `this mod’s page ${quotedName(p.label)}`;
  if (isGamePage(type)) return `the game’s page “${p?.label ?? gamePageLabel(type)}”`;
  return 'a page that does not exist';
}

// ---------------------------------------------------------------- checks

/** One problem of {@link conceptChecks}. */
interface ConceptCheck {
  /** Something not filled in yet (ValidationIssue `todo`). */
  todo?: true;
  severity: 'error' | 'warning';
  message: string;
  field: string;
}

/** What a page placed wrong does in the game (K10.5), said once. */
const BREAKS =
  'the game would stop setting up the Civilopedia at this page’s section, leaving its lists of technologies, units, buildings and everything after them empty';

/**
 * The traps of a page's settings (encyclopedia-and-screens.md K3, K7, K9, K10), for a new page (`component`) or a change to a
 * game page (`change`): its section, its place, a page placed against it that it moves away from, a ring of places, a
 * place the game does not keep, game pages it moves, and a title the encyclopedia's search cannot find.
 */
export function conceptChecks(project: ModProject | undefined, prefix: string, item: { component: ConceptComponent } | { change: TweakComponent }): ConceptCheck[] {
  const out: ConceptCheck[] = [];
  const mine = 'component' in item;
  const type = mine ? componentTypeName('concept', item.component, prefix) : item.change.row.existing;
  if (!type) return out;
  const m = model(project, prefix);
  const self = m.byType.get(type);
  if (!self) return out;
  const columns = mine ? item.component.columns : item.change.columns;
  const section = self.section;
  const placeLabel = mine ? '“At the end of its section”' : '“Where the game puts it”';

  // A page with no section, or one that is not one of the 25, is never listed (K9).
  if (section === undefined || !SECTION_BY_HEADER.has(section)) {
    out.push({
      severity: mine ? 'error' : 'warning',
      message:
        section === undefined
          ? 'it has no section, so the Civilopedia never lists it and it cannot be searched for. Choose a section.'
          : `its section “${section}” is not one of the Civilopedia’s 25, so it is never listed and cannot be searched for. Choose a section.`,
      field: 'CivilopediaHeaderType',
    });
    return out;
  }

  const order = orderIn(m, section);
  // Its own place names a page that is not of its section (K10.5).
  for (const b of order.broken.filter((x) => x.page === self)) {
    const other = m.byType.get(b.names);
    const where = other?.section ? `in ${sectionLabel(other.section) ?? 'another section'}` : 'in no section';
    if (b.column === 'InsertBefore' && (mine || 'InsertBefore' in columns)) {
      out.push({
        severity: 'error',
        message: `it is placed before ${pageWords(project, b.names, prefix)}, which is ${other ? where : 'not a page'}, not in ${sectionLabel(section)}: ${BREAKS}. Choose a page of ${sectionLabel(section)}, or ${placeLabel}.`,
        field: 'InsertBefore',
      });
    } else {
      // A game page's own place (kept from the game), broken by moving it to another section.
      out.push({
        severity: 'error',
        message: `the game places this page ${b.column === 'InsertBefore' ? 'before' : 'after'} ${pageWords(project, b.names, prefix)}, ${where}. If you move it to ${sectionLabel(section)}, ${BREAKS}. ${b.column === 'InsertBefore' ? 'Choose where it goes under “Place it before”, or keep its section.' : 'Choose where it goes under “Place it before” (5CAM then sets its place for you), or keep its section.'}`,
        field: b.column === 'InsertBefore' ? 'InsertBefore' : 'CivilopediaHeaderType',
      });
    }
  }
  // A page placed against this one, left behind when this change moves it to another section (K10.5).
  if (!mine && 'CivilopediaHeaderType' in columns) {
    for (const p of m.all) {
      if (p === self || p.section === section) continue;
      const column = p.before === type ? 'InsertBefore' : p.after === type ? 'InsertAfter' : undefined;
      if (!column || p.section === undefined || !SECTION_BY_HEADER.has(p.section)) continue;
      out.push({
        severity: 'error',
        message: `${pageWords(project, p.type, prefix)} is placed ${column === 'InsertBefore' ? 'before' : 'after'} this page in ${sectionLabel(p.section)}. If this page moves to ${sectionLabel(section)}, ${BREAKS}. Keep its section${p.own ? ', or place that page elsewhere' : ''}.`,
        field: 'CivilopediaHeaderType',
      });
    }
  }
  // Placed before itself: it waits for itself, a ring of one (K10.6).
  if (self.before === type) {
    out.push({ severity: 'error', message: `it is placed before itself. Choose another page, or ${placeLabel}.`, field: 'InsertBefore' });
  } else if (order.loop && (mine || 'InsertBefore' in columns)) {
    out.push({
      severity: 'warning',
      message: `the pages of ${sectionLabel(section)} are placed before each other in a ring, so the game cannot follow the places and lists the section in the order the pages were added. Place one of them ${placeLabel}.`,
      field: 'InsertBefore',
    });
  } else if (self.placedByMod && self.before && order.broken.length === 0 && !order.loop) {
    const at = order.pages.indexOf(self);
    const next = order.pages[at + 1];
    // The place does not land (K10.4): said with where it goes instead.
    if (next?.type !== self.before) {
      out.push({
        severity: 'warning',
        message: `the game would not list it just before ${pageWords(project, self.before, prefix)}: the places of the pages around it come first, so it lands at page ${at + 1} of ${order.pages.length}${next ? `, before ${pageWords(project, next.type, prefix)}` : ', at the end'}. Choose another page to place it before.`,
        field: 'InsertBefore',
      });
    }
    // Game pages it moves away from their neighbours (a page the game places itself, such as the Great Admiral's).
    const before = m.without.get(self.type);
    if (before) {
      const was = before.pages.map((p) => p.type);
      const now = order.pages.filter((p) => p !== self).map((p) => p.type);
      const moved = now.find((t, i) => t !== was[i]);
      if (moved) {
        out.push({
          severity: 'warning',
          message: `placing it here also moves ${pageWords(project, moved, prefix)} away from the pages it is listed with, as the game orders the section. Choose another page to place it before, or check the order under “Where it appears”.`,
          field: 'InsertBefore',
        });
      }
    }
  }
  // Who answers in the advisor's window: one of four, or that window stops (K7).
  const advisor = mine ? ownValue(item.component, 'Advisor') : changedValue(type, [item.change], 'Advisor');
  if (advisor !== undefined && !CONCEPT_ADVISORS.some((a) => a.value === advisor)) {
    out.push({
      severity: 'error',
      message: `its advisor “${advisor}” is not one of the four, so the advisor’s window showing it would stop with an error before listing its related pages. Choose one of the four.`,
      field: 'Advisor',
    });
  }
  // A new page with no text shows only its title.
  if (mine && !textOf(item.component, 'Summary').trim()) {
    out.push({ severity: 'warning', todo: true, message: 'it has no text yet, so the Civilopedia shows only its title. Write its text.', field: 'texts.Summary' });
  }
  // Its title is the name of something the encyclopedia lists later: its search finds only that (K3).
  const title = mine ? item.component.name : textOf(item.change, 'Description');
  const clash = title.trim() ? searchNames(project, title) : undefined;
  if (clash) {
    out.push({
      severity: 'warning',
      message: `its title is also the name of ${clash}, which the Civilopedia lists after Game Concepts, so its search box finds only that and never this page (the search keeps one entry per name). Choose another title.`,
      field: mine ? 'name' : 'texts.Description',
    });
    return out;
  }
  // Another page of the same title: both are in Game Concepts, and the one set up last keeps the search's one entry (K3).
  const same = title.trim().toLowerCase();
  const setUp = [...SECTION_BY_HEADER.keys()].flatMap((header) => orderIn(m, header).pages);
  const later = same ? setUp.slice(setUp.indexOf(self) + 1).filter((p) => p.label.trim().toLowerCase() === same).at(-1) : undefined;
  if (later) {
    out.push({
      severity: 'warning',
      message: `${pageWords(project, later.type, prefix)} has the same title and comes later in Game Concepts, so the Civilopedia’s search box finds only that one and never this page (the search keeps one entry per name). Choose another title.`,
      field: mine ? 'name' : 'texts.Description',
    });
  }
  return out;
}

// ---------------------------------------------------------------- words

/** Where a page is listed, in words: its section and the pages either side of it, as the game orders them. */
export function whereItAppears(project: ModProject | undefined, prefix: string, type: string): { section: string; at: number; of: number; before?: string | undefined; after?: string | undefined; pages: PageEnd[]; self: PageEnd; loop: boolean } | undefined {
  const m = model(project, prefix);
  const self = m.byType.get(type);
  const label = sectionLabel(self?.section);
  if (!self || !label) return undefined;
  const order = orderIn(m, self.section!);
  if (order.broken.length > 0) return undefined;
  const at = order.pages.indexOf(self);
  return { section: label, at: at + 1, of: order.pages.length, after: order.pages[at - 1]?.label, before: order.pages[at + 1]?.label, pages: order.pages, self, loop: order.loop };
}

/** The line saying where a page is listed, for "What this mod does". */
function whereLine(project: ModProject | undefined, prefix: string, type: string): string {
  const where = whereItAppears(project, prefix, type);
  return where
    ? `Listed in the Civilopedia under Game Concepts, ${where.section}, page ${where.at} of ${where.of}${where.after ? `, after “${where.after}”` : ''}${where.before ? `, before “${where.before}”` : ''}.`
    : 'Not listed in the Civilopedia: see the problems.';
}

/** "What this mod does" lines for a new page: where it is listed, what it shows, and where its related pages show. */
export function conceptDoesWords(project: ModProject | undefined, c: ConceptComponent, prefix: string): string[] {
  const type = componentTypeName('concept', c, prefix);
  const related = c.lists?.[RELATED_TABLE]?.added?.length ?? 0;
  return [
    whereLine(project, prefix, type),
    'The page shows its title and its text; it has no picture (the game’s pages have none).',
    ...(related > 0 ? ['Its related pages show as buttons in the advisor’s window (opened from the tutorial’s advisor), not in the Civilopedia.'] : []),
  ];
}

/** "What this mod does" for a change to a game page that moves it: where it is listed now. */
export function conceptChangeWords(project: ModProject | undefined, prefix: string, change: ModComponent): string[] {
  if (!isTweak(change) || change.area !== 'concept' || !change.row.existing) return [];
  if (!('CivilopediaHeaderType' in change.columns) && !('InsertBefore' in change.columns)) return [];
  return [whereLine(project, prefix, change.row.existing).replace(/\.$/, '')];
}
