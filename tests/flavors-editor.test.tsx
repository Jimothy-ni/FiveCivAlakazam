// @vitest-environment jsdom
/**
 * The AI-priorities box (FlavorsEditor) goes past 20: the game's own
 * units use up to 150 and buildings up to 250, so a value like 150 is kept, and
 * a line says what is typical for the table. The values of the row a unit is
 * based on show as "Keep (N)" placeholders.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { FlavorsEditor, flavourRangeNote } from '../src/renderer/src/editors/shared';
import { newCivilization, newProject } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import type { CivilizationComponent, ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { mountOn, savedComponent, tab } from './support/clonedEditor';
import { buttonByText, click, render, typeInto } from './support/renderer';

describe('FlavorsEditor', () => {
  it('accepts 150, a value the game’s own units use', async () => {
    const got: Partial<Record<string, number>>[] = [];
    const c = await render(React.createElement(FlavorsEditor, { value: { FLAVOR_OFFENSE: 5 }, onChange: (v) => got.push(v) }));
    const box = c.querySelector<HTMLInputElement>('input[type=number]')!;
    expect(box.max).toBe('');
    await typeInto(box, '150');
    expect(got.at(-1)).toEqual({ FLAVOR_OFFENSE: 150 });
    expect(box.getAttribute('aria-invalid')).toBeNull();
  });

  it('says what is typical for the table, from the measured range', async () => {
    expect(flavourRangeNote('Unit_Flavors', 'units')).toBe("The game’s units use 1 to 150; 8 is typical. Higher means computer players want it more.");
    expect(flavourRangeNote('Building_Flavors', 'buildings')).toMatch(/1 to 250; 20 is typical/);
    expect(flavourRangeNote('No_Flavors', 'things')).toBeUndefined();
    // Over the boxes it is about; with no goal set there are none, so only the Add picker shows.
    const none = await render(React.createElement(FlavorsEditor, { value: {}, onChange: () => {}, typical: flavourRangeNote('Unit_Flavors', 'units') }));
    expect(none.querySelector('.rj-note')).toBeNull();
    const c = await render(React.createElement(FlavorsEditor, { value: { FLAVOR_OFFENSE: 5 }, onChange: () => {}, typical: flavourRangeNote('Unit_Flavors', 'units') }));
    expect(c.querySelector('.rj-note')!.textContent).toMatch(/1 to 150/);
  });

  it('shows the base row’s flavours as Keep placeholders, and a set value over them', async () => {
    const c = await render(React.createElement(FlavorsEditor, { value: { FLAVOR_DEFENSE: 3 }, onChange: () => {}, base: { FLAVOR_OFFENSE: 8, FLAVOR_DEFENSE: 2 } }));
    const boxes = Array.from(c.querySelectorAll<HTMLInputElement>('input[type=number]'));
    expect(boxes).toHaveLength(2);
    const byPlaceholder = boxes.map((b) => [b.placeholder, b.value]);
    expect(byPlaceholder).toEqual([
      ['Keep (8)', ''],
      ['Keep (2)', '3'],
    ]);
  });
});

describe('a new leader’s blank goals', () => {
  const blankGoals = (p: ModProject) => validateProject(p).filter((i) => /goals? empty/.test(i.message));

  it('one press fills them all with the 5 the mod writes anyway, keeps the ones set, and clears the warning', async () => {
    const civ = newCivilization('Pebbleland');
    civ.lists = { Leader_Flavors: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 9 }] } };
    const { c, saveProject } = await mountOn([civ], 'Pebbleland');
    const project = { ...newProject('Goals', 'T'), components: [civ] };
    expect(blankGoals(project)[0]!.message).toMatch(/press “Fill in empty goals with 5”/);
    await tab(c, 'Computer player');
    await click(buttonByText(c, /^Fill in empty goals/)!);
    expect(buttonByText(c, /^Fill in empty goals/)).toBeFalsy();
    const saved = await savedComponent<CivilizationComponent>(saveProject, 'Pebbleland');
    const rows = saved.lists!.Leader_Flavors!.added!;
    expect(rows.find((r) => r.FlavorType === 'FLAVOR_OFFENSE')!.Flavor).toBe(9);
    expect(rows.filter((r) => r.FlavorType !== 'FLAVOR_OFFENSE').every((r) => r.Flavor === 5)).toBe(true);
    const filled = { ...project, components: [saved] };
    expect(blankGoals(filled)).toEqual([]);
    // The rows the game gets are the same ones.
    const goals = (p: ModProject) => [...generateMod(p).files.map((f) => f.content).join('\n').matchAll(/<FlavorType>(\w+)<\/FlavorType>\s*<Flavor>(\d+)</g)].map((m) => `${m[1]} ${m[2]}`).sort();
    expect(goals(filled)).toEqual(goals(project));
    expect(goals(filled).length).toBeGreaterThan(20);
  });
});
