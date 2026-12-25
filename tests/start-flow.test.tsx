// @vitest-environment jsdom
// The single Add chooser, Welcome examples, export and preview.
import { describe, expect, it } from 'vitest';
import { act } from 'react';
import { newProject, newBuilding } from '../src/core/factory';
import { EXAMPLE_PROJECTS } from '../src/core/examples';
import { fixtureParts } from './support/fixtureProjects';
import { firstStepAfterExport, EXPORT_PROFILES } from '../src/core/exportProfiles';
import { buttonByText, chooseOption, click, key, mountApp, typeInto, wait } from './support/renderer';
import type { ModProject } from '../src/core/types';
import { yieldEdit } from './support/lists';
import { isNew } from '../src/core/types';

const heading = () => document.getElementById('editor-heading');
const settle = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
const fieldKeysAround = (el: Element | null): string[] => {
  const out: string[] = [];
  for (let e = el?.closest('[data-field]'); e; e = e.parentElement?.closest('[data-field]') ?? null) out.push(e.getAttribute('data-field')!);
  return out;
};
const waitForField = async (key: string) => {
  for (let i = 0; i < 80 && !fieldKeysAround(document.activeElement).includes(key); i++) await wait(25);
  return fieldKeysAround(document.activeElement).includes(key);
};

/** Wait for the side list to hold this many items (an example's pictures are saved first). */
async function untilRows(c: ParentNode, n: number) {
  for (let i = 0; i < 80 && c.querySelectorAll('#component-rows .fc-nav').length < n; i++) await wait(50);
  expect(c.querySelectorAll('#component-rows .fc-nav')).toHaveLength(n);
}

/** Mount the Welcome page with a createProject that opens a fresh, empty project. */
async function createNew() {
  const c = await mountApp(null, { createProject: (name, authors) => Promise.resolve({ projectDir: '/p', project: newProject(name, authors) }) });
  await click(buttonByText(c, 'Create project')!);
  await settle();
  await wait(30);
  return c;
}

