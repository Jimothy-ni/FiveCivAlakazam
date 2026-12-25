// @vitest-environment jsdom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { buildMod } from '../src/core/build';
import { newBuilding, newCivilization, newProject } from '../src/core/factory';
import { isGameplayRule, newRule } from '../src/core/gameplay';
import { addEffect, gameplayIssues, openEffects } from './support/gameplayIssues';
import { gameplayOutput } from '../src/core/generate/gameplay';
import { loadProject } from '../src/core/migrate';
import type { ModProject } from '../src/core/types';
import { buttonByText, click, mountApp } from './support/renderer';

function setup() {
  const p = newProject('Capture', 'Author');
  const civ = newCivilization('Atlantis');
  civ.lists = { Civilization_CityNames: { added: [{ CityName: 'Atoll' }] } };
  p.components.push(civ);
  return { p, civ };
}

it('separates conquest payouts from transfers and saves absolute deadlines by rule and owner', () => {
  const { p, civ } = setup();
  const city = newBuilding('Academy');
  const capital = newBuilding('Festival');
  for (const b of [city, capital]) {
    b.ext.availability = { mode: 'freeOnly' };
    p.components.push(b);
  }
  civ.ext.gameplayRules = [
    newRule('capture'),
    { id: 'points', kind: 'capture', captureReward: 'greatGeneral', captureValue: 100 },
    { id: 'local', kind: 'timedCapture', target: city.id, captureDestination: 'captured', captureTurns: 10 },
    { id: 'empire', kind: 'timedCapture', target: capital.id, captureDestination: 'capital', captureTurns: 5 },
  ];
  const output = gameplayOutput(loadProject(JSON.parse(JSON.stringify(p))));
  const script = String(output.files[0]!.content);
  expect(script.match(/if not conquest or old == owner then return end/g)).toHaveLength(2);
  for (const part of ['p:ChangeFaith(200)', 'p:ChangeCombatExperience(100)', '/capture/timer/local/', '/capture/timer/empire/',
    'c:Plot():GetPlotIndex()', 'c:GetGameTurnFounded()', 'deadlineKey(old, c), -1', 'if conquest and eligible(owner)',
    'Game.GetGameTurn() + 10', 'Game.GetGameTurn() + 5', 'c:IsCapital() and Game.GetGameTurn() < deadline',
    'SequenceGameInitComplete', 'syncCapture(old)', 'syncCapture(owner)']) expect(script).toContain(part);
  expect(script).not.toContain('LoadScreenClose');
});

it('rejects corrupt reward methods, locations, missing targets and invalid bounds', () => {
  const { p, civ } = setup();
  // A value that is not one of the choices loads, and is refused by validation, naming its box, before any script is written.
  civ.ext.gameplayRules = [{ ...newRule('capture'), captureReward: 'ChangeGold(999)' } as never, { ...newRule('timedCapture'), captureDestination: 'everywhere' } as never];
  expect(isGameplayRule(civ.ext.gameplayRules[0])).toBe(true);
  expect(gameplayIssues(p).map(i => i.field)).toEqual(expect.arrayContaining(['ext.gameplayRules.capture.captureReward', 'ext.gameplayRules.timedCapture.captureDestination']));
  expect(gameplayOutput(p).files).toEqual([]);
  civ.ext.gameplayRules = [
    { id: 'a', kind: 'capture', captureReward: 'gold', captureValue: 0 },
    { id: 'b', kind: 'timedCapture', target: '', captureDestination: 'capital', captureTurns: 1.5 },
  ];
  expect(gameplayIssues(p)).toHaveLength(3);
  expect(gameplayOutput(p).files).toEqual([]);
  // Format 13 and before stored a reward by its English words: loaded by its id.
  civ.ext.gameplayRules = [{ id: 'a', kind: 'capture', captureReward: 'Great General points' as never, captureValue: 5 }];
  expect(loadProject(JSON.parse(JSON.stringify(p))).components[0]!.ext).toMatchObject({ gameplayRules: [{ captureReward: 'greatGeneral' }] });
});

it('creates and saves a dedicated training building through the editor', async () => {
  const { p } = setup();
  const saveProject = vi.fn<(dir: string, project: ModProject) => Promise<void>>(() => Promise.resolve());
  const root = await mountApp(p, { saveProject });
  await click(buttonByText(root.querySelector('.fc-side')!, /Atlantis/)!);
  await click(buttonByText(root, /^Unique ability/)!);
  const controls = await openEffects(root);
  await addEffect(controls, 'temporary building');
  await click(buttonByText(controls, /\+15 XP/)!);
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
  });
  const restored = loadProject(JSON.parse(JSON.stringify(saveProject.mock.calls.at(-1)![1])));
  expect(gameplayIssues(restored)).toEqual([]);
  expect(restored.components[1]!.lists?.Building_DomainFreeExperiences?.added).toHaveLength(3);
  const built = buildMod(restored, () => Buffer.alloc(0), { includeArt: false });
  const sql = built.files.filter(f => f.path.endsWith('.sql')).map(f => f.content).join('\n');
  expect(sql).toContain('Building_DomainFreeExperiences');
  for (const domain of ['DOMAIN_LAND', 'DOMAIN_SEA', 'DOMAIN_AIR']) expect(sql).toContain(domain);
  expect(gameplayOutput(restored).files[0]!.content).toContain('Game.GetGameTurn() + 10');
});
