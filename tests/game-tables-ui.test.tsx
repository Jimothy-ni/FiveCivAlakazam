// @vitest-environment jsdom
import { useEffect, useRef } from 'react';
import { describe, expect, it } from 'vitest';
import { newProject, newTweak } from '../src/core/factory';
import { gameTables } from '../src/core/gameTables.generated';
import { GameTables, type KeptPlace } from '../src/renderer/src/GameTables';
import { setShowGameNames } from '../src/renderer/src/gameNames';
import { hasTableWords, nameOfRow, owners, reference, relations, rowGroups, tableName, tables, topics } from '../src/renderer/src/tableBrowser';
import { act } from 'react';
import { StateProvider, useAppState, type AppState } from '../src/renderer/src/state';
import { buttonByText, click, key, mountApp, render, typeInto, wait } from './support/renderer';

/** The page left at a list ("Units") or an item of it ("Units~UNIT_SCOUT"), as the app keeps it for the next visit. */
function leftAt(address: string, session: number): KeptPlace {
  const [table, id] = address.split('~') as [string, string?];
  const row = id ? reference[table]!.find((r) => (r.Type || r.Name) === id) : undefined;
  if (id) expect(row, address).toBeTruthy();
  return { session, trail: { at: 0, places: [{ shown: { table }, query: '', within: '', ...(row ? { chosen: { table, row } } : {}) }] } };
}

async function open(table?: string, project = newProject('My changes', 'Modder')) {
  let last: AppState;
  function Probe() {
    const { state, dispatch } = useAppState();
    last = state;
    useEffect(() => {
      dispatch({ type: 'loadProject', projectDir: '/test', project });
    }, [dispatch]);
    const kept = useRef<KeptPlace | null>(null);
    if (table && state.project) kept.current ??= leftAt(table, state.session);
    return state.project ? <GameTables kept={kept} /> : null;
  }
  const c = await render(<StateProvider><Probe /></StateProvider>);
  return { c, ...hands(c), current: () => last };
}

/** Looking at the page and using it, by its parts. */
function hands(c: ParentNode) {
  const rows = () => Array.from(c.querySelectorAll<HTMLButtonElement>('.gt-rows .rj-browse-row'));
  const named = (b: Element) => b.querySelector('span')!.childNodes[0]!.textContent;
  // A pointer's press counts its clicks; browse-list.js's move by key does not.
  const press = (el: Element) => act(async () => {
    (el as HTMLElement).focus?.();
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  });
  const row = async (name: string) => {
    const b = rows().find((r) => named(r) === name);
    expect(b, name).toBeTruthy();
    await press(b!);
  };
  const button = async (words: string | RegExp, scope: ParentNode = c) => {
    // A heading's own way to its whole list is named by it.
    const b = buttonByText(scope, words) ?? Array.from(scope.querySelectorAll<HTMLElement>('dt button')).find((x) => (typeof words === 'string' ? x.getAttribute('aria-label') === `Whole list: ${words}` : words.test(x.getAttribute('aria-label')!)));
    expect(b, String(words)).toBeTruthy();
    await press(b!);
  };
  return {
    rows, row, button, names: () => rows().map(named),
    details: () => c.querySelector<HTMLElement>('.rj-browse-details')!,
    title: () => c.querySelector('#look-up-details')!.textContent,
    chosen: () => rows().filter((r) => r.getAttribute('aria-current') === 'true').map(named),
    heads: () => Array.from(c.querySelectorAll('.gt-rows .rj-browse-group'), (h) => h.textContent),
    where: () => c.querySelector('.gt-where [role=status]')!.textContent,
    search: (words: string) => typeInto(c.querySelector<HTMLInputElement>('.gt-tools input')!, words),
    searched: () => c.querySelector<HTMLInputElement>('.gt-tools input')!.value,
    topic: (name: string) => button(new RegExp('^' + name), c.querySelector('.rj-browse-topics')!),
    /** The items under one heading of "Linked with". */
    link: (label: string) => Array.from(c.querySelectorAll('.gt-links > div')).find((d) => d.querySelector('dt span')!.textContent === label),
  };
}