describe('the Add chooser', () => {
  // What makes something is a button with a plus; what leads to a page is a place with an arrow.
  const mostUsed = ['+ Create a civilization', '+ Create a unit', '+ Create a building', '> Change a game item', '> Change a game rule', '> Add files'];
  const tasks = (c: HTMLElement) => Array.from(c.querySelectorAll('#main [aria-labelledby="most-used-head"] button:not(.rj-help)'), b =>
    b.matches('.rj-add') ? `+ ${b.textContent}` : b.matches('.rj-place:has(> .rj-i-right)') ? `> ${b.getAttribute('aria-label')}` : b.textContent);
  const search = (c: HTMLElement) => c.querySelector<HTMLInputElement>('#main .fc-add-search input[type=search]')!;
  const results = (c: HTMLElement) => Array.from(c.querySelectorAll('#main .fc-add-results button:not(.rj-help)'), b => b.textContent);
  const fold = (c: HTMLElement, words: RegExp) => Array.from(c.querySelectorAll<HTMLDetailsElement>('#main details')).find(d => words.test(d.querySelector('summary')!.textContent!))!;

  it('opens on creation and on Add to your mod: one search, the most used, then folds', async () => {
    const c = await createNew();
    expect(heading()!.textContent).toBe('Add to your mod');
    expect(document.activeElement).toBe(heading());
    expect(search(c)).not.toBeNull();
    expect(tasks(c)).toEqual(mostUsed);
    for (const words of [/^Everything you can create 31Something new: a civilization, unit, /, /^Everything you can change 58What the game already has: its leaders, /, /^Start from an example 2The North Pole/]) {
      expect(fold(c, words), String(words)).toBeDefined();
      expect(fold(c, words).open).toBe(false);
    }
    const side = c.querySelector('#side')!;
    // The places that are always there, and the reason for the new project's warning while the chooser is open.
    for (const door of ['Mod properties', 'Game rules', 'Maps and media', 'Look up the game']) expect(buttonByText(side, new RegExp('^' + door.replace(/[()]/g, '\\$&'))), door).toBeDefined();
    expect(side.querySelector('.rj-empty')?.textContent).toMatch(/Your mod is empty\./);
    const preview = c.querySelector('#preview')!;
    expect(preview.hasAttribute('hidden')).toBe(true);
    expect(buttonByText(side, 'Add to your mod')!.hasAttribute('popovertarget')).toBe(false);
    await click(buttonByText(c.querySelector('#main')!, 'fill in the mod’s name and details first')!);
    expect(heading()!.textContent).toBe('Mod properties');
    expect(side.querySelector('.rj-empty')?.textContent).toContain('Choose “Add to your mod”.');
    await click(buttonByText(side, 'Add to your mod')!);
    expect(tasks(c)).toEqual(mostUsed);
  });

  it('finds kinds, the game’s items and rules from one word, each worded as what it does', async () => {
    const c = await createNew();
    await typeInto(search(c), 'swordsman');
    expect(results(c).slice(0, 2)).toEqual(['Change the game’s Swordsman (Unit)', 'Create a new unit based on the Swordsman']);
    expect(tasks(c)).toEqual([]);
    await typeInto(search(c), 'golden age');
    expect(results(c).find(r => r!.startsWith('Set the rule'))).toBe('Set the rule: Golden age length');
    await typeInto(search(c), 'Pyramids');
    expect(results(c)).toContain('Create a world wonder');
    expect(results(c)).toContain('Change the game’s Pyramids (Building or wonder)');
    expect(results(c)).toContain('Create a new building based on the Pyramids');
    await typeInto(search(c), 'no such item');
    expect(c.querySelector('#main .rj-empty')?.textContent).toContain('Nothing matches');
    await click(buttonByText(c, 'Clear the search')!);
    expect(document.activeElement).toBe(search(c));
    expect(tasks(c)).toEqual(mostUsed);
    expect(c.querySelector('.rj-save')!.textContent).toBe('Saved');
    // A result acts: the Swordsman's change is added and opened; asked again, the same change opens.
    await typeInto(search(c), 'swordsman');
    await click(buttonByText(c, 'Change the game’s Swordsman (Unit)')!);
    expect(heading()!.textContent).toBe('Swordsman · Unit');
    await click(buttonByText(c.querySelector('#side')!, 'Add to your mod')!);
    await typeInto(search(c), 'swordsman');
    expect(document.getElementById(buttonByText(c, 'Change the game’s Swordsman (Unit)')!.getAttribute('aria-describedby')!)!.textContent)
      .toContain('Opens “Swordsman changes”, already in your mod.');
    await click(buttonByText(c, 'Change the game’s Swordsman (Unit)')!);
    expect(c.querySelectorAll('#component-rows .fc-nav')).toHaveLength(1);
    await click(buttonByText(c.querySelector('#side')!, 'Add to your mod')!);
    await typeInto(search(c), 'golden age');
    await click(buttonByText(c, 'Set the rule: Golden age length')!);
    expect(heading()!.textContent).toBe('Game rules');
    expect(c.querySelector('[data-rule="GOLDEN_AGE_LENGTH"]')).not.toBeNull();
  });

  it('answers a goal it cannot do, with a button to the closest thing', async () => {
    const c = await createNew();
    await typeInto(search(c), 'new terrain');
    expect(c.querySelector('#main [data-answer="new-terrain"]')?.textContent).toContain('5CAM cannot add a terrain');
    expect(c.querySelector('#main .rj-empty')).toBeNull();
    expect(c.querySelector('.fc-add-search [role="status"]')?.textContent).toContain('5CAM cannot add a terrain');
    await typeInto(search(c), 'stacking');
    await click(buttonByText(c, 'Open this rule')!);
    expect(c.querySelector('[data-rule="PLOT_UNIT_LIMIT"]')).not.toBeNull();
    await click(buttonByText(c.querySelector('#side')!, 'Add to your mod')!);
    await typeInto(search(c), 'steam workshop');
    await click(buttonByText(c, 'Write the mod’s summary and description')!);
    expect(heading()!.textContent).toBe('Mod properties');
  });

  it('creates a new item based on the game’s, a wonder from a wonder', async () => {
    let saved: ModProject | undefined;
    const c = await mountApp(null, {
      createProject: (name, authors) => Promise.resolve({ projectDir: '/p', project: newProject(name, authors) }),
      saveProject: (_dir, project) => { saved = project; return Promise.resolve(); },
    });
    await click(buttonByText(c, 'Create project')!);
    await settle();
    await wait(30);
    await typeInto(search(c), 'Pyramids');
    await click(buttonByText(c, 'Create a new building based on the Pyramids')!);
    expect(heading()!.textContent).toMatch(/ · World wonder$/);
    await click(buttonByText(c.querySelector('#side')!, 'Add to your mod')!);
    await typeInto(search(c), 'swordsman');
    await click(buttonByText(c, 'Create a new unit based on the Swordsman')!);
    await key(window, { key: 's', ctrlKey: true });
    await settle();
    expect(saved!.components).toMatchObject([
      { area: 'building', row: { new: 'BUILDING_PYRAMID' }, ext: { availability: { mode: 'wonder' } } },
      { area: 'unit', row: { new: 'UNIT_SWORDSMAN' } },
    ]);
  });

  it('lists everything you can create by purpose, with jump links and the advanced kinds folded', async () => {
    const c = await createNew();
    const create = fold(c, /^Everything you can create/);
    await click(create.querySelector('summary')!);
    const contents = c.querySelector('#main nav[aria-label="Jump to a group"]')!;
    expect(Array.from(contents.querySelectorAll('a'), a => a.textContent)).toEqual([
      'Cities and buildings', 'Civilizations and units', 'Land and exploration', 'Research and culture', 'Religion', 'Game setup and victory', 'World Congress',
    ]);
    await click(Array.from(contents.querySelectorAll('a')).find(a => a.textContent === 'World Congress')!);
    expect(document.activeElement?.textContent).toBe('World Congress');
    // A goal for computer players (a flavor of one's own), under Advanced; rows of another mod's list.
    expect(create.querySelectorAll('button[data-create]')).toHaveLength(31);
    const advanced = Array.from(create.querySelectorAll('details')).find(d => d.querySelector('summary')!.textContent === 'Advanced (3)')!;
    expect(advanced.querySelector('button[data-create="otherModList"]')).not.toBeNull();
    expect(advanced.querySelector('button[data-create="aiLeaning"]')).not.toBeNull();
    expect(advanced.querySelector('button[data-create="flavor"]')).not.toBeNull();
    const hint = (goal: string) => document.getElementById(create.querySelector(`button[data-create="${goal}"]`)!.getAttribute('aria-describedby')!)!.textContent;
    expect(hint('building')).toMatch(/for everyone/i);
    expect(hint('building.wonder')).toMatch(/only one city in the world/i);
  });

  it('lists everything you can change by purpose; a kind opens the item step with it chosen, and Back returns to it', async () => {
    const c = await createNew();
    const change = fold(c, /^Everything you can change/);
    await click(change.querySelector('summary')!);
    // A Great Work slot, a kind of city-state and an influence level.
    expect(change.querySelectorAll('button[data-change]')).toHaveLength(58);
    const advanced = Array.from(change.querySelectorAll('details')).find(d => /^Advanced \(\d+\)$/.test(d.querySelector('summary')!.textContent!))!;
    expect(advanced.querySelector('button[data-change="tacticalMove"]')).not.toBeNull();
    expect(advanced.querySelector('button[data-change="unit"]')).toBeNull();
    await click(change.querySelector('button[data-change="unit"]')!);
    expect(heading()!.textContent).toBe('Change a game item');
    expect(c.querySelector('#main [data-field="area"] [aria-current=true] span')!.textContent).toBe('Unit');
    expect(buttonByText(c, 'Back to Add to your mod')).toBeDefined();
    // One back control (the stacked layout's "Back to the list" is the side list's, hidden at this width).
    expect(Array.from(c.querySelectorAll('#main button:not(.rj-split-back)')).filter(b => /^Back to|^Return to/.test(b.textContent!))).toHaveLength(1);
    await click(buttonByText(c, 'Back to Add to your mod')!);
    await wait(30);
    expect(document.activeElement).toBe(c.querySelector('button[data-change="unit"]'));
    expect(document.activeElement?.closest('details:not([open])')).toBeNull();
    expect(c.querySelector('.rj-save')!.textContent).toBe('Saved');
  });

  it('returns focus to the task you left after a wrong turn', async () => {
    const c = await createNew();
    const main = c.querySelector('#main')!;
    await click(buttonByText(main, 'Change a game item')!);
    await click(buttonByText(main, 'Back to Add to your mod')!);
    await wait(30);
    expect(document.activeElement).toBe(buttonByText(main, 'Change a game item'));
    for (const task of ['Change a game rule', 'Add files']) {
      await click(buttonByText(main, task)!);
      // Reached from the chooser, not from an item: no back link to anywhere.
      expect(Array.from(main.querySelectorAll('button:not(.rj-split-back)')).find(b => /^Back to |^Return to /.test(b.textContent!))).toBeUndefined();
      await click(buttonByText(c.querySelector('#side')!, 'Add to your mod')!);
      await wait(30);
      expect(document.activeElement, task).toBe(buttonByText(main, task));
    }
    expect(c.querySelector('.rj-save')!.textContent).toBe('Saved');
  });

  it('adds an example’s parts to the project from the chooser', async () => {
    const c = await createNew();
    let fail = true;
    window.fiveCam.saveMedia = (_dir, name, _bytes, kind) => fail
      ? Promise.reject(new Error('The disk is full.'))
      : Promise.resolve({ id: name, fileName: `${name}.${kind}`, originalName: name, width: 512, height: 512 });
    await click(fold(c, /^Start from an example/).querySelector('summary')!);
    await click(c.querySelector('[data-example="candy-canes"] button:not(.rj-help)')!);
    for (let i = 0; i < 40 && !c.querySelector('.rj-notice[role=alert]'); i++) await wait(50);
    // A picture that cannot be saved adds nothing, says why, and can be tried again.
    expect(c.querySelector('.rj-notice[role=alert]')!.textContent).toContain('The disk is full.');
    expect(c.querySelectorAll('#component-rows .fc-nav')).toHaveLength(0);
    fail = false;
    await click(c.querySelector('[data-example="candy-canes"] button:not(.rj-help)')!);
    await untilRows(c, 1);
    expect(c.querySelector('#component-rows')!.textContent).toContain('Candy CanesResource');
  });

  it('names the ordinary and worldwide limits before opening the shared editor', async () => {
    const c = await createNew();
    await click(c.querySelector('#main details[id="page:add:create"] summary')!);
    await click(buttonByText(c, 'Create a world wonder')!);
    expect(await waitForField('name')).toBe(true);
    expect(c.querySelector('#main [data-field="ext.availability"]')).not.toBeNull();
  });

  it('opens the civilization preset with optional uniques', async () => {
    const c = await createNew();
    await click(buttonByText(c, 'Create a civilization')!);
    expect(await waitForField('name')).toBe(true);
    expect(c.querySelectorAll('#component-rows .fc-nav')).toHaveLength(1);
    expect(heading()!.textContent).toMatch(/ · Civilization$/);
    expect(c.querySelector('#main')!.textContent).toContain('Uniques');
  });

  it('browses items, rules and files without creating an edit', async () => {
    const c = await createNew();
    for (const [task, title] of [['Change a game item', 'Change a game item'], ['Change a game rule', 'Game rules'], ['Add files', 'Maps and media']] as const) {
      await click(buttonByText(c, task)!);
      expect(heading()!.textContent).toBe(title);
      expect(c.querySelector('#component-rows')).toBeNull();
      expect(c.querySelector('.rj-save')!.textContent).not.toContain('Unsaved changes');
      await click(buttonByText(c, 'Add to your mod')!);
    }
  });

  it('shows saved files in the sidebar even with no components', async () => {
    const project = newProject('Files', 'T');
    project.pack = { files: [{ name: 'skin.dds', sourceAssetId: 'skin', purpose: 'support', target: '' }] };
    const c = await mountApp(project);
    await click(buttonByText(c.querySelector('#side')!, /^Maps and media/)!);
    expect(heading()!.textContent).toBe('Maps and media');
    expect(c.querySelector('#main')!.textContent).toContain('skin.dds');
    const preview = c.querySelector('#preview')!;
    expect(preview.textContent).toContain('skin.dds');
    expect(preview.textContent).not.toContain('will appear here');
    await click(buttonByText(preview, 'Health')!);
    expect(preview.textContent).not.toMatch(/Nothing added/);
    expect(preview.querySelector('.rj-add')).toBeNull();
  });

  it('opens saved projects on Mod properties', async () => {
    await mountApp(newProject('Opened', 'T'));
    expect(heading()!.textContent).toBe('Mod properties');
  });
});

