// @vitest-environment jsdom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { buildMod } from '../src/core/build';
import { newProject, newTweak, newBuilding, duplicateComponent } from '../src/core/factory';
import { addEffect, gameplayIssues, openEffects } from './support/gameplayIssues';
import { generateMod } from '../src/core/generate';
import { loadProject } from '../src/core/migrate';
import { referencesTo } from '../src/core/referenceList';
import type { ModProject, TweakComponent } from '../src/core/types';
import { buttonByText, click, mountApp } from './support/renderer';

function japan(): TweakComponent {
  return { ...newTweak('Shogunate'), area: 'civilization', row: { existing: 'CIVILIZATION_JAPAN' } };
}

it('authors a founding rule on stock Japan, saves and reopens it without inserting Japan', async () => {
  const p = newProject('Palace', 'Test');
  p.components.push(japan());
  const saveProject = vi.fn<(dir: string, project: ModProject) => Promise<void>>(() => Promise.resolve());
  const root = await mountApp(p, { saveProject });
  await click(buttonByText(root.querySelector('.fc-side')!, /Shogunate/)!);
  const controls = await openEffects(root);
  // Its table forms change Japan's own ability, changed on its own.
  expect(controls.textContent).toContain('Change its unique ability');
  await addEffect(controls, 'other than your capital');
  await click(buttonByText(controls, 'Create a +1 Culture bonus building')!);
  expect(controls.querySelector('[aria-label^="Remove the effect"]')!.getAttribute('aria-label')).toContain('Japan');
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
  });
  const reopened = loadProject(JSON.parse(JSON.stringify(saveProject.mock.calls.at(-1)![1])));
  expect(reopened.components).toHaveLength(2);
  expect(referencesTo(reopened, reopened.components[1]!)).not.toHaveLength(0);
  const out = buildMod(reopened, () => Buffer.alloc(0), {includeArt:false});
  expect(out.warnings.some(w => w.code === 'empty-change')).toBe(false);
  const scripts = out.files.filter(f => f.path.endsWith('.lua'));
  expect(scripts).toHaveLength(1);
  expect(scripts[0]!.content).toContain('GameInfoTypes["CIVILIZATION_JAPAN"]');
  expect(scripts[0]!.content).toContain('owned:GetNumBuilding');
  expect(out.files.some(f => f.updateDatabase && String(f.content).includes('CIVILIZATION_JAPAN'))).toBe(false);
});

it('protects against duplicated scripts, wrong targets and repeatable research', () => {
  const p = newProject('Rules', 'Author'), t = japan(), b = newBuilding('Science');
  b.ext.availability = { mode: 'freeOnly' };
  b.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 1 }] } };
  t.ext.gameplayRules = [{ id:'bonus', kind:'population', step:2, cap:10, target:b.id }];
  p.components = [t,b];
  expect(gameplayIssues(p)).toEqual([]);
  const copy = duplicateComponent(t) as TweakComponent;
  expect(copy.ext.gameplayRules![0]!.id).not.toBe('bonus');
  p.components.push(copy);
  expect(gameplayIssues(p).some(i => i.message.includes('one change') && i.componentId === copy.id)).toBe(true);
  // The copy's script is held back; export stops at the problem.
  expect(generateMod(p).files.filter(f => f.gameplay).map(f => f.componentId)).toEqual([t.id]);
  p.components.pop();
  const other: TweakComponent = { ...newTweak(), area:'trait', row:{existing:'TRAIT_RIVER_EXPANSION'}, columns:{ TechBoostFromCapitalScienceBuildings:true } };
  p.components.push(other);
  expect(gameplayIssues(p)).toEqual([]);
  p.components.pop();
  p.components.push({ ...newTweak(), area:'leader', row:{existing:'LEADER_ODA_NOBUNAGA'},
    lists:{Leader_Traits:{added:[{TraitType:'TRAIT_SCHOLARS_JADE_HALL'}]}} });
  expect(gameplayIssues(p).some(i => i.message.includes('pays research each time'))).toBe(true);
  p.components.pop();
  t.row.existing = 'CIVILIZATION_KOREA';
  expect(gameplayIssues(p).some(i => i.message.includes('pays research each time'))).toBe(true);
  t.row.existing = 'CIVILIZATION_UNKNOWN';
  expect(generateMod(p).files.some(f => f.gameplay)).toBe(false);
  t.area = 'unit';
  expect(() => loadProject(p)).toThrow(/effects during play/);
});
