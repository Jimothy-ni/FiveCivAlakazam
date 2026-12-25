// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { newBuilding, newCivilization, newImprovement, newProject } from '../src/core/factory';
import { describeRule, isGameplayRule, type GameplayRule } from '../src/core/gameplay';
import { gameplayIssues, openEffects } from './support/gameplayIssues';
import { gameplayOutput } from '../src/core/generate/gameplay';
import { loadProject } from '../src/core/migrate';
import { referencesTo } from '../src/core/referenceList';
import { buttonByText, click, mountApp, typeInto } from './support/renderer';

const worked = { id: 'farm', kind: 'worked', improvement: 'IMPROVEMENT_FARM', cap: 5, target: '' } as const;
const placement = { id: 'ore', kind: 'placement', deposit: 'RESOURCE_GOLD', triggerTile: 'completion', chancePercent: 5, quantity: 1 } as const;

function setup(...rules: GameplayRule[]) {
  const p = newProject('Tiles', 'Test');
  const civ = newCivilization('Atlantis');
  p.components.push(civ);
  civ.ext.gameplayRules = rules.map(r => {
    if (r.kind !== 'worked') return r;
    const b = newBuilding(r.id);
    b.ext.availability = { mode: 'freeOnly' };
    p.components.push(b);
    return { ...r, target: b.id };
  });
  return p;
}

it('keeps a worked rule whose bonus the table cannot hold, still running as a script, its defaults separate from grouped assigned and pillaged counts', () => {
  const p = setup(worked, { ...worked, id: 'forts', assigned: true, tilesPerCopy: 3, includePillaged: true,
    improvement: 'IMPROVEMENT_FORT', extraImprovements: ['IMPROVEMENT_CITADEL'] });
  const copy = loadProject(JSON.parse(JSON.stringify(p)));
  // Kept (a Library copy holds more than yields; one copy per three tiles is no table's), and said.
  expect(gameplayIssues(copy).map(i => i.severity)).toEqual(['warning', 'warning']);
  expect(gameplayIssues(copy)[0]!.message).toContain('Yields from worked improvements');
  const out = gameplayOutput(copy);
  const lua = String(out.files[0]!.content);
  expect(lua.match(/tile:GetOwner\(\) == id/g)).toHaveLength(2);
  expect(lua.match(/IsImprovementPillaged/g)).toHaveLength(1);
  expect(lua.match(/IsWorkingPlot/g)).toHaveLength(1);
  expect(lua).toContain('assigned:GetID() == c:GetID()');
  expect(lua).toContain('kind == GameInfoTypes["IMPROVEMENT_FORT"] or kind == GameInfoTypes["IMPROVEMENT_CITADEL"]');
  expect(lua).toContain('math.min(5, math.floor(n / 3))');
  expect(out.explain[0]!.details.join(' ')).toContain('whether or not a citizen works');
});

it('records eligible attempts before random draws, including misses, and protects improvements on founding', () => {
  for (const triggerTile of ['completion', 'founding'] as const) {
    const r = { ...placement, triggerTile };
    const p = setup(r);
    const lua = String(gameplayOutput(p).files[0]!.content);
    expect(describeRule(p, r)).toContain('Desert hills');
    const tokens = ['OpenSaveData()', 'save:GetValue(key)', 'save:SetValue(key, 1)', 'tile:GetOwner() ~= id',
      'tile:IsCity()', 'tile:GetResourceType() ~= -1', 'tile:CanHaveResource(resource, false)',
      'first("ore", id, tile:GetPlotIndex())', 'Game.Rand(100,', '>= 5', 'tile:SetResourceType(resource, 1)'];
    let pos = -1;
    for (const t of tokens) {
      pos = lua.indexOf(t, pos + 1);
      expect(pos, t).toBeGreaterThanOrEqual(0);
    }
    expect(lua).not.toMatch(/SetOwner|SetFeatureType|math.random/);
    if (triggerTile === 'completion') {
      expect(lua).toContain('built == required');
      expect(lua).toContain('tile:GetImprovementType() ~= required or tile:IsImprovementPillaged()');
      expect(lua).toContain('tile:SetImprovementType(required, id)');
    } else {
      expect(lua).toContain('Map.PlotDirection(x, y, direction)');
      expect(lua).toContain('tile:GetImprovementType() ~= -1');
      expect(lua).not.toContain('SetImprovementType');
    }
  }
});