describe('examples on the Welcome page', () => {
  it('keeps a filter usable after removing the only matching recent project', async () => {
    const recent = Array.from({ length: 8 }, (_, i) => ({ dir: '/p/' + i, name: 'Mod ' + i, available: true }));
    const c = await mountApp(null, { recentProjects: async () => recent });
    await settle();
    // Three at first, so the examples stay in sight; the next one takes the focus when the rest show.
    expect(c.querySelectorAll('.fc-recent li')).toHaveLength(3);
    await click(buttonByText(c, 'Show all 8')!);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Open Mod 3');
    const search = c.querySelector<HTMLInputElement>('.fc-recent input[type=search]')!;
    await typeInto(search, 'mod-7');
    expect(c.querySelectorAll('.fc-recent li')).toHaveLength(1);
    await click(buttonByText(c, 'Remove from list')!);
    expect(document.activeElement).toBe(search);
    await click(buttonByText(c, 'Clear the search')!);
    expect(c.querySelectorAll('.fc-recent li')).toHaveLength(7);
    expect(document.activeElement).toBe(search);
  });

  it('lists every example with its picture, in words with no table names', async () => {
    const c = await mountApp(null);
    const card = c.querySelector('[aria-labelledby="example-project"]')!;
    for (const ex of EXAMPLE_PROJECTS) {
      const shown = card.querySelector(`[data-example="${ex.slug}"]`)!;
      expect(shown.querySelector('h3')!.textContent).toBe(ex.title);
      expect(shown.querySelector('button:not(.rj-help)')!.getAttribute('aria-label')).toBe(`Make a project from it: ${ex.title}`);
      expect(shown.querySelector('img')!.src).toContain(`${ex.slug}.png`);
      expect(ex.summary, ex.slug).not.toMatch(/\b[A-Z][a-z]+_[A-Z][A-Za-z]+\b|\bclon|Base-game|Lua/);
    }
  });

  it('makes a new project holding the example, saved as an edit', async () => {
    let asked: unknown[] = [];
    const saved: string[] = [];
    const c = await mountApp(null, {
      saveMedia: (_dir, name, bytes, kind) => {
        expect(bytes.length).toBeGreaterThan(1000);
        saved.push(`${name} ${kind}`);
        return Promise.resolve({ id: 'a' + saved.length, fileName: `a${saved.length}.${kind}`, originalName: name, width: 512, height: 512 });
      },
      createProject: (name, authors, folder) => {
        asked = [name, folder];
        return Promise.resolve({ projectDir: '/p', project: newProject(name, authors) });
      },
    });
    await click(c.querySelector('[data-example="candy-canes"] button:not(.rj-help)')!);
    // Its name and folder first: nothing is made before they were seen.
    const dialog = c.querySelector('dialog')!;
    expect(dialog.querySelector('input')!.value).toBe('Candy Canes');
    expect(dialog.querySelector('code')!.textContent).toBe('/projects/Candy Canes');
    expect(asked).toEqual([]);
    await typeInto(dialog.querySelector('input')!, 'More sweets');
    await click(buttonByText(dialog, 'Create project')!);
    await untilRows(c, 1);
    expect(asked).toEqual(['More sweets', '/projects/More sweets']);
    expect(saved).toEqual(['cane-icon.png png', 'cane-glyph.png pack']);
    expect(c.querySelectorAll('#component-rows .fc-nav').length).toBe(1);
    expect(c.querySelector('.rj-save')!.textContent).toContain('Unsaved changes');
  });

  it('gives example parts fresh ids, and keeps a unique item linked to its civilization', () => {
    const a = fixtureParts('frontier-folk');
    const b = fixtureParts('frontier-folk');
    expect(a.components.map((x) => x.id)).not.toEqual(b.components.map((x) => x.id));
    const civ = a.components.find((x) => isNew(x, 'civilization'))!;
    const unit = a.components.find((x) => isNew(x, 'unit'))!;
    expect(isNew(unit, 'unit') && unit.ext.availability.mode === 'unique' && unit.ext.availability.civilizationComponentId).toBe(civ.id);
    expect(isNew(civ, 'civilization') && civ.ext.borrowArtFromCiv).toBe('CIVILIZATION_AMERICA');
  });
});

