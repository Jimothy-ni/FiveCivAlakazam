// @vitest-environment jsdom
/**
 * A picture dropped or pasted on any picture box lands or the box says why not; a list, a name or a change is shown once,
 * the main thing first; and a box stands after the one that makes it count.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newBuilding, newCivilization, newProject, newResource, newTweak, newUnit } from '../src/core/factory';
import { analyzeProject } from '../src/core/analyze';
import { hintParts } from '../src/core/hintParts';
import { COMPONENT_DEFS, kindNoun } from '../src/core/registry';
import { columnSetChoice, TWEAK_TARGETS, tweakTargetInfo } from '../src/core/schema/tweaks';
import { baseRow } from '../src/core/schema/baseRows';
import type { ArtAsset, ModComponent, ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { linksOf, reference } from '../src/renderer/src/tableBrowser';
import { upgradedNotice } from '../src/renderer/src/state';
import { buttonByText, click, mountApp, openFoldsAround, unmountAll, wait } from './support/renderer';
import { editorTabs, field } from './support/clonedEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => { await unmountAll(); vi.unstubAllGlobals(); });

const change = (area: TweakTarget, existing: string, patch: Partial<TweakComponent> = {}) => ({ ...newTweak('The change'), area, row: { existing }, ...patch }) as ModComponent;
const side = (c: HTMLElement, name: string) => click(buttonByText(c.querySelector('.fc-side')!, new RegExp(name))!);
async function open(component: ModComponent, extra = {}) {
  const project = newProject('P', 'T');
  project.components.push(component);
  let last: ModProject | undefined;
  const c = await mountApp(project, { saveProject: (async (_d: string, p: ModProject) => { last = p; }) as never, ...extra });
  await side(c, component.name);
  const saved = async () => {
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true })); await new Promise((r) => setTimeout(r, 20)); });
    return (last ?? project).components[0]!;
  };
  return { c, saved };
}
const gameRow = (table: string, type: string) => reference[table]!.find((r) => r.Type === type)!;
/** Every tab in turn. */
async function* tabs(c: HTMLElement) {
  for (let i = 0; i < editorTabs(c).length; i++) {
    await click(editorTabs(c)[i]!);
    // What a fold holds is drawn a moment after it opens, and may be folds too.
    for (let d; (d = c.querySelector<HTMLElement>('#main details:not([open]) > summary')); await wait(0)) await click(d);
    await wait(5);
    yield editorTabs(c)[i]!.textContent!;
  }
}

describe('a picture dropped or pasted', () => {
  const saveMedia = async (_d: string, name: string): Promise<ArtAsset> => ({ id: `saved ${name}`, fileName: `${name}.png`, originalName: name, width: 256, height: 256 });
  const give = async (el: Element, how: 'drop' | 'paste', files: File[]) => {
    const e = new Event(how, { bubbles: true, cancelable: true });
    Object.defineProperty(e, how === 'drop' ? 'dataTransfer' : 'clipboardData', { value: { files } });
    await act(async () => { el.dispatchEvent(e); });
    await wait(40);
  };
  const png = (name: string) => new File(['x'], name, { type: 'image/png' });

  it('lands in every picture box of every kind that has one', async () => {
    let boxes = 0;
    for (const item of [newCivilization('Norden'), newUnit('Raider'), newBuilding('Camp'), newResource('Wool'), change('policyBranch', 'POLICY_BRANCH_HONOR'), change('civilization', 'CIVILIZATION_ROME')] as ModComponent[]) {
      const { c } = await open(item, { saveMedia });
      for await (const tab of tabs(c)) {
        for (const picker of c.querySelectorAll<HTMLElement>('#main .fc-icon-picker')) {
          const where = `${item.name}, ${tab}, ${picker.closest('[data-field]')?.getAttribute('data-field')}`;
          for (const how of ['drop', 'paste'] as const) {
            await give(picker.querySelector('button')!, how, [png(`${how} ${boxes}.png`)]);
            expect(picker.textContent, `${where}: ${how}`).toContain(`${how} ${boxes}.png`);
          }
          await give(picker.querySelector('button')!, 'drop', [new File(['x'], 'notes.txt', { type: 'text/plain' })]);
          expect(picker.textContent, where).toContain('Choose a PNG, JPEG or WebP picture.');
          boxes++;
        }
      }
      await unmountAll();
    }
    expect(boxes).toBeGreaterThan(12);
  }, 300_000);

  it('that is no file, or several, is told so and changes nothing', async () => {
    const { c, saved } = await open(newBuilding('Camp'), { saveMedia });
    for await (const tab of tabs(c)) if (field(c, 'assets.icon')) { void tab; break; }
    const box = field(c, 'assets.icon')!;
    await give(box.querySelector('button')!, 'drop', []);
    expect(box.textContent).toContain('No picture file came with that.');
    await give(box.querySelector('button')!, 'drop', [png('a.png'), png('b.png')]);
    expect(box.textContent).toContain('Choose one picture at a time.');
    expect((await saved()).assets).toEqual({});
  });
});

