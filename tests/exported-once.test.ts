/** The exported files write each thing once: a row that is changed, the steps of a file, a leader's article. */
import { expect, it } from 'vitest';
import { newBuilding, newCivilization, newProject, newResource } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { withCarriedRoles } from '../src/core/languages';
import type { ModComponent, Translation } from '../src/core/types';

const files = (...components: ModComponent[]) => {
  const p = newProject('Once', 'T');
  p.components.push(...components);
  return generateMod(p);
};
const sqlOf = (c: ModComponent) => files(c).files.find((f) => f.path.startsWith('SQL/') && f.componentId === c.id)!.content;

it('a row taken out and added again is deleted once', () => {
  const pearls = newResource('Pearl');
  pearls.row = { new: 'RESOURCE_SUGAR' };
  pearls.lists = { Resource_YieldChanges: { removed: [{ YieldType: 'YIELD_GOLD' }, { YieldType: 'YIELD_FOOD' }], added: [{ YieldType: 'YIELD_GOLD', Yield: 3 }] } };
  const sql = sqlOf(pearls);
  expect(sql.match(/DELETE FROM Resource_YieldChanges .*YIELD_GOLD/g)).toHaveLength(1);
  expect(sql.match(/DELETE FROM Resource_YieldChanges .*YIELD_FOOD/g)).toHaveLength(1);
  expect(sql.indexOf('DELETE FROM Resource_YieldChanges')).toBeLessThan(sql.lastIndexOf('INSERT INTO Resource_YieldChanges'));
});

it('the steps of a file are numbered 1, 2, 3', () => {
  for (const mode of ['wonder', 'everyone'] as const) {
    const b = newBuilding('Altar');
    if (mode === 'wonder') b.ext.availability = { mode };
    const steps = [...sqlOf(b).matchAll(/^-- (\S+)\) /gm)].map((m) => m[1]);
    expect(steps.length).toBeGreaterThan(1);
    expect(steps).toEqual(steps.map((_, i) => String(i + 1)));
  }
});

it('a leader’s article is written under one key, which its row names', () => {
  const civ = newCivilization('Atlantis');
  civ.ext.leader.name = 'Keto';
  civ.ext.leader.texts = { Civilopedia: 'She swam.' };
  const g = files(civ);
  const all = g.files.map((f) => f.content).join('\n');
  expect(g.writtenTexts!.filter((t) => t.text === 'She swam.').map((t) => t.tag)).toEqual(['TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_KETO_TEXT_1']);
  expect(all).toContain('<Civilopedia>TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_KETO_TEXT_1</Civilopedia>');
  // A project translated while it had two: the one of the page is kept, or takes the other's words.
  const written = g.writtenTexts!;
  const fr = (key: string, words: string): Translation => ({ key, of: 'She swam.', words: { fr_FR: words } });
  const [old, now] = ['TXT_KEY_LEADER_{LEADER}_PEDIA', 'TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_{LEADER}_TEXT_1'];
  expect(withCarriedRoles([fr(old!, 'a'), fr(now!, 'b')], written).list).toEqual([fr(now!, 'b')]);
  expect(withCarriedRoles([fr(old!, 'a')], written).list).toEqual([fr(now!, 'a')]);
});
