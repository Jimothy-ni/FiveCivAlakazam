// @vitest-environment jsdom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { buildMod } from '../src/core/build';
import { FIXTURE_PROJECTS, fixtureParts } from './support/fixtureProjects';
import { newProject, newCivilization, newImprovement, duplicateComponent, newBuilding, newPromotion, newFreeBonusBuilding } from '../src/core/factory';
import { describeRule, newRule, SCRIPT_KINDS, RULE_INPUTS, inputField, type GameplayRule } from '../src/core/gameplay';
import { generateMod } from '../src/core/generate';
import { inspectModinfo } from '../src/core/inspect';
import { loadProject } from '../src/core/migrate';
import { referencesTo } from '../src/core/referenceList';
import { renderModinfo } from '../src/core/modinfo';
import { allSettings } from '../src/core/settings';
import type { ModProject } from '../src/core/types';
import { buttonByText, click, mountApp } from './support/renderer';
import { addEffect, gameplayIssues, openEffects } from './support/gameplayIssues';

function allRules() {
  const p = newProject('Milestones', 'Test');
  const c = newCivilization('Atlantis');
  c.lists = { Civilization_CityNames: { added: [{ CityName: 'Atoll' }] } };
  p.components.push(c);
  c.ext.gameplayRules = SCRIPT_KINDS.map((kind) => {
    const rule = newRule(kind);
    if ('target' in rule) {
      const t = newBuilding(kind);
      t.ext.availability = { mode: 'freeOnly' };
      rule.target = t.id;
      p.components.push(t);
    }
    return rule;
  });
  return { p, c };
}

it('builds every script effect after reopening, registers only the script, and marks the mod single player only', () => {
  const { p, c } = allRules();
  const copy = duplicateComponent(c);
  if (copy.area !== 'civilization' || !('gameplayRules' in copy.ext)) throw Error('Missing copied rules');
  expect(copy.ext.gameplayRules![0]!.id).not.toBe(c.ext.gameplayRules![0]!.id);
  const reopened = loadProject(JSON.parse(JSON.stringify(p)));
  expect(gameplayIssues(reopened).filter((i) => i.severity === 'error')).toEqual([]);
  const result = buildMod(reopened, () => Buffer.alloc(0), { includeArt: false });
  const modinfo = String(result.files.find((f) => f.path.endsWith('.modinfo'))!.content);
  const manifest = inspectModinfo(modinfo);
  const file = result.files.find((f) => f.path.endsWith('.lua'))!;
  expect(manifest.entryPoints).toEqual([{ type: 'InGameUIAddin', file: file.path }]);
  expect(modinfo).toContain('<SupportsMultiplayer>0</SupportsMultiplayer>');
  expect(modinfo).toContain('<SupportsHotSeat>0</SupportsHotSeat>');
  expect(reopened.properties.supportsMultiplayer).toBe(true);
  expect(file.updateDatabase).toBe(false);
  expect(file.importIntoVFS).toBe(false);
  expect(file.content).toBe(generateMod(reopened).files.find((f) => f.gameplay)!.content);
  for (const part of ['PlayerAdoptPolicy', 'CityCaptureComplete', 'PlayerCityFounded', 'GetNumRealBuilding', 'GetTradeRoutes', 'BuildFinished', 'IsHasMet', 'OpenSaveData']) {
    expect(file.content).toContain(part);
  }
  // The Great Person effect, which 5CAM no longer offers, is gone.
  expect(file.content).not.toContain('GreatPersonExpended');
  // What this mod does: each effect, its settings in their boxes' words, and that it runs as a script.
  const lines = generateMod(reopened).explain.filter((e) => e.componentId === c.id).flatMap((e) => e.details);
  expect(lines.some((l) => l.includes('runs as a small script'))).toBe(true);
  expect(lines.some((l) => l.startsWith('Production amount: Empire culture per turn; Receiving cities: Every city'))).toBe(true);
  expect(lines.join(' ')).not.toMatch(/\bLua\b/);
  delete c.ext.gameplayRules;
  const none = loadProject(JSON.parse(JSON.stringify(p)));
  expect(generateMod(none).files.some((f) => f.gameplay)).toBe(false);
  const plain = buildMod(none, () => Buffer.alloc(0), { includeArt: false });
  expect(plain.files.some((f) => String(f.content).includes('InGameUIAddin'))).toBe(false);
  expect(String(plain.files.find((f) => f.path.endsWith('.modinfo'))!.content)).toContain('<SupportsMultiplayer>1</SupportsMultiplayer>');
  expect(renderModinfo({ properties: none.properties, files: [], updateDatabase: [], gameplay: ['Lua/x.lua'] } as never)).toContain('<SupportsHotSeat>0</SupportsHotSeat>');
});

