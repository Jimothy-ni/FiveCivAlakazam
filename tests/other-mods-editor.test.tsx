// @vitest-environment jsdom
/**
 * The editor of another mod's settings (src/renderer/src/editors/OtherModTab.tsx): a "From <mod>" tab on
 * the items they belong to, named from the other mod's own names with the plain note that 5CAM does not know what they
 * do; the rule under Mod properties reading the mod; What players need naming it; Look up the game listing what it
 * adds. The words a beginner reads are checked as the beginner-words test checks them: no raw game name or game
 * table name, which holds because the names are the other mod's, made readable (data from that mod, no allow-list).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { join } from 'node:path';
import { readdirSync } from 'node:fs';
import { buttonByText, chooseOption, click, mountApp, openFoldsAround, typeInto, unmountAll } from './support/renderer';
import { editorTabs, field, savedComponent, tab } from './support/clonedEditor';
import { newBuilding, newCivilization, newGameSpeed, newOtherModList, newProject } from '../src/core/factory';
import { newLocalId } from '../src/core/ids';
import { learnModAt } from '../src/main/otherModFiles';
import type { ModProject, ModRelationship, OtherModListComponent, TweakComponent } from '../src/core/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MODINFO = join(__dirname, 'fixtures/other-mod/Fixture Speeds (v 3)/Fixture Speeds.modinfo');
const GAME_TABLES = readdirSync(join(__dirname, '../docs/reference/civ5db')).filter((f) => f.endsWith('.csv')).map((f) => f.slice(0, -4)).filter((t) => t.includes('_') || /[a-z][A-Z]/.test(t));

/** What the beginner-words test refuses in a line a beginner reads (tests/beginner-words.test.tsx BANNED, its first two). */
function rawNames(el: Element): string[] {
  const lines = Array.from(el.querySelectorAll('li, p, h2, h3, label, summary, button, [role=tab]')).map((e) => e.textContent ?? '');
  return lines.flatMap((l) => [/\b[A-Z]{3,}_[A-Z_]+\b/.exec(l)?.[0], GAME_TABLES.find((t) => new RegExp(`\\b${t}\\b`).test(l))].filter((x): x is string => !!x));
}

const change = (): TweakComponent => ({ id: newLocalId(), area: 'gameSpeed', row: { existing: 'GAMESPEED_STANDARD' }, name: 'Standard speed changes', columns: {}, texts: {}, assets: {}, ext: {} });

async function project(relation: ModRelationship['relation'] = 'dependency', ...components: ModProject['components']): Promise<ModProject> {
  const read = await learnModAt(MODINFO);
  const p = newProject('Saga', 'T');
  p.properties.modRelationships = [{ relation, target: 'mod', id: read.id!, title: read.name, minVersion: 3, learned: read.learned }];
  p.components.push(...components);
  return p;
}

async function mount(p: ModProject, open: string) {
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(p, { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(open))!);
  return { c, saveProject };
}

afterEach(unmountAll);

