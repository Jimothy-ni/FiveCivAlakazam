// @vitest-environment jsdom
/**
 * The project editor (a project like the Manhattan
 * Project, not the mod) opens, says what a project does by itself, and shows
 * its three tabs with their boxes and lists. The SQL is in tests/game-projects.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { newGameProject, newTweak, newUnit } from '../src/core/factory';
import { componentTypeName } from '../src/core/ids';
import { field, mountOn, pickOption, savedComponent, tab, tabNames } from './support/clonedEditor';
import { act } from 'react';
import { chooseOption, openIntro } from './support/renderer';
import type { ProjectComponent, TweakComponent } from '../src/core/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('the project editor', () => {
  it('opens with an honest intro and three tabs', async () => {
    const { c } = await mountOn([newGameProject('Space Elevator')], 'Space Elevator');
    expect(tabNames(c)).toEqual(['Basics', 'Who can build it', 'What it gives']);
    await openIntro(c);
    expect(c.querySelector('.editor')!.textContent).toMatch(/By itself a finished project only counts as built/);
    // Basics: its cost, kept from the Apollo Program, and its technology.
    expect(c.querySelector<HTMLInputElement>('.editor [data-field="Cost"] input')!.placeholder).toBe('Keep (750)');
    expect(field(c, 'TechPrereq')).toBeTruthy();
  });

  it('Who can build it holds the limits and the lists; What it gives names what needs it', async () => {
    const project = newGameProject('Marine Program');
    const unit = newUnit('Star Marine');
    unit.columns = { ...unit.columns, ProjectPrereq: componentTypeName('project', project, '') };
    const { c } = await mountOn([project, unit], 'Marine Program');
    await tab(c, 'Who can build it');
    for (const key of ['MaxGlobalInstances', 'MaxTeamInstances', 'AnyonePrereqProject', 'VictoryPrereq', 'Project_Prereqs', 'Project_ResourceQuantityRequirements']) {
      expect(field(c, key), key).toBeTruthy();
    }
    await tab(c, 'What it gives');
    for (const key of ['TechShare', 'AllowsNukes', 'Spaceship']) expect(field(c, key), key).toBeTruthy();
    expect(c.querySelector('.editor')!.textContent).toMatch(/Needed by these items of this mod:.*Star Marine/);
  });

  it('a change to the Manhattan Project shows the same tabs and lists', async () => {
    const t = newTweak('Manhattan changes');
    t.area = 'project';
    t.row = { existing: 'PROJECT_MANHATTAN_PROJECT' };
    const { c } = await mountOn([t], 'Manhattan changes');
    expect(tabNames(c)).toEqual(['Basics', 'Who can build it', 'What it gives']);
    expect(field(c, 'Cost')).toBeTruthy();
    await tab(c, 'Who can build it');
    for (const key of ['MaxTeamInstances', 'Project_Prereqs', 'Project_ResourceQuantityRequirements']) expect(field(c, key), key).toBeTruthy();
  });

  it('"None" in the victory picker shows the project in every game, and stays chosen after saving', async () => {
    const { c, saveProject } = await mountOn([newGameProject('Internet')], 'Internet');
    await tab(c, 'Who can build it');
    expect(c.querySelector('.editor')!.textContent).toMatch(/It shows only in games where the science victory is on/);
    const select = field(c, 'VictoryPrereq')!.querySelector('select')!;
    expect(Array.from(select.options).map((o) => o.textContent)).toContain('None: shown in every game');
    await chooseOption(select, '(none)');
    const saved = await savedComponent<ProjectComponent>(saveProject, 'Internet');
    expect(saved.columns).toEqual({ VictoryPrereq: null });
    expect(field(c, 'VictoryPrereq')!.querySelector('select')!.value).toBe('(none)');
    expect(c.querySelector('.editor')!.textContent).not.toMatch(/It shows only in games where/);
  });

  it('a change to the Maya ability can set "Starts working at" to None', async () => {
    const t = newTweak('Maya from the start');
    t.area = 'trait';
    t.row = { existing: 'TRAIT_LONG_COUNT' };
    const { c, saveProject } = await mountOn([t], 'Maya from the start');
    await tab(c, 'Unique ability');
    // The technologies are in the "Rarely used" fold.
    const fold = Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details')).find((x) => x.querySelector('summary')?.textContent?.startsWith('Rarely used'))!;
    await act(async () => {
      fold.open = true;
      fold.dispatchEvent(new Event('toggle'));
    });
    const box = field(c, 'PrereqTech')!;
    const input = box.querySelector('input') as HTMLInputElement | null;
    if (input) await pickOption(input, 'None: works from the start');
    else await chooseOption(box.querySelector('select')!, '(none)');
    const saved = await savedComponent<TweakComponent>(saveProject, 'Maya from the start');
    expect(saved.columns).toEqual({ PrereqTech: null });
  });

  it('a setting set to nothing with no box of its own shows empty, saying so, not "null"', async () => {
    const c0 = { ...newGameProject('Odd'), columns: { NukeInterception: null } };
    const { c } = await mountOn([c0], 'Odd');
    await tab(c, 'More settings');
    const input = c.querySelector<HTMLInputElement>('.editor [data-field="NukeInterception"] input')!;
    expect(input.value).toBe('');
    expect(input.placeholder).toBe('None (set to nothing)');
  });

  it('What it gives names the units of this mod that make it', async () => {
    const pod = { ...newGameProject('Pod'), row: { new: 'PROJECT_SS_COCKPIT' } };
    const maker = newUnit('Pod Maker');
    maker.row = { ...maker.row, new: 'UNIT_SS_COCKPIT' };
    maker.columns = { ...maker.columns, SpaceshipProject: componentTypeName('project', pod, '') };
    const { c } = await mountOn([pod, maker], 'Pod');
    await tab(c, 'What it gives');
    expect(c.querySelector('.editor')!.textContent).toMatch(/Made, on reaching your capital, by: Unit: Pod Maker/);
  });
});

