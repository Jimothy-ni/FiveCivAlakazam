// @vitest-environment jsdom
/**
 * The note under a yield set to 0 says what the generator behind that box
 * really does: for some fields a 0 removes the row the item starts with (a
 * copied building's Gold), for others it is left out of the mod and changes
 * nothing. Each (editor, field) pair is typed into and its sentence checked;
 * tests/zero-removes.test.ts checks the generators.
 */
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { newBuilding, newImprovement, newProject, newResource, newTweak, newUnit } from '../src/core/factory';
import type { ModComponent } from '../src/core/types';
import { buttonByText, click, mountApp, typeInto } from './support/renderer';
import { isTweak } from '../src/core/types';

const editorTabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));

/** Open each tab (and every fold in it) until the control keyed `key` is found. */
async function findField(c: HTMLElement, key: string): Promise<HTMLElement> {
  for (let i = 0; i < editorTabs(c).length; i++) {
    await click(editorTabs(c)[i]!);
    for (let pass = 0; pass < 3; pass++) {
      for (const d of Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor-tabpanel details:not([open])'))) {
        await act(async () => {
          d.open = true;
          d.dispatchEvent(new Event('toggle'));
        });
      }
    }
    const found = c.querySelector<HTMLElement>(`.editor-tabpanel [data-field="${key}"]`);
    if (found) return found;
  }
  throw new Error(`no control keyed ${key}`);
}

type Zero = 'removes' | 'nothing';
interface Case {
  what: string;
  make: () => ModComponent;
  field: string;
  zero: Zero;
  /** A list drawn as a yield grid whose item keeps no Food: its note says there is nothing to remove, as validation does. */
  keepsNone?: boolean;
}

const tweakOf = (target: 'unit' | 'building', type: string) => {
  const t = newTweak('Tweak');
  t.area = target;
  t.row = { existing: type };
  return t;
};

/** Six-yield boxes: typing 0 into Food. */
const flat: Case[] = [
  { what: 'unit: yield from kills', make: () => newUnit('Raider'), field: 'Unit_YieldFromKills', zero: 'removes', keepsNone: true },
  // A new item's yields are a list since format 8, drawn as a yield grid: keyed by their table. (The Library a new
  // building copies has no Food in any of them.)
  { what: 'building: yields', make: () => newBuilding('Forge'), field: 'Building_YieldChanges', zero: 'removes', keepsNone: true },
  { what: 'building: sea tile yields', make: () => newBuilding('Forge'), field: 'Building_SeaPlotYieldChanges', zero: 'removes', keepsNone: true },
  { what: 'building: tech-enhanced yields', make: () => newBuilding('Forge'), field: 'Building_TechEnhancedYieldChanges', zero: 'removes', keepsNone: true },
  { what: 'resource: yields', make: () => newResource('Amber'), field: 'Resource_YieldChanges', zero: 'removes' },
  // An improvement keeps no list of the one it is based on: a 0 removes nothing it has (its grid says so).
  { what: 'improvement: yields', make: () => newImprovement('Terrace'), field: 'Improvement_Yields', zero: 'removes', keepsNone: true },
  // A change's yield lists, drawn as a yield grid (format 7): keyed by their table.
  { what: 'unit tweak: yield from kills', make: () => tweakOf('unit', 'UNIT_WARRIOR'), field: 'Unit_YieldFromKills', zero: 'removes' },
  { what: 'building tweak: yields', make: () => tweakOf('building', 'BUILDING_MARKET'), field: 'Building_YieldChanges', zero: 'removes' },
  { what: 'building tweak: sea tile yields', make: () => tweakOf('building', 'BUILDING_MARKET'), field: 'Building_SeaPlotYieldChanges', zero: 'removes' },
];

/** Keyed rows: a row preset to 1, then 0 typed into its amount. */
// (A unique ability's keyed yields were the last typed keyed rows; they are lists since format 8, as a change's are since
// format 7: a 0 typed in a row is a row of 0.)

async function open(comp: ModComponent, field: string) {
  const project = newProject('Zero', 'T');
  project.components.push(comp);
  const c = await mountApp(project);
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(comp.name))!);
  return findField(c, field);
}

const expectNote = (box: HTMLElement, zero: Zero, sentence: RegExp) => {
  const text = box.textContent ?? '';
  if (zero === 'removes') {
    expect(text).toMatch(sentence);
    expect(text).not.toMatch(/left out of the mod/);
  } else {
    expect(text).toMatch(/0 is left out of the mod, so it changes nothing/);
    expect(text).not.toMatch(/0 removes/);
  }
};

describe('typing 0 in a six-yield box', () => {
  for (const k of flat) {
    it(`${k.what}: 0 ${k.zero === 'removes' ? 'removes the yield it starts with' : 'is left out'}`, async () => {
      const box = await open(k.make(), k.field);
      expect(box.textContent).not.toMatch(/0 removes|left out/);
      await typeInto(box.querySelector<HTMLInputElement>('input[type=number]')!, '0');
      // A component names the item it is based on. A change's game row (the Warrior, the Market)
      // has no Food: its note says, as validation does, that there is nothing to remove (list-presentations has one that does).
      // A new item's grid whose base keeps no Food (the Swordsman kills for none) says so by the base's name.
      // The first box is Food, or Gold where the game ignores food (kills).
      expectNote(box, k.zero, isTweak(k.make()) ? /(Food: it has no food|Gold: it has no gold) here, so there is nothing to remove/ : k.keepsNone ? /(Food|Gold): (it|[A-Z]\w*) has no (food|gold) here, so there is nothing to remove/ : /Food: 0 removes [A-Z][^.]*’s food\./);
    });
  }
});