describe('the "From <mod>" tab', () => {
  it('shows and changes a value set under a spelling the mod no longer uses, in the one box and list it has', async () => {
    const speed = change();
    speed.columns = { fixturetradeduration: 45 };
    speed.lists = { gamespeed_fixtureevents: { added: [{ eventname: 'Saga winter' }] } };
    const { c, saveProject } = await mount(await project('dependency', speed), 'Standard speed changes');
    // Not taken for settings the item cannot have.
    for (const t of editorTabs(c)) {
      await click(t);
      expect(c.querySelector('.editor [role=tabpanel]')!.textContent).not.toMatch(/gamespeed_fixtureevents|fixturetradeduration/);
    }
    await tab(c, 'From Fixture Speeds');
    const input = field(c, 'FixtureTradeDuration')!.querySelector('input')!;
    expect(input.value).toBe('45');
    const line = () => field(c, 'GameSpeed_FixtureEvents')!.querySelector<HTMLInputElement>('input[aria-label$="Event name"]')!;
    expect(line().value).toBe('Saga winter');
    await typeInto(input, '50');
    await typeInto(line(), 'Saga summer');
    const saved = await savedComponent<TweakComponent>(saveProject, 'Standard speed changes');
    expect(saved.columns).toEqual({ FixtureTradeDuration: 50 });
    expect(saved.lists).toEqual({ GameSpeed_FixtureEvents: { added: [{ EventName: 'Saga summer' }] } });
  });

  it('offers the other mod’s columns and its list on a game speed, in words, and saves them', async () => {
    const { c, saveProject } = await mount(await project('dependency', change()), 'Standard speed changes');
    expect(editorTabs(c).map((t) => t.textContent)).toContain('From Fixture Speeds');
    await tab(c, 'From Fixture Speeds');
    const panel = c.querySelector('.editor [role=tabpanel]')!;
    expect(panel.textContent).toContain('5CAM does not know what they do');
    expect(panel.textContent).toContain('This mod needs Fixture Speeds: the game’s Mods screen should not let a player turn it on without it');
    const box = field(c, 'FixtureTradeDuration')!;
    expect(box.textContent).toContain('Fixture trade duration');
    // A change of Standard: a blank keeps Standard's value (the column's own start, unless the mod sets another).
    expect(box.textContent).toContain('An empty box keeps Standard’s value: 30, unless that mod sets another.');
    expect(field(c, 'FixtureSeasonal')!.querySelector('select')).toBeTruthy();
    await typeInto(box.querySelector('input')!, '45');
    const list = field(c, 'GameSpeed_FixtureEvents')!;
    expect(list.textContent).toContain('Game speed fixture events');
    await click(buttonByText(list, 'Add an entry')!);
    await typeInto(field(c, 'GameSpeed_FixtureEvents')!.querySelector<HTMLInputElement>('input[aria-label$="Event name"]')!, 'Saga winter');
    expect(rawNames(panel)).toEqual([]);
    const saved = await savedComponent<TweakComponent>(saveProject, 'Standard speed changes');
    expect(saved.columns).toEqual({ FixtureTradeDuration: 45 });
    expect(saved.lists?.GameSpeed_FixtureEvents?.added).toEqual([{ EventName: 'Saga winter' }]);
    // Drawn once, in its own tab: never again as a setting "with no box" or a stray list.
    for (const t of editorTabs(c)) {
      await click(t);
      expect(c.querySelector('.editor')!.textContent).not.toMatch(/have no box in this editor|Settings this change cannot hold/);
    }
  });

  it('says at the box what loading after the mod means for players without it', async () => {
    const { c } = await mount(await project('reference', change()), 'Standard speed changes');
    await tab(c, 'From Fixture Speeds');
    expect(c.querySelector('.editor [role=tabpanel]')!.textContent).toContain('This mod only loads after Fixture Speeds when both are on. For players without it, the settings of it you use here do nothing, and the rest of your mod should still work');
  });

  it('puts a unique ability’s column of another mod on a new civilization, under its ability', async () => {
    const { c } = await mount(await project('dependency', newCivilization('Vinland')), 'Vinland');
    await tab(c, 'From Fixture Speeds');
    const panel = c.querySelector('.editor [role=tabpanel]')!;
    expect(panel.textContent).toContain('Its unique ability');
    expect(field(c, 'Traits.FixtureBonusName')!.textContent).toContain('Fixture bonus name');
    // The civilization's own row and its leader get nothing from this mod: no heading for them.
    expect(panel.textContent).not.toContain('Its leader');
    await typeInto(field(c, 'Traits.FixtureBonusName')!.querySelector('input')!, 'Raids');
    await tab(c, 'Unique ability');
    expect(c.querySelector('.editor')!.textContent).not.toContain('Settings in the project file that have no box above');
  });

  it('shows no such tab when no mod has been read', async () => {
    const p = newProject('Plain', 'T');
    p.components.push(change());
    const { c } = await mount(p, 'Standard speed changes');
    expect(editorTabs(c).map((t) => t.textContent).some((t) => t?.startsWith('From '))).toBe(false);
  });
});