it('names each wrong input by its own box, before any script is written, and reports what a rule uses', () => {
  const { p, c } = allRules();
  const target = p.components[1]!;
  const improvement = newImprovement('Heath');
  p.components.push(improvement);
  const plot = c.ext.gameplayRules!.find((r) => r.kind === 'plot')!;
  if (plot.kind !== 'plot') throw Error();
  plot.improvement = 'project:' + improvement.id;
  for (const part of [target, improvement]) {
    expect(referencesTo(p, part).some((ref) => ref.where === 'Effects during play')).toBe(true);
  }
  p.components.pop();
  expect(gameplayIssues(p).some((x) => x.field === inputField('plot', 'improvement'))).toBe(true);
  plot.improvement = 'IMPROVEMENT_FARM';
  plot.amount = -10;
  expect(gameplayIssues(p).find((x) => x.field === inputField('plot', 'amount'))?.message).toContain('Culture granted: use a whole number from 1 to 10,000');
  expect(generateMod(p).files.some((f) => f.gameplay)).toBe(false);
  expect(() => buildMod(p, () => Buffer.alloc(0))).toThrow();
  plot.id = 'bad"\nvalue';
  expect(() => loadProject(p)).toThrow(/effects during play/);
});

it('every input of every script effect is a setting with its own key, words and hint', () => {
  const settings = allSettings().filter((s) => s.record === 'ext.gameplayRules');
  const inputs = SCRIPT_KINDS.flatMap((k) => RULE_INPUTS[k].map((i) => inputField(k, i.key)));
  for (const owner of ['civilization', 'tweak:civilization']) {
    const mine = settings.filter((s) => s.owner === owner);
    expect(mine.map((s) => s.fieldKeys[0]).sort()).toEqual([...inputs].sort());
    for (const s of mine) expect([s.labelSource, !!s.hint, s.typed]).toEqual(['hand', true, false]);
  }
});

it('blocks replayable grants, duplicate targets and overlaps with permanent gifts', () => {
  const p = FIXTURE_PROJECTS.find((x) => x.slug === 'river-assembly')!.build();
  const c = p.components[0]!,
    hall = p.components[2]!;
  if (c.area !== 'civilization' || !('ability' in c.ext)) throw Error();
  const type = 'BUILDING_ASSEMBLY_HALL';
  c.ext.ability.columns.FreeBuildingOnConquest = type;
  expect(gameplayIssues(p).some((i) => /already given/.test(i.message))).toBe(true);
  delete c.ext.ability.columns.FreeBuildingOnConquest;
  hall.columns.FreeTechs = 1;
  expect(gameplayIssues(p).some((i) => /“Free technologies”/.test(i.message))).toBe(true);
  delete hall.columns.FreeTechs;
  c.ext.gameplayRules!.push({ id: 'other', kind: 'founding', target: hall.id });
  expect(gameplayIssues(p).some((i) => /separate bonus/.test(i.message))).toBe(true);
  const parts = fixtureParts('river-assembly');
  expect(gameplayIssues({ ...p, components: parts.components })).toEqual([]);
});