describe('export', () => {
  it('the main button exports into the game; the other ways are folded', async () => {
    const c = await mountApp(newProject('M', 'T'));
    const box = c.querySelector('.fc-export')!;
    expect(buttonByText(box, 'Export to Civilization V')).toBeDefined();
    // One button and one line; its options folded, closed by default.
    expect(box.querySelector(':scope > .fc-note')!.textContent).toMatch(/^Writes the mod into your MODS folder/);
    const fold = Array.from(box.querySelectorAll('details')).find((d) => d.querySelector('summary')?.textContent === 'Export options')!;
    expect(fold.querySelector('select')).not.toBeNull();
    expect(fold.hasAttribute('open')).toBe(false);
    // The settings that are not about export are in their own fold at the foot of the side list.
    expect(box.textContent).not.toMatch(/Show game names|Ctrl\+S/);
    const settings = c.querySelector('#settings-body')!;
    expect(settings.textContent).toMatch(/Show game names/);
    expect(settings.textContent).toMatch(/Ctrl\+S/);
    expect(c.querySelector('#settings-head')!.getAttribute('aria-expanded')).toBe('false');
  });

  it('the options stay open while a choice in them changes', async () => {
    const c = await mountApp(newProject('M', 'T'));
    const fold = Array.from(c.querySelectorAll<HTMLDetailsElement>('.fc-export details')).find((d) => d.querySelector('summary')?.textContent === 'Export options')!;
    const how = fold.querySelector('select')!;
    const usual = how.value;
    await act(async () => {
      fold.open = true;
      fold.dispatchEvent(new Event('toggle'));
    });
    for (const value of [Array.from(how.options, (o) => o.value).find((v) => v !== usual)!, usual]) {
      await chooseOption(how, value);
      expect(fold.open, value).toBe(true);
    }
  });

  it('says to set the game up from the Mods screen', () => {
    const into = EXPORT_PROFILES.find((p) => p.target === 'modsFolder')!;
    const text = firstStepAfterExport({ profile: into.label, modName: 'Wave Riders', modDir: '/MODS/Wave Riders (v 1)' });
    expect(text).toBe('Next, in Civilization V choose Mods, tick Wave Riders to enable it, choose Next, then set up the game from the Mods screen.');
    expect(text).not.toMatch(/does not load|main menu/);
    const build = EXPORT_PROFILES.find((p) => p.id === 'build')!;
    expect(build.label).toBe("Save to the project’s build folder");
    expect(firstStepAfterExport({ profile: build.label, modName: 'X', modDir: '/p/build/X (v 1)' })).toMatch(/^To play it, copy the mod’s folder into your Civilization V MODS folder/);
    expect(EXPORT_PROFILES.find((p) => p.id === 'workshop-prep')).toBeUndefined();
  });
});