describe('Mod properties, What players need and Look up the game', () => {
  it('lists the mod it needs with the settings that need it, and Look up the game lists what it adds', async () => {
    const p = await project('dependency', { ...change(), columns: { FixtureTradeDuration: 45 } });
    const { c } = await mount(p, 'Mod properties');
    const needs = c.querySelector('[aria-label="Mods it needs"]')!;
    expect(needs.textContent).toContain('Fixture Speeds (another mod). Required: 1 setting of it is set in this mod');
    expect(buttonByText(needs, 'Standard speed changes: Fixture trade duration')).toBeTruthy();
    expect(rawNames(needs)).toEqual([]);
    await act(async () => {
      buttonByText(c.querySelector('#side')!, /^Look up the game/)!.click();
      await import('../src/renderer/src/GameTables');
    });
    await click(buttonByText(c.querySelector('.gt-browse')!, /^Added by other mods/)!);
    await click(c.querySelector('.gt-rows .rj-browse-row')!);
    const added = c.querySelector('.gt-browse .rj-browse-details')!;
    expect(added.querySelector('h2')!.textContent).toBe('Fixture Speeds');
    expect(added.textContent).toContain('Game speeds: Fixture trade duration, Fixture scale, Fixture seasonal');
    expect(added.textContent).toContain('Game speed fixture events: a list of its own, on each item of Game speeds');
    expect(added.textContent).toContain('Fixture standalone: a list of its own that belongs to no game item: add its entries as “Entries of another mod’s list”');
    expect(rawNames(added)).toEqual([]);
  });

  it('choosing the mod reads what it adds, sets its version as the lowest, and says what a newer version dropped', async () => {
    const read = await learnModAt(MODINFO);
    const p = newProject('Saga', 'T');
    const older = { ...read.learned, version: 2, columns: [...read.learned.columns, { table: 'GameSpeeds', column: 'FixtureOld', kind: 'whole' as const }] };
    p.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: read.id!, title: read.name, learned: older }];
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
    const c = await mountApp(p, { saveProject, learnMod: () => Promise.resolve(read) });
    await click(buttonByText(c.querySelector('.fc-side')!, /Mod properties/)!);
    const choose = buttonByText(c, 'Choose an installed mod…')!;
    await openFoldsAround(choose);
    await click(choose);
    const rules = c.querySelector('.relationship-list')!;
    expect(rules.textContent).toContain('Read at version 3: it adds 4 settings on 2 game lists and 3 lists of its own');
    expect(rules.textContent).toContain('under “From Fixture Speeds”');
    expect(rules.textContent).toContain('This version no longer has: Game speeds: Fixture old');
    expect(rules.textContent).toContain('1 file could not be read');
    await act0();
    const savedProject = await (async () => {
      await savedComponent(saveProject, 'x').catch(() => undefined);
      return saveProject.mock.calls.at(-1)![1];
    })();
    const rule = savedProject.properties.modRelationships![0]!;
    expect(rule.minVersion).toBe(3);
    expect(rule.learned?.version).toBe(3);
  });
});

async function act0() {
  await new Promise((r) => setTimeout(r, 0));
}

describe('Entries of another mod’s list (a kind of its own)', () => {
  it('picks a list of a mod read and edits its lines; a new item says what its blank keeps', async () => {
    const p = await project('dependency', { ...newOtherModList('Weights') });
    const { c, saveProject } = await mount(p, 'Weights');
    const pick = field(c, 'ext.table')!.querySelector('select')!;
    expect(Array.from(pick.options).map((o) => o.text)).toContain('Fixture standalone');
    await chooseOption(pick, Array.from(pick.options).find((o) => o.text === 'Fixture standalone')!.value);
    const list = field(c, 'Fixture_Standalone')!;
    await click(buttonByText(list, 'Add an entry')!);
    await typeInto(field(c, 'Fixture_Standalone')!.querySelector<HTMLInputElement>('input[aria-label$="entry 1: Type"]')!, 'FIXTURE_A');
    expect(rawNames(c.querySelector('.editor')!).filter((n) => n !== 'FIXTURE_A')).toEqual([]);
    const saved = await savedComponent<OtherModListComponent>(saveProject, 'Weights');
    expect(saved.ext).toEqual({ mod: 'f1f1f1f1-2222-4333-8444-555555555555', table: 'Fixture_Standalone' });
    expect(saved.lists?.Fixture_Standalone?.added).toEqual([{ Type: 'FIXTURE_A' }]);
  });

  it('a new game speed based on Marathon: a blank keeps Marathon’s value', async () => {
    const { c } = await mount(await project('dependency', { ...newGameSpeed('Saga'), row: { new: 'GAMESPEED_MARATHON' } }), 'Saga');
    await tab(c, 'From Fixture Speeds');
    expect(field(c, 'FixtureTradeDuration')!.textContent).toContain('An empty box keeps Marathon’s value: 30, unless that mod sets another.');
  });
});

it('a heading says the kind once while the item is still named as its kind', async () => {
  const { c } = await mount(await project('dependency', newOtherModList()), 'Entries of another mod’s list');
  expect(c.querySelector('#editor-heading')!.textContent).toBe('Entries of another mod’s list');
  // Nor does its row in the side list.
  expect(c.querySelector('#component-rows [aria-current=true]')!.textContent!.match(/Entries of another mod’s list/g)).toHaveLength(1);
});