it('adds a population effect in the app, makes its bonus building, saves both, and removes it with Undo', async () => {
  const p = newProject('Play', 'Author');
  const civ = newCivilization('Atlantis');
  p.components.push(civ);
  const saveProject = vi.fn<(dir: string, project: ModProject) => Promise<void>>(() => Promise.resolve());
  const root = await mountApp(p, { saveProject });
  await click(buttonByText(root.querySelector('.fc-side')!, /Atlantis/)!);
  await click(buttonByText(root, /^Unique ability/)!);
  let controls = await openEffects(root);
  // One primary button in view: "Add effect".
  expect(controls.querySelectorAll('.rj-primary')).toHaveLength(1);
  expect(controls.textContent).not.toMatch(/\bLua\b|\bcode\b/);
  await addEffect(controls, 'building by number of citizens');
  await click(buttonByText(controls, 'Create a +1 Culture bonus building')!);
  async function saved() {
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    return loadProject(JSON.parse(JSON.stringify(saveProject.mock.calls.at(-1)![1])));
  }
  const restored = await saved();
  expect(restored.components.length).toBe(2);
  expect(gameplayIssues(restored)).toEqual([]);
  expect(generateMod(restored).files.find((f) => f.gameplay)?.content).toContain('c:GetPopulation() / 15');
  controls = root.querySelector('[data-field="ext.gameplayRules"]')!;
  const remove = controls.querySelector<HTMLButtonElement>('[aria-label^="Remove the effect"]')!;
  expect(remove.getAttribute('aria-label')).toContain('Give a building by number of citizens');
  await click(remove);
  expect(controls.querySelector('s')?.textContent).toContain('Give a building by number of citizens');
  const removed = await saved();
  expect(removed.components.length).toBe(2);
  expect(generateMod(removed).files.some((f) => f.gameplay)).toBe(false);
  await click(controls.querySelector<HTMLButtonElement>('[aria-label^="Undo removing the effect"]')!);
  expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Remove the effect/);
  expect((await saved()).components[0]!.ext).toHaveProperty('gameplayRules');
});

it('the game’s tables come first: per-citizen yields go on the building every city gets free, worked improvements on the ability', async () => {
  const p = newProject('Tables', 'Author');
  const civ = newCivilization('Atlantis');
  p.components.push(civ);
  const saveProject = vi.fn<(dir: string, project: ModProject) => Promise<void>>(() => Promise.resolve());
  const root = await mountApp(p, { saveProject });
  await click(buttonByText(root.querySelector('.fc-side')!, /Atlantis/)!);
  await click(buttonByText(root, /^Unique ability/)!);
  const controls = await openEffects(root);
  await click(buttonByText(controls, 'Yields per citizen')!);
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  const saved = loadProject(JSON.parse(JSON.stringify(saveProject.mock.calls.at(-1)![1])));
  const carrier = saved.components[1]!;
  expect(carrier).toMatchObject({ area: 'building', row: { new: 'BUILDING_MONUMENT', noCopiedEffects: true }, ext: { availability: { mode: 'freeOnly' } } });
  expect((saved.components[0] as typeof civ).ext.ability.columns.FreeBuilding).toBe('BUILDING_ATLANTIS_BONUS');
  // No rule is stored: the effect is the building's own list.
  expect(saved.components[0]!.ext).not.toHaveProperty('gameplayRules');
  // The building's editor is open, at its per-citizen list.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  expect(root.querySelector('.editor [data-field="Building_YieldChangesPerPop"]')).not.toBeNull();
});