async function browse(app: HTMLElement) {
  await act(async () => {
    buttonByText(app.querySelector('#side')!, /^Look up the game/)!.click();
    await import('../src/renderer/src/GameTables');
  });
  expect(app.querySelector('.gt-browser')).toBeTruthy();
}
const named = tables.filter(hasTableWords).length;
const scout = { existing: 'UNIT_SCOUT' };

describe('Look up the game: topics, the list and the details', () => {
  it('opens at the units by era, with nothing chosen, and one topic’s lists unfolded', async () => {
    const { c, heads, where, title, chosen, topic, names } = await open();
    expect(document.activeElement?.id).toBe('editor-heading');
    expect(where()).toBe('Units 148 entries');
    expect(heads()[1]).toBe('Ancient era');
    expect(chosen()).toEqual([]);
    expect(title()).toBe('Units');
    const open_ = () => Array.from(c.querySelectorAll('.rj-browse-topics [aria-expanded=true]'), (b) => b.textContent);
    expect(open_()).toEqual(['Units and promotions']);
    // The best known topic and list first.
    await topic('Buildings and cities');
    expect(open_()).toEqual(['Buildings and cities']);
    expect(where()).toBe('Buildings and wonders 140 entries');
    expect(names()).toContain('Granary');
    expect(c.querySelector('.gt-lists [aria-current=true]')!.textContent).toBe('Buildings and wonders140');
  });

  it('names its three parts, says each figure in words, and offers three sizes', async () => {
    const { c, rows } = await open();
    expect(Array.from(c.querySelectorAll('.gt-browse > [role=group]'), (g) => g.getAttribute('aria-label'))).toEqual(['Topics', 'Units']);
    const labels = rows().map((r) => r.getAttribute('aria-label'));
    expect(labels).toContain('Swordsman, Needs Iron Working, strength 14, moves 2, cost 75');
    // What fights at range by its ranged strength, named so; the nuclear weapons have neither.
    expect(labels.find((l) => l!.startsWith('Archer,'))).toMatch(/, ranged strength 7, /);
    expect(labels.find((l) => l!.startsWith('Bomber,'))).toMatch(/, ranged strength 65, /);
    expect(labels.find((l) => l!.startsWith('Guided Missile,'))).toMatch(/, ranged strength 60, /);
    expect(labels.find((l) => l!.startsWith('Atomic Bomb,'))).toMatch(/, nuclear, /);
    // The game keeps "cannot be trained" as a cost of -1 and "no strength" as 0.
    expect(labels).toContain('Settler, strength none, moves 2, cost none');
    const list = c.querySelector<HTMLElement>('.gt-rows')!;
    const sizes = c.querySelector<HTMLElement>('[data-rj-density-for]')!;
    expect(sizes.dataset.rjDensityFor).toBe(list.dataset.rjBrowse);
    expect(Array.from(sizes.querySelectorAll('button'), (b) => b.value)).toEqual(['comfortable', 'compact', 'dense']);
  });

  it('puts the game name in its own column with “Show game names” on, and finds a list by it', async () => {
    setShowGameNames(true);
    try {
      const { c, rows, topic, search, names } = await open();
      expect(Array.from(c.querySelectorAll('.gt-rows .rj-browse-cols span'), (s) => s.textContent)).toEqual(['Name', 'Game name', 'Strength', 'Moves', 'Cost']);
      expect(rows()[0]!.querySelector('.gt-dense')!.textContent).toMatch(/^UNIT_/);
      await topic('All lists');
      expect(rows()).toHaveLength(367);
      await search('UnitGameplay2DScripts');
      expect(names()).toEqual(['Sounds when selected']);
    } finally {
      setShowGameNames(false);
    }
  });

  it('holds every list: by topic, all together, and the game’s own with game names on', async () => {
    expect(tables).toHaveLength(367);
    for (const t of tables) {
      const [first] = reference[t]!;
      if (first) expect(Object.keys(first)).toEqual(gameTables[t]);
    }
    for (const names of [false, true]) {
      const all = topics(names).flatMap((t) => [...t.items, ...t.more]);
      expect(new Set(all).size).toBe(all.length);
      expect(all.length).toBe(names ? 367 : named);
    }
    const { c, topic, where, rows, row, title, button } = await open();
    await topic('All lists');
    expect(where()).toBe(`All lists ${named} lists`);
    expect(rows()).toHaveLength(named);
    expect(c.textContent).toContain(`${367 - named} more lists have only the game’s own name.`);
    expect(c.textContent).not.toMatch(/Unit gameplay 2 D scripts|Def Unit|Handicap infos/);
    // A list chosen among the lists says what it is; opening it is a press of its own, so the arrow keys can pass by.
    await row('Unit · Upgrades to');
    expect(title()).toBe('Unit · Upgrades to');
    expect(where()).toBe(`All lists ${named} lists`);
    await button('Open this list');
    expect(where()).toBe('Unit · Upgrades to 106 entries');
  });

  it('shows every row of the longest list, and keeps every row in one group', async () => {
    const { rows } = await open('Defines');
    expect(rows()).toHaveLength(reference.Defines!.length);
    for (const t of tables) expect(rowGroups(t).reduce((n, g) => n + g.rows.length, 0), t).toBe(reference[t]!.length);
  });

  it('names an item as its picker does, and a row in words', () => {
    const row = (table: string, type: string) => nameOfRow(table, reference[table]!.find((r) => r.Type === type)!);
    expect(row('Builds', 'BUILD_WELL')).toBe('Oil Well');
    expect(row('Processes', 'PROCESS_WORLD_FAIR')).toBe('World’s Fair');
    expect(row('GreatWorks', 'GREAT_WORK_NIGHT_ON_BALD_MOUNTAIN')).toBe('Night on Bald Mountain');
    expect(row('Controls', 'CONTROL_NEXTCITY')).toBe('Next city');
    expect(nameOfRow('MovementRates', reference.MovementRates![0]!)).toBe('On foot, 1 tile');
    expect(nameOfRow('Unit_Flavors', reference.Unit_Flavors![0]!)).toBe('Settler · Expansion 21');
    expect(tableName('HandicapInfos')).toBe('Difficulty levels');
    expect(tableName('HandicapInfo_Goodies')).toBe('Difficulty level · Ancient ruin rewards');
  });
});

