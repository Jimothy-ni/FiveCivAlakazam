/**
 * Encyclopedia pages (Concepts and Concepts_RelatedConcept), a new kind of item and a
 * change to the game's own. What the game's code does with each setting is in
 * docs/reference/game-code/encyclopedia-and-screens.md (CivilopediaScreen.lua, AdvisorInfoPopup.lua).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newConcept, newProject, newTweak } from '../src/core/factory';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { TABLE_FIELDS, columnGroupColumns } from '../src/core/schema/tableFields';
import { DB_TABLE_COLUMNS } from '../src/core/schema/civ5db.generated';
import { CONCEPT_SECTIONS, GAME_PAGES, HAND_NAMED_PAGES, gamePageLabel, pagesAsTheyEnd, sectionOrder, whereItAppears, type PageEnd } from '../src/core/schema/concepts';
import { KEYS } from '../src/core/schema/uiActions';
import { asGameParagraphs } from '../src/core/vendor/domains/civ5/game-text';
import { RANKS, quoteKey } from '../src/core/schema/historicRankings';
import { componentMethodsUsed } from '../src/core/methodCatalog';
import { loadProject } from '../src/core/migrate';
import { CURRENT_FORMAT_VERSION, type ConceptComponent, type ModComponent, type ModProject, type TweakComponent } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { parseCsv } from '../src/core/vendor/modules/csv';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Pages', 'Test');
  p.components.push(...components);
  return p;
};
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);
const on = (p: ModProject, c: ModComponent, field: string) => issuesOf(p, c.id).filter((i) => i.field === field);
const page = (name: string, patch: Partial<ConceptComponent> = {}): ConceptComponent => ({ ...newConcept(name), ...patch });
const change = (target: string, patch: Partial<TweakComponent> = {}): TweakComponent => {
  const t = newTweak(`${target} changes`);
  t.area = 'concept';
  t.row = { existing: target };
  return { ...t, ...patch };
};
const csv = (name: string) => {
  const [head, ...body] = parseCsv(readFileSync(join(process.cwd(), 'docs/reference/civ5db', `${name}.csv`), 'utf8'));
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i] ?? ''])));
};
const fileOf = (p: ModProject, path: string) => generateMod(p).files.find((f) => f.path === path)?.content ?? '';

describe('the encyclopedia page kind', () => {
  it('is a kind of item everywhere: registry, Add menu, change area, method catalogue', () => {
    expect(COMPONENT_KINDS).toContain('concept');
    expect(COMPONENT_DEFS.concept.label).toBe('Civilopedia page');
    expect(tweakTargetInfo('concept').table).toBe('Concepts');
    expect(tweakTargetInfo('concept').types.size).toBe(504);
    expect(componentTypeName('concept', page('Orchard Lore'), '')).toBe('CONCEPT_ORCHARD_LORE');
    expect(componentMethodsUsed(page('Orchard Lore')).map((m) => m.id)).toEqual(expect.arrayContaining(['concept.page', 'concept.place']));
  });

  it('offers exactly the 25 sections the game’s pages use (CivilopediaScreen.lua 241-265), in the encyclopedia’s order', () => {
    const used = new Set(csv('Concepts').map((r) => r.CivilopediaHeaderType).filter(Boolean));
    expect(CONCEPT_SECTIONS).toHaveLength(25);
    expect(new Set(CONCEPT_SECTIONS.map((s) => s.header))).toEqual(used);
    expect(CONCEPT_SECTIONS[0]!.header).toBe('HEADER_CITIES');
    expect(CONCEPT_SECTIONS[24]!.header).toBe('HEADER_WORLDCONGRESS');
    // Every section's words are plain, and every game page has a label with no code.
    for (const s of CONCEPT_SECTIONS) expect(s.label).not.toMatch(/_|HEADER/);
    expect(gamePageLabel('CONCEPT_WHERE_TO_FOUND_CITIES')).toBe('Where to found cities');
    expect(GAME_PAGES[0]).toBe('CONCEPT_CITIES');
  });

  it('every column is a box or left out with a reason, for a new one and a change to the game', () => {
    const all = DB_TABLE_COLUMNS.Concepts!;
    const f = TABLE_FIELDS.Concepts!;
    const covered = [...f.featured, ...(f.hidden ?? []).map((h) => h.column), ...columnGroupColumns(f.groups)];
    expect([...covered].sort()).toEqual([...all].sort());
    const info = tweakTargetInfo('concept');
    expect([...info.columns, ...info.hidden.map((h) => h.column), 'ID', 'Type'].sort()).toEqual([...all].sort());
    expect(info.helpColumn).toBe('Summary');
  });

  it('starts in Cities, answered by the Economic advisor, with no warning but its missing text', () => {
    const c = newConcept('Canals');
    expect(c.row).toEqual({ new: null });
    expect(c.columns).toEqual({ CivilopediaHeaderType: 'HEADER_CITIES', Advisor: 'ECONOMIC' });
    const p = projectOf(c);
    expect(issuesOf(p, c.id).map((i) => i.field)).toEqual(['texts.Summary']);
    c.texts = { Summary: 'Words.' };
    expect(issuesOf(projectOf(c), c.id)).toEqual([]);
  });
});

describe('where a page is listed (CivilopediaScreen.lua 276-389, encyclopedia-and-screens.md K10)', () => {
  const p = (type: string, section: string, before?: string, after?: string): PageEnd => ({ type, label: type, section, before, after, changes: [], game: true });

  it('keeps the table order of pages with no place of their own, and puts a new one last', () => {
    const order = sectionOrder([p('A', 'S'), p('B', 'S'), p('C', 'S'), p('X', 'T'), p('N', 'S')], 'S');
    expect(order.pages.map((x) => x.type)).toEqual(['A', 'B', 'C', 'N']);
  });

  it('“before” places a page just before the one it names; “after” does not', () => {
    expect(sectionOrder([p('A', 'S'), p('B', 'S'), p('C', 'S'), p('N', 'S', 'B')], 'S').pages.map((x) => x.type)).toEqual(['A', 'N', 'B', 'C']);
    expect(sectionOrder([p('A', 'S'), p('B', 'S'), p('C', 'S'), p('N', 'S', 'A')], 'S').pages.map((x) => x.type)).toEqual(['N', 'A', 'B', 'C']);
    // After A: B also follows A, comes first in table order, and the chain keeps winning.
    expect(sectionOrder([p('A', 'S'), p('B', 'S'), p('C', 'S'), p('N', 'S', undefined, 'A')], 'S').pages.map((x) => x.type)).toEqual(['A', 'B', 'C', 'N']);
  });

  it('finds a place naming a page of another section (the script errors), and a ring (it keeps table order)', () => {
    const broken = sectionOrder([p('A', 'S'), p('N', 'S', 'X'), p('X', 'T')], 'S');
    expect(broken.broken.map((b) => [b.page.type, b.column, b.names])).toEqual([['N', 'InsertBefore', 'X']]);
    const ring = sectionOrder([p('A', 'S', 'B'), p('B', 'S', 'A')], 'S');
    expect(ring.loop).toBe(true);
    expect(ring.pages.map((x) => x.type)).toEqual(['A', 'B']);
  });

  it('reproduces the game’s own order where it places pages itself (Great People: the Great Admiral before its ability)', () => {
    const order = sectionOrder(pagesAsTheyEnd(undefined, ''), 'HEADER_PEOPLE').pages.map((x) => x.type);
    expect(order.indexOf('CONCEPT_GREAT_ADMIRAL')).toBe(order.indexOf('CONCEPT_GREAT_ADMIRAL_ABILITY') - 1);
    expect(order.indexOf('CONCEPT_SPECIALISTS_AND_GREAT_PEOPLE_SPECIALISTS_WRITER')).toBe(order.indexOf('CONCEPT_SPECIALISTS_AND_GREAT_PEOPLE_SPECIALISTS_MUSICIAN') - 1);
    // No game section is broken or a ring.
    for (const s of CONCEPT_SECTIONS) {
      const o = sectionOrder(pagesAsTheyEnd(undefined, ''), s.header);
      expect(o.broken, s.header).toEqual([]);
      expect(o.loop, s.header).toBe(false);
    }
  });

  it('says where a new page appears, with its neighbours', () => {
    const c = page('Orchard Lore', { columns: { CivilopediaHeaderType: 'HEADER_CITIES', Advisor: 'ECONOMIC', InsertBefore: 'CONCEPT_WHERE_TO_FOUND_CITIES' } });
    const where = whereItAppears(projectOf(c), '', 'CONCEPT_ORCHARD_LORE')!;
    expect(where.section).toBe('Cities');
    expect(where.before).toBe('Where to found cities');
    expect(where.after).toBe('Founding cities');
    expect(where.of).toBe(37);
  });
});

describe('checks (encyclopedia-and-screens.md K7, K9, K10)', () => {
  it('refuses a place before a page of another section, and before itself', () => {
    const c = page('Orchard Lore', { columns: { CivilopediaHeaderType: 'HEADER_CITIES', Advisor: 'ECONOMIC', InsertBefore: 'CONCEPT_COMBAT' }, texts: { Summary: 'x' } });
    const p = projectOf(c);
    const errs = on(p, c, 'InsertBefore');
    expect(errs.map((i) => i.severity)).toEqual(['error']);
    expect(errs[0]!.message).toContain('Combat rules');
    expect(errs[0]!.message).not.toMatch(/CONCEPT_|HEADER_/);
    c.columns = { ...c.columns, InsertBefore: 'CONCEPT_ORCHARD_LORE' };
    expect(on(projectOf(c), c, 'InsertBefore').map((i) => i.severity)).toContain('error');
  });

  it('refuses a section that is not one of the 25, and an advisor that is not one of the four', () => {
    const c = page('Orchard Lore', { columns: { CivilopediaHeaderType: 'HEADER_MODS', Advisor: 'CULTURE' }, texts: { Summary: 'x' } });
    const p = projectOf(c);
    expect(on(p, c, 'CivilopediaHeaderType').some((i) => i.severity === 'error')).toBe(true);
    // The pages are worked out once per project object (an edit makes a new one): a new project for the next edit.
    c.columns = { CivilopediaHeaderType: 'HEADER_CITIES', Advisor: 'CULTURE' };
    expect(on(projectOf(c), c, 'Advisor').some((i) => i.severity === 'error')).toBe(true);
  });

  it('refuses moving a game page another page is placed against, or one the game places itself', () => {
    // The Great Admiral's ability page is placed after the Great Admiral page (and so is ability 2).
    const moved = change('CONCEPT_GREAT_ADMIRAL', { columns: { CivilopediaHeaderType: 'HEADER_CITIES' } });
    const p = projectOf(moved);
    const errs = on(p, moved, 'CivilopediaHeaderType').filter((i) => i.severity === 'error');
    expect(errs.length).toBeGreaterThan(0);
    expect(errs.map((i) => i.message).join(' ')).toContain('Great Admiral: ability');
    // A page nothing is placed against, with no place of its own, moves freely.
    const free = change('CONCEPT_CITIES', { columns: { CivilopediaHeaderType: 'HEADER_ADVISORS' } });
    expect(issuesOf(projectOf(free), free.id)).toEqual([]);
  });

  it('refuses a related page that is the page itself', () => {
    const c = page('Orchard Lore', { texts: { Summary: 'x' } });
    c.lists = { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_ORCHARD_LORE' }] } };
    expect(issuesOf(projectOf(c), c.id).some((i) => i.severity === 'error' && i.field?.startsWith('Concepts_RelatedConcept'))).toBe(true);
  });

  it('refuses a page whose game name the game already has', () => {
    const c = page('Cities', { texts: { Summary: 'x' } });
    expect(issuesOf(projectOf(c), c.id).some((i) => i.severity === 'error')).toBe(true);
  });
});

describe('what the mod writes', () => {
  it('a new page: its row in XML with its own text keys, paragraphs in the game’s markup, related pages both ways', () => {
    const c = page('Orchard Lore', {
      columns: { CivilopediaHeaderType: 'HEADER_CITIES', Advisor: 'SCIENCE', InsertBefore: 'CONCEPT_WHERE_TO_FOUND_CITIES' },
      texts: { Summary: 'Apples grow here.\nPears too.\n\nPlant them early.' },
      lists: { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_FOUNDING_CITIES' }] } },
    });
    const p = projectOf(c);
    const xml = generateMod(p).files.find((f) => f.path.startsWith('XML/Concept_'))!.content;
    expect(xml).toContain('<Type>CONCEPT_ORCHARD_LORE</Type>');
    expect(xml).toContain('<Topic>TXT_KEY_CONCEPT_ORCHARD_LORE_TITLE</Topic>');
    expect(xml).toContain('<Description>TXT_KEY_CONCEPT_ORCHARD_LORE_TITLE</Description>');
    expect(xml).toContain('<Summary>TXT_KEY_CONCEPT_ORCHARD_LORE_TEXT</Summary>');
    expect(xml).toContain('<InsertBefore>CONCEPT_WHERE_TO_FOUND_CITIES</InsertBefore>');
    // Also after the page before it, as the game's own places are written, so the game keeps the place (K10.4).
    expect(xml).toContain('<InsertAfter>CONCEPT_FOUNDING_CITIES</InsertAfter>');
    expect(xml).not.toContain('AdvisorQuestion');
    expect(xml).toMatch(/<ConceptType>CONCEPT_ORCHARD_LORE<\/ConceptType>\s*<RelatedConcept>CONCEPT_FOUNDING_CITIES<\/RelatedConcept>/);
    expect(xml).toMatch(/<ConceptType>CONCEPT_FOUNDING_CITIES<\/ConceptType>\s*<RelatedConcept>CONCEPT_ORCHARD_LORE<\/RelatedConcept>/);
    const text = fileOf(p, 'XML/GameText.xml');
    expect(text).toContain('Apples grow here.[NEWLINE]Pears too.[NEWLINE][NEWLINE]Plant them early.');
    const explain = generateMod(p).explain.find((e) => e.title === 'Civilopedia page: Orchard Lore')!;
    expect(explain.details.join(' ')).toContain('Cities, page 3 of 37');
    expect(explain.details.join(' ')).toContain('Advisor who answers: Science advisor');
    expect(explain.details.join(' ')).toContain('Section: Cities');
  });

  it('a change to a game page: new words under keys of its own, its section and place, both ways for related pages', () => {
    const t = change('CONCEPT_CITIES', {
      columns: { CivilopediaHeaderType: 'HEADER_ADVISORS', InsertBefore: 'CONCEPT_ADVISORS_TURNINGOFF' },
      texts: { Description: 'Towns', Summary: 'One.\n\nTwo.' },
      lists: { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_HAPPINESS' }], removed: [{ RelatedConcept: 'CONCEPT_BUILDINGS' }] } },
    });
    const p = projectOf(t);
    expect(issuesOf(p, t.id)).toEqual([]);
    const db = runOnRealDb(p, /^Concepts/);
    const row = rows(db, 'SELECT * FROM Concepts WHERE Type = ?', 'CONCEPT_CITIES')[0]!;
    expect(row.CivilopediaHeaderType).toBe('HEADER_ADVISORS');
    expect(row.InsertBefore).toBe('CONCEPT_ADVISORS_TURNINGOFF');
    expect(String(row.Summary)).toMatch(/^TXT_KEY_.*5CAM_HELP$/);
    const related = (a: string, b: string) => rows(db, 'SELECT * FROM Concepts_RelatedConcept WHERE ConceptType = ? AND RelatedConcept = ?', a, b).length;
    expect(related('CONCEPT_CITIES', 'CONCEPT_HAPPINESS')).toBe(1);
    expect(related('CONCEPT_HAPPINESS', 'CONCEPT_CITIES')).toBe(1);
    expect(related('CONCEPT_CITIES', 'CONCEPT_BUILDINGS')).toBe(0);
    expect(fileOf(p, 'XML/GameText.xml')).toContain('One.[NEWLINE][NEWLINE]Two.');
    const words = generateMod(p).explain.flatMap((e) => e.details).join(' ');
    expect(words).toContain('new title “Towns”');
    expect(words).toContain('new text: “One. Two.”');
  });

  it('turns typed paragraphs into the game’s markup', () => {
    expect(asGameParagraphs('  A\r\nB  \n \n\nC  ')).toBe('A[NEWLINE]B[NEWLINE][NEWLINE]C');
    expect(asGameParagraphs('One line')).toBe('One line');
  });
});

describe('saved files', () => {
  it('a page saved and loaded again stays the same', () => {
    const c = page('Orchard Lore', { texts: { Summary: 'x' }, lists: { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_CITIES' }] } } });
    const p = projectOf(c);
    const back = loadProject(JSON.parse(JSON.stringify(p)));
    expect(back.components[0]).toEqual(c);
  });

  it('a file of an older format holding a page is refused, as no older app made one', () => {
    const p = { ...projectOf(), formatVersion: 9, components: [{ id: 'x', kind: 'concept', name: 'Old' }] };
    expect(() => loadProject(JSON.parse(JSON.stringify(p)))).toThrow(/does not know its kind/);
    // Pages came with format 11.
    expect(CURRENT_FORMAT_VERSION).toBe(16);
  });

  it('a format-10 file is upgraded to the current format without tripping on a page, or on a kind added since (none can hold one)', () => {
    // A format-10 file as an app of that format wrote it: the two expansion tick boxes, no choice per package.
    const kinds = ['concept', 'greatWork', 'religion', 'process'] as const;
    const p = projectOf(...kinds.map((k) => (COMPONENT_DEFS[k].create as (n?: string) => ModComponent)(`Old ${k}`)));
    const properties: Record<string, unknown> = { ...p.properties };
    delete properties.packages;
    const ten = { ...p, formatVersion: 10, properties: { ...properties, requiresBraveNewWorld: true, requiresGodsAndKings: false } };
    const changed: string[] = [];
    const back = loadProject(JSON.parse(JSON.stringify(ten)), [], changed);
    expect(back.formatVersion).toBe(CURRENT_FORMAT_VERSION);
    expect(back.components.map((c) => c.area)).toEqual([...kinds]);
    expect(back.components[0]).toEqual(p.components[0]);
  });
});

describe('the end-of-game ranking (HistoricRankings, encyclopedia-and-screens.md Part 5)', () => {
  const rank = (key: string, patch: Partial<TweakComponent> = {}): TweakComponent => {
    const t = newTweak(`${key} changes`);
    t.area = 'historicRanking';
    t.row = { existing: key };
    return { ...t, ...patch };
  };

  it('is a change area over the 21 ranks, keyed by the name’s text key, labelled in words', () => {
    const info = tweakTargetInfo('historicRanking');
    expect(info.table).toBe('HistoricRankings');
    expect(info.keyColumn).toBe('HistoricLeader');
    expect(info.types.size).toBe(21);
    expect(RANKS[0]).toBe('TXT_KEY_DQ_LEADER_NAME_1');
    expect(info.groups[0]!.options[0]!.label).toBe('Rank 1 (2,500 points)');
    expect(info.groups[0]!.options[20]!.label).toBe('Rank 21 (0 points)');
    // Every column the ranking screen reads is offered (ID is the table's numbering only).
    expect([...info.columns, 'ID'].sort()).toEqual([...DB_TABLE_COLUMNS.HistoricRankings!].sort());
    // Each game row's quote is its name's key with _QUOTE, which the text rewrite relies on.
    for (const r of csv('HistoricRankings')) expect(r.LeaderQuote).toBe(quoteKey(r.HistoricLeader!));
  });

  it('rewrites the name and quote under the game’s own keys, keeps the row’s identity, and sets its score', () => {
    const t = rank('TXT_KEY_DQ_LEADER_NAME_2', { columns: { LeaderScore: 2300 }, texts: { HistoricLeader: 'Queen of the Deep', LeaderQuote: 'The sea remembers.' } });
    const p = projectOf(t);
    expect(issuesOf(p, t.id)).toEqual([]);
    const db = runOnRealDb(p, /^HistoricRankings$/);
    const row = rows(db, 'SELECT * FROM HistoricRankings WHERE HistoricLeader = ?', 'TXT_KEY_DQ_LEADER_NAME_2')[0]!;
    expect(row.LeaderScore).toBe(2300);
    expect(row.LeaderQuote).toBe('TXT_KEY_DQ_LEADER_NAME_2_QUOTE');
    const text = fileOf(p, 'XML/GameText.xml');
    expect(text).toMatch(/<Delete Tag="TXT_KEY_DQ_LEADER_NAME_2"\s*\/>/);
    expect(text).toContain('Queen of the Deep');
    expect(text).toContain('The sea remembers.');
    expect(text).not.toContain('5CAM_NAME');
    const words = generateMod(p).explain.flatMap((e) => e.details).join(' ');
    expect(words).toContain('renamed to “Queen of the Deep”');
    expect(words).toContain('new quote: “The sea remembers.”');
    expect(words).toMatch(/Score needed 2250 → 2300/);
  });

  it('warns when a score breaks the order, so a rank is never given, and when no rank needs 0', () => {
    const tooHigh = rank('TXT_KEY_DQ_LEADER_NAME_3', { columns: { LeaderScore: 2400 } });
    const p = projectOf(tooHigh);
    const w = on(p, tooHigh, 'LeaderScore').map((i) => i.message).join(' ');
    expect(w).toMatch(/never given/);
    expect(w).toContain('rank 2 (2,250 points)');
    const tooLow = rank('TXT_KEY_DQ_LEADER_NAME_2', { columns: { LeaderScore: 1500 } });
    expect(on(projectOf(tooLow), tooLow, 'LeaderScore').map((i) => i.message).join(' ')).toMatch(/rank 3 .*never given/);
    const last = rank('TXT_KEY_DQ_LEADER_NAME_21', { columns: { LeaderScore: 100 } });
    expect(on(projectOf(last), last, 'LeaderScore').map((i) => i.message).join(' ')).toMatch(/fewer than 100 gets no rank/);
    const fine = rank('TXT_KEY_DQ_LEADER_NAME_3', { columns: { LeaderScore: 2100 } });
    expect(issuesOf(projectOf(fine), fine.id)).toEqual([]);
  });

  it('says in the score’s hint that a new rank would never be given', () => {
    expect(tweakTargetInfo('historicRanking').quickFields[0]!.hint).toMatch(/new rank could only come after it and would never be given/);
  });
});

describe('the order pages end in, and titles that meet', () => {
  const rank = (key: string, patch: Partial<TweakComponent> = {}): TweakComponent => {
    const t = newTweak(`Rank change ${Math.random().toString(36).slice(2, 6)}`);
    t.area = 'historicRanking';
    t.row = { existing: key };
    return { ...t, ...patch };
  };

  it('a game page placed before another lands just before it (InsertAfter written as the game writes its own)', () => {
    const t = change('CONCEPT_CITIES', { columns: { CivilopediaHeaderType: 'HEADER_ADVISORS', InsertBefore: 'CONCEPT_ADVISORS_TURNINGOFF' } });
    const p = projectOf(t);
    const where = whereItAppears(p, '', 'CONCEPT_CITIES')!;
    expect(where.before).toBe(gamePageLabel('CONCEPT_ADVISORS_TURNINGOFF'));
    expect(where.at).toBe(where.of - 1);
    expect(issuesOf(p, t.id)).toEqual([]);
    const db = runOnRealDb(p, /^Concepts$/);
    expect(rows(db, 'SELECT InsertAfter FROM Concepts WHERE Type = ?', 'CONCEPT_CITIES')[0]!.InsertAfter).toBe('CONCEPT_ADVISORS_CONTACTING');
    const words = generateMod(p).explain.flatMap((e) => e.details).join(' ');
    expect(words).toMatch(/Advisors, page 7 of 8/);
    expect(words).toContain('Changes the Civilopedia page “Cities” for every player');
  });

  it('every game page placed before every other page of its section lands just before it', () => {
    let missed = 0;
    for (const s of CONCEPT_SECTIONS) {
      const pages = sectionOrder(pagesAsTheyEnd(undefined, ''), s.header).pages;
      for (const target of pages.slice(1, 6)) {
        const mover = pages[pages.length - 1]!.type === target.type ? pages[0]! : pages[pages.length - 1]!;
        const p = projectOf(change(mover.type, { columns: { InsertBefore: target.type } }));
        if (whereItAppears(p, '', mover.type)?.before !== target.label) missed++;
      }
    }
    expect(missed).toBe(0);
  });

  it('the preview orders this mod’s pages as the mod writes them (a page another names is written first)', () => {
    const alpha = page('Alpha One', { texts: { Summary: 'x' }, lists: { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_BETA_TWO' }] } } });
    const beta = page('Beta Two', { texts: { Summary: 'x' } });
    const p = projectOf(alpha, beta);
    expect(generateMod(p).files.map((f) => f.path).filter((f) => f.startsWith('XML/Concept_'))).toEqual(['XML/Concept_Beta_Two.xml', 'XML/Concept_Alpha_One.xml']);
    expect(whereItAppears(p, '', 'CONCEPT_BETA_TWO')!.at).toBe(37);
    expect(whereItAppears(p, '', 'CONCEPT_ALPHA_ONE')!.at).toBe(38);
  });

  it('warns when a page’s title is the name of something the encyclopedia lists later (its search finds only that)', () => {
    const archer = page('Archer', { texts: { Summary: 'x' } });
    expect(on(projectOf(archer), archer, 'name').map((i) => i.message).join(' ')).toMatch(/the game’s unit “Archer”.*search/);
    const own = { ...newConcept('Sky Fort'), texts: { Summary: 'x' } };
    const unit = { ...(COMPONENT_DEFS.unit.create as (n?: string) => ModComponent)('Sky Fort') };
    expect(on(projectOf(own, unit), own, 'name').map((i) => i.message).join(' ')).toMatch(/this mod’s unit “Sky Fort”/);
  });

  it('a problem about one row of a list of the areas merged beside it carries the row, so Go to lands on it', () => {
    // A change to the road using a luxury resource on its second row (schema/childTables/routes.ts rowWarning).
    const road = newTweak('Road');
    road.area = 'route';
    road.row = { existing: 'ROUTE_ROAD' };
    road.lists = { Route_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_IRON', Cost: 1 }, { ResourceType: 'RESOURCE_WINE', Cost: 1 }] } };
    const issue = validateProject(projectOf(road)).find((i) => i.componentId === road.id && /Wine/.test(i.message));
    expect(issue).toMatchObject({ field: 'Route_ResourceQuantityRequirements', row: 1 });
  });

  it('the title check knows the kinds merged beside it: roads and religions are listed later, Great Works and city focuses never', () => {
    const said = (title: string, ...others: ModComponent[]) => {
      const p = page(title, { texts: { Summary: 'x' } });
      return on(projectOf(p, ...others), p, 'name').map((i) => i.message).join(' ');
    };
    // The game's: the road and railroad with the improvements, the religions before the beliefs (CivilopediaScreen.lua 1277-1321).
    expect(said('Road')).toMatch(/the game’s route “Road”/);
    expect(said('Buddhism')).toMatch(/the game’s religion “Buddhism”/);
    // This mod's: a religion is listed; a Great Work, a city focus, an era are not, so they never take the name.
    const make = (kind: 'religion' | 'greatWork' | 'process' | 'era') => (COMPONENT_DEFS[kind].create as (n?: string) => ModComponent)('Orchard Way');
    expect(said('Orchard Way', make('religion'))).toMatch(/this mod’s religion “Orchard Way”/);
    for (const kind of ['greatWork', 'process', 'era'] as const) expect(said('Orchard Way', make(kind)), kind).not.toMatch(/search/);
  });

  it('names run-together and misspelt game pages in words', () => {
    for (const t of HAND_NAMED_PAGES) expect(GAME_PAGES).toContain(t);
    expect(gamePageLabel('CONCEPT_CITY_COMBATUNITS')).toBe('City: combat units');
    expect(gamePageLabel('CONCEPT_HAPPINESS_UNHAHPPY')).toBe('Happiness: unhappy');
    // The topic, then what of it, never the two run together.
    expect(['CONCEPT_BUILDINGS_PALACE', 'CONCEPT_BUILDINGS_CAPTURED_CITIES', 'CONCEPT_FOOD_AND_CITY_GROWTH_SETTLERS', 'CONCEPT_SPECIALISTS_AND_GREAT_PEOPLE_GREAT_PEOPLE_GREAT_ENGINEER', 'CONCEPT_CITY_STATE_INFLUENCE_LEVELS_FRIENDS', 'CONCEPT_WHERE_TO_FOUND_CITIES', 'CONCEPT_CITIES'].map(gamePageLabel))
      .toEqual(['Buildings: palace', 'Buildings: captured cities', 'Food and city growth: settlers', 'Great People: Great Engineer', 'City-state influence: friends', 'Where to found cities', 'Cities']);
    const labels = GAME_PAGES.map(gamePageLabel);
    expect(labels.filter((l, i) => labels.indexOf(l) !== i)).toEqual([]);
    expect(labels.filter((l) => /\b(\w+) \1\b/i.test(l))).toEqual([]);
  });

  it('a rank’s line names it by place and changed score; two changes giving it words say so', () => {
    const t = rank('TXT_KEY_DQ_LEADER_NAME_1', { columns: { LeaderScore: 2600 }, texts: { HistoricLeader: 'Top' } });
    expect(generateMod(projectOf(t)).explain.flatMap((e) => e.details).join(' ')).toContain('Changes Rank 1 (2,600 points) for every player');
    const a = rank('TXT_KEY_DQ_LEADER_NAME_1', { texts: { HistoricLeader: 'Top' } });
    const b = rank('TXT_KEY_DQ_LEADER_NAME_1', { texts: { HistoricLeader: 'Other' } });
    const msg = validateProject(projectOf(a, b)).filter((i) => /both give/.test(i.message));
    expect(msg).toHaveLength(1);
    expect(msg[0]!.message).toMatch(/both give Rank 1 \(2,500 points\) a new name, and the game keeps one\. Keep it in one change\./);
    expect(msg[0]!.message).not.toMatch(/TXT_KEY|Rename/);
    expect(msg[0]!.field).toBe('texts.HistoricLeader');
  });

  it('refuses a rank’s name or quote set as a column, and never writes it; a quote keeps its paragraphs', () => {
    const t = rank('TXT_KEY_DQ_LEADER_NAME_2', { columns: { HistoricLeader: 'TXT_KEY_FOO' }, texts: { LeaderQuote: 'One.\n\nTwo.' } });
    const p = projectOf(t);
    expect(on(p, t, 'HistoricLeader').map((i) => i.severity)).toEqual(['error']);
    const sql = generateMod(p).files.map((f) => f.content).join('\n');
    expect(sql).not.toContain('TXT_KEY_FOO');
    expect(fileOf(p, 'XML/GameText.xml')).toContain('One.[NEWLINE][NEWLINE]Two.');
  });

  it('a related-page row’s problem is filed on its row, so Go to lands on it', () => {
    const c = page('Orchard Lore', { texts: { Summary: 'x' }, lists: { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_CITIES' }, { RelatedConcept: 'CONCEPT_CITIES' }, { RelatedConcept: 'CONCEPT_ORCHARD_LORE' }] } } });
    const rowsNamed = issuesOf(projectOf(c), c.id).filter((i) => i.field === 'Concepts_RelatedConcept').map((i) => i.row);
    expect(rowsNamed).toContain(2);
    // One problem for a row naming the page itself (the generic one), not two.
    expect(issuesOf(projectOf(c), c.id).filter((i) => i.field === 'Concepts_RelatedConcept' && i.row === 2)).toHaveLength(1);
  });

  it('placing a page before the Great Admiral moves the game’s own neighbours: warned', () => {
    const c = page('Orchard Lore', { columns: { CivilopediaHeaderType: 'HEADER_PEOPLE', Advisor: 'SCIENCE', InsertBefore: 'CONCEPT_GREAT_ADMIRAL_ABILITY' }, texts: { Summary: 'x' } });
    const w = on(projectOf(c), c, 'InsertBefore').map((i) => i.message).join(' ');
    expect(w).toMatch(/also moves|would not list it just before/);
  });

  it('works out the pages once per project: 100 pages validate quickly', () => {
    const pages = Array.from({ length: 100 }, (_, i) => page(`Page ${i}`, { texts: { Summary: 'x' }, columns: { CivilopediaHeaderType: 'HEADER_CITIES', Advisor: 'ECONOMIC', ...(i % 3 === 0 ? { InsertBefore: 'CONCEPT_FOUNDING_CITIES' } : {}) } }));
    const p = projectOf(...pages);
    validateProject(p); // warm
    const t0 = performance.now();
    validateProject(projectOf(...pages));
    expect(performance.now() - t0).toBeLessThan(400);
  });
});

describe('the screen controls (encyclopedia-and-screens.md Part 5)', () => {
  const ctl = (area: 'command' | 'interfaceMode' | 'control' | 'replayGraph', key: string, patch: Partial<TweakComponent> = {}): TweakComponent => {
    const t = newTweak(`${key} changes`);
    t.area = area;
    t.row = { existing: key };
    return { ...t, ...patch };
  };

  it('a command gets new words, a key, a place, a button picture; the game reads them', () => {
    const t = ctl('command', 'COMMAND_UPGRADE', { columns: { HotKey: 'KB_Y', ShiftDown: 1, OrderPriority: 160, IconAtlas: 'UNIT_ACTION_ATLAS', IconIndex: 5 }, texts: { Description: 'Refit', Help: 'Refits it.' } });
    const p = projectOf(t);
    expect(issuesOf(p, t.id)).toEqual([]);
    const db = runOnRealDb(p, /^Commands$/);
    const row = rows(db, 'SELECT * FROM Commands WHERE Type = ?', 'COMMAND_UPGRADE')[0]!;
    expect([row.HotKey, row.ShiftDown, row.OrderPriority, row.IconIndex]).toEqual(['KB_Y', 1, 160, 5]);
    expect(String(row.Description)).toMatch(/5CAM_NAME$/);
    const words = generateMod(p).explain.flatMap((e) => e.details).join(' ');
    expect(words).toContain('Button picture');
    expect(words).toMatch(/Key: U → Y/);
  });

  it('offers only the keys the game knows, in words', () => {
    expect(KEYS.find((k) => k.value === 'KB_NUMPAD5')!.label).toBe('Numpad 5');
    expect(KEYS).toHaveLength(108);
  });

  it('an interface mode’s pointer and a replay graph’s name; nothing is added', () => {
    const mode = ctl('interfaceMode', 'INTERFACEMODE_ATTACK', { columns: { CursorType: 'CURSOR_GO_TO' } });
    const graph = ctl('replayGraph', 'REPLAYDATASET_SCORE', { texts: { Description: 'Points' } });
    const p = projectOf(mode, graph);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(InterfaceModes|ReplayDataSets)$/);
    expect(rows(db, 'SELECT CursorType FROM InterfaceModes WHERE Type = ?', 'INTERFACEMODE_ATTACK')[0]!.CursorType).toBe('CURSOR_GO_TO');
    expect(String(rows(db, 'SELECT Description FROM ReplayDataSets WHERE Type = ?', 'REPLAYDATASET_SCORE')[0]!.Description)).toMatch(/5CAM_NAME$/);
  });
});