describe('said once', () => {
  it('a list in the game’s order has each entry once, with Remove and Make it first beside each other', async () => {
    const { c, saved } = await open(change('civilization', 'CIVILIZATION_ROME', { lists: { Civilization_CityNames: { added: [{ CityName: 'New Town' }] } } }));
    for await (const tab of tabs(c)) if (field(c, 'Civilization_CityNames')) { void tab; break; }
    const list = () => field(c, 'Civilization_CityNames')!;
    const names = () => [...list().querySelectorAll('.fc-game-rows > li .rj-grow > :first-child')].map((x) => x.textContent!);
    expect(names().length).toBeGreaterThan(20);
    expect(new Set(names()).size).toBe(names().length);
    const second = list().querySelectorAll('.fc-game-rows > li')[1]!;
    expect([...second.querySelectorAll('button')].map((b) => b.textContent!.trim())).toEqual(expect.arrayContaining(['Make it first', 'Remove']));
    const name = names()[1]!;
    await click([...second.querySelectorAll('button')].find((b) => /Make it first/.test(b.textContent!))!);
    expect(names()[0]).toBe(name);
    expect((await saved()).lists!.Civilization_CityNames!.order).toHaveLength(names().length);
    // One of the mod's own can be made first as well.
    await click(buttonByText([...list().querySelectorAll<HTMLElement>('.fc-game-rows > li')].find((l) => /New Town/.test(l.textContent!))!, /Make it first/)!);
    expect(names()[0]).toBe('New Town');
  });

  it('many effects a free building keeps are counted, then listed in a fold', async () => {
    const { c } = await open({ ...newBuilding('Gallery'), row: { new: 'BUILDING_MUSEUM' }, ext: { ...newBuilding('x').ext, availability: { mode: 'freeOnly' } } } as ModComponent);
    const note = [...c.querySelectorAll('#main .rj-note')].find((n) => /in every city it is given to/.test(n.textContent!))!;
    expect(note.textContent).toMatch(/^It keeps Museum’s \d+ effects in every city it is given to\.$/);
    expect(note.textContent!.length).toBeLessThan(120);
    const fold = [...c.querySelectorAll('#main summary')].find((s) => /^The effects it keeps/.test(s.textContent!))!;
    await click(fold as HTMLElement);
    await wait(40);
    expect(fold.parentElement!.querySelectorAll('li').length).toBeGreaterThan(4);
  });

  it('what an upgrade changed is a list under what it is', () => {
    const text = upgradedNotice({ from: 8, copy: 'x', merged: ['a list'], changed: ['one', 'two'] } as never);
    expect(text.split('\n').filter((l) => l.startsWith('• '))).toEqual(['• A list.', '• One.', '• Two.']);
    expect(text.split('\n')[0]).toMatch(/^This project was made with an older version of 5CAM\. .*first saved\.$/);
  });

  it('a long warning says what is wrong and what to do first, the rest behind More', () => {
    const p = newProject('P', 'T', { typePrefix: 'T' });
    p.components.push(newResource('Wool'));
    const said = analyzeProject(p).allIssues.map((i) => i.message).find((m) => /random map scripts never place it/.test(m))!;
    const { stays, tip } = hintParts(said);
    expect(stays).toMatch(/Switch on “Scatter it over the map” \(Where it appears\)/);
    expect(stays.length).toBeLessThan(200);
    expect(tip).toMatch(/ready-made maps/);
  });

  it('a mod’s kinds under Advanced do not say so again, and a noun keeps the Civilopedia’s capital', () => {
    expect(TWEAK_TARGETS.filter((t) => /advanced$/i.test(t.areaLabel)).map((t) => t.target)).toEqual([]);
    expect(kindNoun('concept')).toBe('Civilopedia page');
    expect(kindNoun('unit')).toBe('unit');
    expect(Object.values(COMPONENT_DEFS).filter((d) => /…$/.test(d.description)).map((d) => d.kind)).toEqual([]);
  });

  it('Look up numbers the steps of a calendar and says a leader’s empty situations in one line', () => {
    const steps = linksOf('GameSpeeds', gameRow('GameSpeeds', 'GAMESPEED_STANDARD'), false).find((g) => /^Game length/.test(g.label))!.to.map((t) => t.words);
    expect(steps.map((s) => /^Step (\d+):/.exec(s)?.[1])).toEqual(steps.map((_, i) => String(i + 1)));
    const lines = linksOf('Leaders', gameRow('Leaders', 'LEADER_ASHURBANIPAL'), false).flatMap((g) => g.to.map((t) => t.words)).filter((w) => /no words in the game/i.test(w));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^No words in the game for \d+ more: /);
  });
});