describe('Look up the game: search', () => {
  it('finds an item in any list, the best match first, and narrows to a topic', async () => {
    const { c, search, names, heads, topic, where, row, title } = await open('Buildings');
    await search('scout');
    expect(names()[0]).toBe('Scout');
    expect(heads()).toEqual(expect.arrayContaining(['Units', 'Promotions', 'Combat types', 'Economic strategies']));
    const topicsShown = Array.from(c.querySelectorAll('.rj-browse-topics button span:first-child'), (s) => s.textContent);
    expect(topicsShown).toEqual(['Everything found', 'Units and promotions', 'Game rules and setup', 'Computer players']);
    await topic('Computer players');
    expect(heads()).toEqual(['Economic strategies']);
    await topic('Everything found');
    await row('Scout');
    expect(title()).toBe('Scout');
    expect(where()).toMatch(/^Found 11 items/);
  });

  it('finds by another name players know, by a list’s name, and by what the open list’s rows hold', async () => {
    const { search, names, heads, row, title, where } = await open('Units');
    await search('recon units');
    expect(names()).toContain('Scouts');
    await search('barbarian camp');
    expect(names()).toContain('Encampment');
    await search('upgrades to');
    await row('Unit · Upgrades to');
    expect(title()).toBe('Unit · Upgrades to');
    await search('iron working');
    expect(heads()).toEqual(['Technologies', 'Units with “iron working” in a setting']);
    expect(names()).toEqual(expect.arrayContaining(['Iron Working', 'Swordsman', 'Legion']));
    expect(where()).toMatch(/^Found 1 item, \d+ entries with it in a setting$/);
  });

  it('shows the first of many and the rest on request; says so when it finds nothing', async () => {
    const { c, search, rows, button, searched, where } = await open();
    await search('an');
    expect(rows().length).toBeLessThan(230);
    const many = Number(/^Show all ([\d,]+)$/.exec(buttonByText(c, /^Show all/)!.textContent!)![1]!.replace(',', ''));
    await button(/^Show all/);
    expect(rows()).toHaveLength(many);
    await search('zzqqx');
    expect(rows()).toHaveLength(0);
    // Said where a screen reader hears it, in the line over the list, and once.
    expect(c.querySelector('.gt-where [role=status]')!.textContent).toBe('Nothing matches “zzqqx”.');
    expect(c.textContent!.match(/Nothing matches/g)).toHaveLength(1);
    await button('Clear the search');
    expect(searched()).toBe('');
    expect(document.activeElement).toBe(c.querySelector('.gt-tools input'));
    expect(where()).toBe('Units 148 entries');
  });

  it('hides a chosen item the search leaves out, and shows it again after', async () => {
    const { c, row, search, title } = await open();
    await row('Warrior');
    await search('granary');
    expect(title()).toBe('Nothing chosen');
    expect(c.querySelector('.rj-browse-details')!.textContent).toContain('Choose one in the list');
    await search('');
    expect(title()).toBe('Warrior');
  });

  it('goes from the search box into the list with the Down arrow', async () => {
    const { c, search, title } = await open();
    await search('swordsman');
    await key(c.querySelector('.gt-tools input')!, { key: 'ArrowDown' });
    expect(document.activeElement!.textContent).toMatch(/^Swordsman/);
    expect(title()).toBe('Swordsman');
  });
});