it('detects indirect research rewards and a kept territory promotion also given permanently', () => {
  const { p, c } = allRules();
  c.ext.ability.columns.TechBoostFromCapitalScienceBuildings = true;
  const bonus = p.components.find((x) => x.name === 'population')!;
  bonus.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 1 }] } };
  expect(gameplayIssues(p).some((i) => i.message.includes('pays research each time'))).toBe(true);
  delete c.ext.ability.columns.TechBoostFromCapitalScienceBuildings;
  // A territory rule kept from an earlier version (its promotion holds more than combat strength).
  const watch = newPromotion('Watch');
  watch.columns = { CombatPercent: 10, MovesChange: 1 };
  p.components.push(watch);
  c.ext.gameplayRules!.push({ id: 'kept', kind: 'territory', target: watch.id } as GameplayRule);
  const loaded = loadProject(JSON.parse(JSON.stringify(p)));
  expect(gameplayIssues(loaded).some((i) => i.severity === 'warning' && i.message.includes('runs as a small script'))).toBe(true);
  const civ = loaded.components[0]!;
  civ.lists!.Trait_FreePromotionUnitCombats = { added: [{ PromotionType: 'PROMOTION_WATCH', UnitCombatType: 'UNITCOMBAT_MELEE' }] };
  expect(gameplayIssues(loaded).some((i) => i.message.includes('gives that promotion for good'))).toBe(true);
});

it('a Food, Production, Gold or Science building by number of citizens is told the table form exists', () => {
  const p = newProject('Hint', 'A');
  const civ = newCivilization('Atlantis');
  const b = newFreeBonusBuilding('Granary Bonus', { Building_YieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] } });
  civ.ext.gameplayRules = [{ ...newRule('population'), target: b.id } as GameplayRule];
  p.components.push(civ, b);
  expect(gameplayIssues(p).find((i) => i.severity === 'warning')?.message).toContain('Yields per citizen');
});

it('each effect says what it does in good English, with a bonus chosen and with none', () => {
  const project = newProject('Effects', 'Test');
  const bonus = { ...newBuilding('Granary Fair'), ext: { ...newBuilding().ext, availability: { mode: 'freeOnly' as const } } };
  project.components.push(bonus);
  const say = (rule: object) => describeRule(project, rule as GameplayRule);
  const say0 = SCRIPT_KINDS.map((kind) => say(newRule(kind))).concat(say({ ...newRule('connection'), connectionMode: 'income', incomePercent: 10, cap: 20 }), say({ id: 'x', kind: 'territory', target: '' }));
  for (const words of say0) expect(words).not.toMatch(/\b(?:one|a|an) (?:the|a|an|one)\b|selected|as many \w+ building as|has missing|undefined/);
  expect(say(newRule('population'))).toBe('Each city gets one bonus building for every 15 citizens, up to 5.');
  expect(say(newRule('founding'))).toMatch(/^When you found a city other than your capital, it gets a bonus building if/);
  expect(say({ ...newRule('population'), target: bonus.id })).toBe('Each city gets one Granary Fair for every 15 citizens, up to 5.');
  expect(say({ ...newRule('connection'), connectionMode: 'income', incomePercent: 10, cap: 20, target: bonus.id }))
    .toBe('The capital gets one Granary Fair for each 1 Gold in 10% of what you earn each turn from city connections, up to 20.');
});

it('a Yes/No box of an effect says its hint once, the rest behind More, as every other box does', async () => {
  const p = newProject('Milestones', 'Test');
  const c = newCivilization('Atlantis');
  c.ext.gameplayRules = [newRule('connection')];
  p.components.push(c);
  const page = await mountApp(p);
  await click(buttonByText(page.querySelector('.fc-side')!, /Atlantis/)!);
  for (const t of page.querySelectorAll('.editor [role=tab]')) if (!page.querySelector('[data-fields~="ext.gameplayRules"]')) await click(t);
  await openEffects(page);
  const box = [...page.querySelectorAll<HTMLElement>('[data-field]')].find((e) => /Exclude blockaded cities/.test(e.textContent!) && e.querySelector('input[type=checkbox]') && !e.querySelector('[data-field]'))!;
  expect(box.textContent!.match(/Harbor/g)).toHaveLength(1);
  expect(buttonByText(box, 'More')).toBeTruthy();
});