describe('in the order they count', () => {
  const orderOf = (c: HTMLElement, ...keys: string[]) => {
    const all = [...c.querySelectorAll('#main [data-field]')].map((x) => x.getAttribute('data-field'));
    return keys.map((k) => all.indexOf(k));
  };
  it('a key before what is held with it and its priority; the switch before the civilization it asks for', async () => {
    for (const [item, ...keys] of [
      [change('promotion', 'PROMOTION_SHOCK_1'), 'HotKey', 'ShiftDown', 'HotKeyPriority'],
      [change('control', 'CONTROL_ENDTURN'), 'HotKey', 'ShiftDown', 'HotKeyPriority'],
      [change('improvement', 'IMPROVEMENT_MINE'), 'SpecificCivRequired', 'CivilizationType'],
    ] as [ModComponent, ...string[]][]) {
      const { c } = await open(item);
      let found = false;
      for await (const tab of tabs(c)) {
        const at = orderOf(c, ...keys);
        if (at.includes(-1)) continue;
        found = true;
        expect(at, `${tab}: ${keys.join()}`).toEqual([...at].sort((a, b) => a - b));
      }
      expect(found, keys.join()).toBe(true);
      await unmountAll();
    }
  });

  it('a picture several items share is named after the item itself', () => {
    const info = tweakTargetInfo('leagueProject');
    const set = info.columnSets!.find((s) => s.field === 'gamePicture')!;
    for (const o of set.options) {
      const row = baseRow(info.table, o.value) as Record<string, unknown>;
      expect(columnSetChoice(set, (col) => row[col], o.value)!.value).toBe(o.value);
    }
  });
  it('a box alone in the first row of a fold of the same name shows that name once; the others keep theirs', async () => {
    const shown = async (item: ModComponent, key: string) => {
      const { c } = await open(item);
      for await (const tab of tabs(c)) if (field(c, key)) { void tab; break; }
      const label = field(c, key)!.querySelector('label')!;
      const said = { name: label.textContent!.trim(), hidden: label.classList.contains('rj-visually-hidden'), fold: field(c, key)!.closest('details')!.querySelector('summary')!.firstChild!.textContent };
      await unmountAll();
      return said;
    };
    expect(await shown(change('civilization', 'CIVILIZATION_ROME'), 'DefaultPlayerColor')).toMatchObject({ hidden: true, fold: 'Colours' });
    expect(await shown(change('promotion', 'PROMOTION_SHOCK_1'), 'HotKeyAlt')).toMatchObject({ hidden: true, fold: 'Second key' });
    // Beside other boxes it keeps its name: the only one without would look like a mistake.
    expect(await shown(change('policy', 'POLICY_ARISTOCRACY'), 'ExtraHappiness')).toMatchObject({ hidden: false, fold: 'Happiness' });
    const farm = change('improvement', 'IMPROVEMENT_FARM');
    expect(await shown(farm, 'SpecificCivRequired')).toMatchObject({ name: 'Only one civilization can build it', hidden: true, fold: 'Only one civilization can build it' });
    expect(await shown(farm, 'CivilizationType')).toMatchObject({ hidden: false, fold: 'Only one civilization can build it' });
  });
  it('a fold of one Yes or No box has no heading of its own over it', async () => {
    const { c } = await open(change('policyBranch', 'POLICY_BRANCH_LIBERTY'));
    for await (const tab of tabs(c)) {
      void tab;
      const box = field(c, 'AIMutuallyExclusive');
      if (!box) continue;
      await openFoldsAround(box);
      expect(box.closest('details')!.querySelectorAll('h3')).toHaveLength(0);
      return;
    }
    expect.unreachable();
  });
});