describe('Look up the game: links, and the way back', () => {
  it('links an item both ways, to the item itself and not to a row about it', async () => {
    const { row, link, button, title, where, chosen, details } = await open();
    await row('Swordsman');
    expect(link('Unlocked by technology')!.textContent).toContain('Iron Working');
    expect(link('Upgrades to')!.textContent).toContain('Longswordsman');
    expect(link('Units that upgrade to it')!.textContent).toContain('Warrior');
    // Through the class the game names it by, which has no page for a beginner.
    expect(link('Unique units that take its place')!.textContent).toContain('Rome · Legion');
    await button('Iron Working', details());
    expect([title(), where(), chosen()]).toEqual(['Iron Working', 'Technologies 81 entries', ['Iron Working']]);
    expect(document.activeElement!.textContent).toBe('Iron Working');
    expect(link('Leads to')!.textContent).toContain('Metal Casting');
    await button('Swordsman', details());
    expect([title(), where()]).toEqual(['Swordsman', 'Units 148 entries']);
    // The unique unit itself, not its civilization; from there, the civilization it belongs to.
    await button('Rome · Legion', details());
    expect(title()).toBe('Legion');
    expect(link('The civilization it belongs to')!.querySelector('dd')!.textContent).toBe('Rome');
  });

  it('opens a link’s whole list for the one item, and from there every row', async () => {
    const { button, details, where, names, title } = await open('Units~UNIT_SCOUT');
    await button('Promotions it starts with', details());
    expect(where()).toBe('Starting promotions for units · Scout 1 entry');
    expect(names()).toEqual(['Scout · Ignores Terrain Cost']);
    expect(title()).toBe('Starting promotions for units · Scout');
    await button('Show the whole list');
    expect(where()).toBe('Starting promotions for units 307 entries');
  });

  it('goes back and forward over presses, not over each row an arrow key passes', async () => {
    const { c, row, rows, title, button, details, searched, search } = await open();
    const back = () => buttonByText(c, 'Back')!;
    expect(back().getAttribute('aria-disabled')).toBe('true');
    await row('Warrior');
    for (const name of ['Worker', 'Archer', 'Swordsman']) await click(rows().find((r) => r.textContent!.startsWith(name))!);
    await search('scout');
    await row('Scout');
    await button('Archer', details());
    expect(title()).toBe('Archer');
    await key(window, { key: 'ArrowLeft', altKey: true });
    expect([title(), searched()]).toEqual(['Scout', 'scout']);
    await button('Back');
    expect([title(), searched()]).toEqual(['Swordsman', '']);
    expect(back().getAttribute('aria-disabled')).toBe('true');
    await key(window, { key: 'ArrowRight', altKey: true });
    await button('Forward');
    expect(title()).toBe('Archer');
    await act(async () => { window.dispatchEvent(new MouseEvent('mouseup', { button: 3 })); });
    expect(title()).toBe('Scout');
  });

  it('keeps the place while you are on another page; chosen again in the side list it starts over, and Back undoes that', async () => {
    const c = await mountApp(newProject('My changes', 'Modder'));
    await browse(c);
    let page = hands(c.querySelector('#main')!);
    await page.search('golden');
    await page.row('Golden Age from Victories');
    await click(buttonByText(c.querySelector('#side')!, /^Mod properties/)!);
    expect(c.querySelector('.gt-browser')).toBeNull();
    await browse(c);
    page = hands(c.querySelector('#main')!);
    expect([page.searched(), page.title()]).toEqual(['golden', 'Golden Age from Victories']);
    await browse(c);
    expect([page.searched(), page.title()]).toEqual(['', 'Units']);
    await page.button('Back');
    expect([page.searched(), page.title()]).toEqual(['golden', 'Golden Age from Victories']);
    // Game rules, the other page with steps of its own, starts over too.
    const rules = () => click(buttonByText(c.querySelector('#side')!, /^Game rules/)!);
    await rules();
    const heading = () => c.querySelector('.fc-rule-boxes h2')!.textContent;
    await click(buttonByText(c.querySelector('.fc-rule-list')!, /^Grow cities/)!);
    expect(heading()).toMatch(/^Grow cities/);
    await rules();
    expect(heading()).toBe('A few to start with');
  });

  it('gives the page the preview’s room, and the preview back after', async () => {
    const c = await mountApp(newProject('My changes', 'Modder'));
    await browse(c);
    expect(c.querySelector<HTMLElement>('#preview')!.hidden).toBe(true);
    await click(buttonByText(c.querySelector('#side')!, /^Mod properties/)!);
    expect(c.querySelector<HTMLElement>('#preview')!.hidden).toBe(false);
  });
});