describe('a mod that only changes what another adds', () => {
  it('says it adds nothing and names the mod it builds on', async () => {
    const p = newProject('Saga', 'T');
    p.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: 'a1b2c3d4-1234-4567-89ab-1234567890ab', title: '' }];
    const read = { file: 'x', id: '7a1d5e30-2b4c-4f68-8c91-0e6f3b2d4c57', name: '(2) Wider Seas', learned: { version: 1, columns: [], tables: [], unread: [] }, buildsOn: ['(1) Wider World'] };
    const c = await mountApp(p, { learnMod: () => Promise.resolve(read) });
    await click(buttonByText(c.querySelector('.fc-side')!, /Mod properties/)!);
    const choose = buttonByText(c, 'Choose an installed mod…')!;
    await openFoldsAround(choose);
    await click(choose);
    const rules = c.querySelector('.relationship-list')!;
    expect(rules.textContent).toContain('it adds no settings 5CAM can offer');
    expect(rules.textContent).toContain('It only changes what (1) Wider World adds: choose that mod too');
  });
});

describe('another mod’s settings on an item’s lists, and removing every row it gives the item', () => {
  it('sets another mod’s column on a row of a building’s yields, keeping the row', async () => {
    const b = { ...newBuilding('Saga Hall'), lists: { Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 2 }] } } };
    const p = await project('dependency', b);
    p.properties.modRelationships![0]!.learned!.columns.push({ table: 'Building_YieldChanges', column: 'FixtureExtra', kind: 'whole' });
    const { c, saveProject } = await mount(p, 'Saga Hall');
    await tab(c, 'From Fixture Speeds');
    const box = field(c, 'Building_YieldChanges.fromOtherMods')!;
    expect(box.textContent).toContain('settings Fixture Speeds adds');
    await typeInto(box.querySelector('input')!, '3');
    expect(rawNames(c.querySelector('.editor [role=tabpanel]')!)).toEqual([]);
    const saved = await savedComponent<ModProject['components'][number]>(saveProject, 'Saga Hall');
    expect(saved.lists?.Building_YieldChanges?.added).toEqual([{ YieldType: 'YIELD_CULTURE', Yield: 2, FixtureExtra: 3 }]);
  });

  it('offers removing every row of the list naming the item, says it is from any mod, and takes it back', async () => {
    const { c, saveProject } = await mount(await project('dependency', change()), 'Standard speed changes');
    await tab(c, 'From Fixture Speeds');
    await click(buttonByText(field(c, 'GameSpeed_FixtureEvents')!, /^Remove every entry of this list naming this item \(from any mod\)/)!);
    const said = field(c, 'GameSpeed_FixtureEvents')!.textContent!.replace(/\s+/g, ' ');
    expect(said).toContain('Every entry of this list that names this item is removed before your entries are added, whichever mod added it (Fixture Speeds or any other mod loaded before this one)');
    expect(said).toContain('Entries naming other items stay.');
    const saved = await savedComponent<TweakComponent>(saveProject, 'Standard speed changes');
    expect(saved.lists?.GameSpeed_FixtureEvents).toEqual({ removedAll: true });
    await click(buttonByText(field(c, 'GameSpeed_FixtureEvents')!, 'Keep them after all')!);
    expect((await savedComponent<TweakComponent>(saveProject, 'Standard speed changes')).lists?.GameSpeed_FixtureEvents).toBeUndefined();
  });
});

describe('Go to on a fresh “Entries of another mod’s list”', () => {
  it('lands on its list box, which leads to Mod properties when no mod has been read', async () => {
    const p = newProject('Fresh', 'T');
    p.components.push(newOtherModList('Starter rows'));
    const c = await mountApp(p);
    await click(buttonByText(c.querySelector('.fc-side')!, /Starter rows/)!);
    const li = Array.from(c.querySelectorAll('.editor .fc-problems li')).find((x) => /no mod has been read/.test(x.textContent ?? ''))!;
    await click(li.querySelector('button')!);
    await new Promise((r) => setTimeout(r, 150));
    expect(document.activeElement?.closest('[data-field]')?.getAttribute('data-field')).toBe('ext.table');
    await click(document.activeElement!);
    expect(c.querySelector('.editor h1')?.textContent).toContain('Mod properties');
  });
});
