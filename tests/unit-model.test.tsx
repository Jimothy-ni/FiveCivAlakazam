// @vitest-environment jsdom
/**
 * A unit's 3D model is picked by the name of the game unit it should look like; a model's own name can still be typed,
 * one that neither the game nor the mod has is warned about, and the summary says the look in plain words.
 */
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { newProject, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { DB_UNIT_ART_TAGS } from '../src/core/schema/civ5db.generated';
import type { UnitComponent } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { field, mountOn, pickOption, savedComponent, tab } from './support/clonedEditor';
import { typeInto, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const SAMURAI = 'ART_DEF_UNIT_U_JAPANESE_SAMURAI';
const pikeman = (look?: string, icon?: string): UnitComponent => {
  const u = newUnit('Footman');
  u.row = { ...u.row, new: 'UNIT_PIKEMAN' };
  if (look) u.columns = { ...u.columns, UnitArtInfo: look };
  if (icon) u.assets = { icon };
  return u;
};
const project = (u: UnitComponent) => {
  const p = newProject('Looks', 'T');
  p.assets = [{ id: 'pic', fileName: 'pic.png', originalName: 'pic.png', width: 256, height: 256 }];
  p.components = [u];
  return p;
};
const said = (u: UnitComponent) => generateMod(project(u)).explain.find((e) => e.title === 'Unit: Footman')!.details.join(' ');
const modelIssues = (u: UnitComponent) => validateProject(project(u)).filter((i) => i.field === 'UnitArtInfo');

describe('the 3D model box', () => {
  it('names every game unit’s model by the unit, once each', () => {
    expect(DB_UNIT_ART_TAGS.find((t) => t.type === SAMURAI)?.label).toBe('Samurai');
    expect(new Set(DB_UNIT_ART_TAGS.map((t) => t.label)).size).toBe(DB_UNIT_ART_TAGS.length);
  });

  it('is a picker, and a name can be typed', async () => {
    const { c, saveProject } = await mountOn([pikeman()], 'Footman');
    await tab(c, 'Text');
    const fold = Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor-tabpanel details')).find((d) => d.querySelector('summary')?.textContent?.startsWith('3D model'))!;
    await act(async () => {
      fold.open = true;
      fold.dispatchEvent(new Event('toggle'));
    });
    const box = field(c, 'UnitArtInfo')!;
    await pickOption(box.querySelector<HTMLInputElement>('.fc-combobox input')!, 'Samurai');
    expect((await savedComponent(saveProject, 'Footman')).columns.UnitArtInfo).toBe(SAMURAI);
    const typed = box.querySelector<HTMLInputElement>('input[aria-label="Or type a model’s name"]')!;
    expect(typed.value).toBe('');
    // On the way to a longer name, a game name does not empty the box.
    await typeInto(typed, SAMURAI);
    expect(typed.value).toBe(SAMURAI);
    await typeInto(typed, `${SAMURAI}_TWO`);
    expect((await savedComponent(saveProject, 'Footman')).columns.UnitArtInfo).toBe(`${SAMURAI}_TWO`);
  });

  it('a name neither the game nor the mod has is a warning', () => {
    expect(modelIssues(pikeman('ART_DEF_UNIT_SAMURAI')).map((i) => [i.severity, /no model on the map/.test(i.message)])).toEqual([['warning', true]]);
    // The game's, one it has that no unit uses, the mod's own, and none set.
    for (const known of [SAMURAI, 'ART_DEF_UNIT_U_SAXON_HUSCARL', undefined]) expect(modelIssues(pikeman(known))).toEqual([]);
    const own = pikeman();
    const type = /Units[\s\S]*?'(UNIT_[A-Z_]*FOOTMAN)'/.exec(generateMod(project(own)).files.map((f) => f.content).join('\n'))![1]!;
    expect(modelIssues(pikeman(`ART_DEF_MYMOD_${type}`))).toEqual([]);
  });

  it('the summary says the look by the unit’s name, and not that it keeps its base’s', () => {
    expect(said(pikeman())).toMatch(/3D look and how computer players use it, as/);
    const own = said(pikeman(SAMURAI));
    expect(own).toContain('3D model: Pikeman → Samurai');
    expect(own).not.toMatch(/3D look|ART_DEF/);
  });
});

describe('an imported icon on a look that has an icon of its own', () => {
  it('is said only for such a look', () => {
    expect(said(pikeman(undefined, 'pic'))).not.toMatch(/Caravan|carries an icon/);
    expect(said(pikeman('ART_DEF_UNIT_CARAVAN', 'pic'))).toMatch(/carries an icon of its own/);
    const caravan = pikeman(undefined, 'pic');
    caravan.row = { ...caravan.row, new: 'UNIT_CARAVAN' };
    expect(said(caravan)).toMatch(/carries an icon of its own/);
  });
});