describe('Look up the game: into your mod', () => {
  it('opens at the item you came from, whose change it opens, and goes to its list', async () => {
    const project = newProject('Navigation', 'Builder');
    project.components.push({ ...newTweak('Alpha'), row: scout, columns: { Combat: 9 } },
      { ...newTweak('Bravo'), row: scout, columns: { Moves: 4 } }, newTweak('Warrior'));
    const app = await mountApp(project);
    await click(buttonByText(app.querySelector('.fc-side')!, /Alpha/)!);
    await browse(app);
    const page = hands(app.querySelector('#main')!);
    expect(page.title()).toBe('Scout');
    await page.row('Warrior');
    await page.button('Look up the game’s Scout');
    expect(page.title()).toBe('Scout');
    // "Change this unit" opens the change you came from, among two of the Scout.
    const change = buttonByText(page.details(), 'Change this unit')!;
    expect(document.getElementById(change.getAttribute('aria-describedby')!)!.textContent).toBe('Opens “Alpha”, already in your mod.');
    expect(buttonByText(page.details(), /^Open /)).toBeFalsy();
    await page.button('Promotions it starts with', page.details());
    expect(buttonByText(page.details(), /^Open /)?.textContent).toBe('Open Alpha · Free promotions');
    expect(buttonByText(page.details(), /^Open Warrior/)).toBeFalsy();
    await page.button(/^Open Alpha/, page.details());
    await wait(80);
    expect(app.querySelector('.fc-editor [data-field="Unit_FreePromotions"]')).toBeTruthy();
    expect(app.querySelector('.fc-side [aria-current="true"]')?.textContent).toContain('Alpha');
  });

  it('opens the change that owns the list when a different change edits the same unit', async () => {
    const project = newProject('Navigation', 'Builder');
    project.components.push({ ...newTweak('Training'), row: scout, lists: {
      Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_SHOCK_1' }] },
    } }, { ...newTweak('Speed'), row: scout, columns: { Moves: 4 } });
    const { current, button, details } = await open('Units~UNIT_SCOUT', project);
    await button('Promotions it starts with', details());
    await button('Open Training · Free promotions');
    expect(current().selection).toBe(project.components[0]!.id);
    expect(current().editRevision).toBe(0);
  });

  it('recognizes both editors of a shared list', () => {
    expect(owners('UnitPromotions_UnitCombats', reference.UnitPromotions_UnitCombats![0]).map(o => o.spec.table))
      .toEqual(expect.arrayContaining(['UnitPromotions_UnitCombats', 'UnitCombat_Promotions']));
    expect(relations).toContainEqual({ table: 'Unit_FreePromotions', column: 'PromotionType', target: 'UnitPromotions' });
  });

  it('only offers existing owners for a list without example rows', async () => {
    const project = newProject('Victory', 'Builder');
    project.components.push({ ...newTweak('Space race'), area: 'victory', row: { existing: 'VICTORY_SPACE_RACE' } });
    const { c } = await open('VictoryPointAwards', project);
    expect(c.textContent).toContain('nothing here');
    expect(buttonByText(c, /^Open Space race · Victory points/)).toBeTruthy();
  });

  it('browsing changes nothing in the mod', async () => {
    const { c, button, details, row, search, current } = await open('Units~UNIT_SCOUT');
    expect(c.textContent).toContain('The game’s own settings');
    // The game's own names wait for "Show game names".
    expect(c.textContent).not.toContain('UNIT_SCOUT');
    expect(buttonByText(c, /^Open /)).toBeFalsy();
    await button('Promotions it starts with', details());
    await row('Scout · Ignores Terrain Cost');
    await search('gold');
    expect(current().editRevision).toBe(0);
    expect(current().project!.components).toEqual([]);
  });

  it('a search from a list of one item’s is headed as what it is, a search of everything', async () => {
    const { c, button, details, search, where } = await open('Units~UNIT_ARCHER');
    await button(/Promotions it starts with|How the computer|Civilizations/, details());
    expect(where()).toMatch(/ · Archer/);
    await search('warrior');
    expect(where()).toMatch(/^Found /);
    expect(where()).not.toMatch(/Archer/);
    expect(c).toBeTruthy();
  });

  it('“All 9” of a link with no list of its own shows the rest in place', async () => {
    const { button, details, link } = await open('UnitPromotions~PROMOTION_SENTRY');
    const needs = () => link('Needs one of these first')!.querySelectorAll('dd button');
    expect(needs()).toHaveLength(7);
    await button('All 9', details());
    expect(needs()).toHaveLength(9);
    expect(document.activeElement).toBe(needs()[6]);
    expect(new Set([...needs()].map((b) => b.textContent)).size).toBe(9);
  });

  it('“Change this unit” adds the change and opens it', async () => {
    const { button, current } = await open('Units~UNIT_SWORDSMAN');
    await button('Change this unit');
    expect(current().project!.components).toMatchObject([{ area: 'unit', row: { existing: 'UNIT_SWORDSMAN' }, name: 'Swordsman changes' }]);
    expect(current().selection).toBe(current().project!.components[0]!.id);
  });

  it('“Make a new … from this” adds a new item based on it, where 5CAM can make one', async () => {
    const wonder = await open('Buildings~BUILDING_PYRAMID');
    await wonder.button('Make a new building from this');
    expect(wonder.current().project!.components).toMatchObject([{ area: 'building', row: { new: 'BUILDING_PYRAMID' }, ext: { availability: { mode: 'wonder' } } }]);
    const tech = await open('Technologies~TECH_OPTICS');
    expect(tech.details().textContent).toMatch(/starts with its cost, its effects and what it requires/);
    await tech.button('Make a new technology from this');
    expect(tech.current().project!.components).toMatchObject([{ area: 'technology', row: { new: null }, columns: { AllowsEmbarking: 1, Era: 'ERA_CLASSICAL' } }]);
    const civ = await open('Civilizations~CIVILIZATION_FRANCE');
    await civ.button('Make a new civilization from this');
    expect(civ.current().project!.components).toMatchObject([{ area: 'civilization', ext: { borrowArtFromCiv: 'CIVILIZATION_FRANCE', borrowSceneFromLeader: 'LEADER_NAPOLEON' } }]);
    const specialist = await open('Specialists~SPECIALIST_ARTIST');
    expect(buttonByText(specialist.c, 'Change this specialist')).toBeTruthy();
    expect(buttonByText(specialist.c, /^Make a new/)).toBeUndefined();
  });

  it.each(['Defines~MIN_CITY_RANGE', 'Defines~AI_HANDICAP', 'PostDefines~AI_HANDICAP'])('offers “Change this rule” for %s, opening it on Game rules', async table => {
    const { button, current } = await open(table);
    await button('Change this rule');
    expect(current().selection).toBe('page:rules:' + table.split('~')[1]);
    expect(current().editRevision).toBe(0);
  });

  it('shows a rule’s value', async () => {
    const { details } = await open('Defines~MIN_CITY_RANGE');
    expect(details().querySelector('.rj-kv')!.textContent).toBe('Value3');
  });

  it.each(['MapScripts', 'VictoryPointAwards'])('offers no change for %s', async table => {
    const { c, current } = await open(table);
    expect(buttonByText(c, /^Change this|^Open |^Make a new/)).toBeFalsy();
    expect(current().editRevision).toBe(0);
  });

  it('selects an existing rule change by its actual settings', async () => {
    const project = newProject('Rules', 'Builder');
    project.components.push({ ...newTweak('Distance'), area: 'defines', row: { existing: '' }, columns: { MIN_CITY_RANGE: 4 } });
    project.components.push({ ...newTweak('Later blank'), area: 'defines', row: { existing: '' }, columns: { MIN_CITY_RANGE: '' } });
    const { current, button } = await open('Defines~MIN_CITY_RANGE', project);
    await button('Open Distance');
    expect(current().selection).toBe(project.components[0]!.id);
    expect(current().editRevision).toBe(0);
  });

  it.each(['Defines', 'PostDefines'])('explains an excluded rule in %s', async table => {
    const { c } = await open(table + '~STANDARD_CLIMATE');
    expect(c.textContent).toContain('Every new game starts with the temperate climate');
    expect(buttonByText(c, /^Open /)).toBeFalsy();
  });

  it('explains a fixed list without offering to edit it', async () => {
    const { c } = await open('UnitAIInfos~UNITAI_WORKER');
    expect(c.textContent).toContain('a fixed list');
    expect(buttonByText(c, /^Open /)).toBeFalsy();
  });

  it('keeps every setting reachable: what the item has first, the rest folded', async () => {
    const { details } = await open('Units~UNIT_SWORDSMAN');
    const lists = details().querySelectorAll('section:last-child .rj-kv');
    const has = lists[0]!.textContent!;
    expect(has).toContain('Movement animationOn foot, heavy');
    expect(has).not.toMatch(/Empty|One of the game’s/);
    const fold = lists[1]!.closest('details')!;
    expect(fold.open).toBe(false);
    const shown = lists[0]!.querySelectorAll('dt').length + lists[1]!.querySelectorAll('dt').length;
    const unnamed = Number(/(\d+) more settings have/.exec(details().textContent!)![1]);
    expect(shown + unnamed).toBe(gameTables.Units!.length);
  });
});

it('shows a rule’s number as the Game rules page does, the stored one beside it in the details', async () => {
  const { rows, details } = await open('Defines~CITY_STRENGTH_DEFAULT');
  const row = rows().find((r) => r.textContent!.startsWith('Base city strength'))!;
  expect(row.querySelector('.rj-num')!.textContent).toBe('8');
  expect(details().textContent).toContain('8 (stored as 800)');
});