it('tracks project improvements and blocks dangling references, malformed options and unsafe settings', () => {
  const imp = newImprovement('Heath');
  const p = setup({ ...worked, extraImprovements: ['project:' + imp.id] });
  expect(gameplayOutput(p).files).toEqual([]);
  p.components.push(imp);
  expect(referencesTo(p, imp).some(x => x.where === 'Effects during play')).toBe(true);
  expect(gameplayOutput(p).files[0]!.content).toContain('IMPROVEMENT_HEATH');
  expect(isGameplayRule({ ...worked, assigned: 1 })).toBe(false);
  expect(gameplayIssues(setup({ ...placement, triggerTile: 'invalid' } as never)).map(i => i.field)).toEqual(['ext.gameplayRules.placement.triggerTile']);
  for (const rule of [{ ...worked, tilesPerCopy: 0 }, { ...worked, extraImprovements: [worked.improvement] },
    { ...placement, deposit: 'RESOURCE_INVALID' }, { ...placement, chancePercent: 101 }, { ...placement, quantity: 2 }]) {
    expect(gameplayOutput(setup(rule)).files).toEqual([]);
  }
});

it('a worked rule whose bonus holds yields only becomes the ability’s yields from worked improvements', () => {
  const p = setup(worked);
  const b = p.components[1]!;
  Object.assign(b, { row: { new: 'BUILDING_MONUMENT', noCopiedEffects: true }, columns: { GoldMaintenance: 0, FreeStartEra: null },
    lists: { Building_YieldChanges: { added: [{ YieldType: 'YIELD_FAITH', Yield: 2 }] } } });
  const changed: string[] = [];
  const loaded = loadProject(JSON.parse(JSON.stringify(p)), [], changed);
  const civ = loaded.components[0]!;
  expect(civ.ext).not.toHaveProperty('gameplayRules');
  expect(civ.lists?.Trait_ImprovementYieldChanges?.added).toEqual([{ ImprovementType: 'IMPROVEMENT_FARM', YieldType: 'YIELD_FAITH', Yield: 2 }]);
  expect(changed.join(' ')).toContain('it was 5');
  expect(gameplayOutput(loaded).files).toEqual([]);
});

it('shows a kept worked rule without inputs, and updates the placement preview from its inputs', async () => {
  const root = await mountApp(setup(worked, placement));
  await click(buttonByText(root.querySelector('.fc-side')!, /Atlantis/)!);
  await click(buttonByText(root, /^Unique ability/)!);
  const controls = await openEffects(root);
  const [kept, place] = controls.querySelectorAll('fieldset.fc-fold');
  expect(kept!.textContent).toContain('Kept from an earlier version');
  expect(kept!.querySelectorAll('input')).toHaveLength(0);
  expect(place!.textContent).toContain('The chance is 5% to place 1 Gold');
  await typeInto(place!.querySelector<HTMLInputElement>('[data-field="ext.gameplayRules.placement.chancePercent"] input')!, '7');
  expect(controls.textContent).toContain('The chance is 7% to place 1 Gold');
});

it('keeps Cattle placement on empty tiles at founding, since a Pasture needs an existing resource', () => {
  const cattle = { ...placement, deposit:'RESOURCE_COW' };
  expect(gameplayIssues(setup(cattle)).map(x => x.field)).toEqual(['ext.gameplayRules.placement.triggerTile']);
  expect(gameplayIssues(setup({ ...cattle, triggerTile:'founding' }))).toEqual([]);
});
