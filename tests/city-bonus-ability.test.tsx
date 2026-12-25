// @vitest-environment jsdom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { newCivilization, newFreeBonusBuilding, newProject } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { loadProject } from '../src/core/migrate';
import { movedBy } from './support/moved';
import { followMovedTypes } from '../src/core/references';
import type { BuildingComponent, CivilizationComponent, ModProject } from '../src/core/types';
import { buttonByText, click, mountApp } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function editor(project: ModProject) {
  const saveProject = vi.fn<(dir: string, project: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, /Atlantis/)!);
  await click(buttonByText(c, /^Unique ability/)!);
  async function saved() {
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    return saveProject.mock.calls.at(-1)![1];
  }
  return { c, saved };
}

const columns = (project: ModProject) => (project.components[0] as CivilizationComponent).ext.ability.columns;
const output = (project: ModProject) =>
  generateMod(project)
    .files.map((f) => f.content)
    .join('\n');

it('city bonus makes one free-only building for every city, opens it, and keeps the link through rename and reload', async () => {
  const p = newProject('Morning', 'T');
  p.components.push(newCivilization('Atlantis'));
  const { c, saved } = await editor(p);
  await click(buttonByText(c, 'Give every city a bonus building')!);
  const result = await saved();
  expect(result.components).toHaveLength(2);
  const gift = result.components[1] as BuildingComponent;
  // The one bonus building of the app (core/factory.ts newFreeBonusBuilding): a Monument with none of its effects and no
  // upkeep, as choosing "Only given free" by hand sets it; its free start era is cleared by being free-only.
  expect(gift).toMatchObject({ row: { new: 'BUILDING_MONUMENT', noCopiedEffects: true }, columns: { GoldMaintenance: 0 }, ext: { availability: { mode: 'freeOnly' } } });
  expect(validateProject(result).filter((issue) => issue.componentId === gift.id && issue.severity === 'error')).toEqual([]);
  expect(columns(result)).toMatchObject({ FreeBuilding: 'BUILDING_ATLANTIS_BONUS' });
  // Its editor is open: what it gives is the building's own.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
  expect(c.querySelector('.editor [data-field="Building_YieldChanges"]')).not.toBeNull();
  const renamed = { ...gift, name: 'Sunrise' };
  const moved = movedBy(renamed, result.components);
  const components = followMovedTypes([result.components[0]!, renamed], moved);
  const loaded = loadProject(JSON.parse(JSON.stringify({ ...result, components })));
  expect(loaded.components[1]).toEqual(renamed);
  expect(columns(loaded).FreeBuilding).toBe('BUILDING_SUNRISE');
  expect(output(loaded)).toContain('<FreeBuilding>BUILDING_SUNRISE</FreeBuilding>');
});

it('city bonus says what a building of this mod gives, in the preview’s words, and leaves a game building alone', async () => {
  const p = newProject('Coast', 'T');
  const civ = newCivilization('Atlantis');
  const hall = newFreeBonusBuilding('Hall', { Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 7 }] } });
  civ.ext.ability.columns = { FreeBuilding: 'BUILDING_HALL' };
  p.components.push(civ, hall);
  const { c } = await editor(p);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
  const status = Array.from(c.querySelectorAll('.editor [role="status"]')).find((s) => s.textContent?.includes('Every city gets'))!;
  expect(status.textContent).toContain('Every city gets Hall free');
  // The bonus building starts with none of the Monument's effects, so the game gets +7 Culture, not the Monument's 2
  // raised to 7 (the SQL writes one Building_YieldChanges row, Culture 7); its upkeep is set to 0.
  expect(status.textContent).toContain('Yields added to the city: +7 Culture in this city');
  expect(status.textContent).not.toMatch(/Culture 2/);
  expect(status.textContent).toContain('Gold maintenance 1 → 0');
  expect(buttonByText(c, 'Open Hall')).toBeDefined();
  expect(buttonByText(c, 'Give every city a bonus building')).toBeUndefined();
});

it('asks the plain question first; the effects during play come after its goals', async () => {
  const p = newProject('Order', 'T');
  p.components.push(newCivilization('Atlantis'));
  const { c } = await editor(p);
  const words = Array.from(c.querySelectorAll('.editor h2, .editor summary')).map((e) => e.textContent ?? '');
  const at = (start: string) => words.findIndex((w) => w.startsWith(start));
  expect(at('What should your ability do?')).toBeGreaterThanOrEqual(0);
  expect(at('What should your ability do?')).toBeLessThan(at('Extra yields'));
  expect(at('Rarely used')).toBeLessThan(at('Effects during play'));
});