describe('preview', () => {
  const open = async (label: string) => {
    const p = newProject('M', 'T');
    const b = newBuilding('Bazaar');
    b.lists = { ...b.lists, Building_YieldChanges: yieldEdit({ YIELD_GOLD: 2 }) };
    p.components.push(b);
    const c = await mountApp(p);
    await click(buttonByText(c.querySelector('#preview')!, label)!);
    return c;
  };

  it('"What this mod does" gives the words first and folds the technical details', async () => {
    const c = await open('What this mod does');
    const group = c.querySelector('.fc-explain-group')!;
    expect([...group.children].map((e) => e.tagName)).toEqual(['H3', 'DIV']);
    const children = Array.from(group.children[1]!.children).map((e) => e.tagName);
    expect(children).toContain('UL');
    expect(children.indexOf('UL')).toBeLessThan(children.indexOf('DETAILS'));
    expect(group.querySelector('details > summary')!.textContent).toBe('Technical details');
  });

  it('Health counts "New things added" and folds the methods', async () => {
    const c = await open('Health');
    expect(c.querySelector('#preview')!.textContent).toContain('New things added');
    expect(c.querySelector('#preview')!.textContent).not.toContain('Database types');
  });

  it('Troubleshooting lists the notes on each effect the mod uses, under "does nothing"', async () => {
    const c = await open('Troubleshooting');
    const topic = Array.from(c.querySelectorAll('#preview details')).find((d) => d.querySelector('summary')?.textContent?.includes('seems to do nothing'))!;
    expect(topic.textContent).toContain('Notes on each effect');
    expect(topic.textContent).toContain('Yields added to the city:');
    for (const s of ['The mod is ticked but nothing changed in the game', 'the tooltip still shows the old numbers', 'crashes or hangs while loading'])
      expect(c.querySelector('#preview')!.textContent).toContain(s);
  });
});
