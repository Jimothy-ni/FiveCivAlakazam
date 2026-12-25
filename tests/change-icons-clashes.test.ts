/**
 * A change's own icons where two meet: an icon and an adopted icon on one policy
 * write a file each; a clash inside one item says renaming would not help; white-symbol warnings reach their
 * picker; the area-switch question reads right for every mix; a new item copying a changed row says whose icon it
 * shows; a later change replacing an earlier one's icon is warned; a leader's picker is its Portrait; a new unit based
 * on the Caravan gets art definitions of its own.
 */

import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { newBuilding, newPromotion, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { buildMod } from '../src/core/build';
import { validateProject } from '../src/core/validate';
import { validateOutputCollisions } from '../src/core/validate/collisions';
import { areaLayout, allSlots } from '../src/core/schema/editorLayout';
import { clearedSentence, tweakContents } from '../src/renderer/src/editors/hooks/tweakContents';
import type { ModProject, TweakComponent, TweakTarget, ValidationIssue } from '../src/core/types';
import { projectDatabaseState } from './support/civ5dbState';
import { markedProject } from './support/ownFiles';

const add = (p: ModProject, id: string, w = 256, h = 256) => {
  p.assets.push({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: w, height: h });
  return id;
};
function change(area: TweakTarget, row: string, assets: Record<string, string>, name: string): TweakComponent {
  const t = newTweak(name);
  t.area = area;
  t.row = { existing: row };
  t.assets = assets;
  return t;
}
const png = (n: number, fill: (i: number) => number[]) => {
  const img = new PNG({ width: n, height: n });
  for (let i = 0; i < n * n; i++) img.data.set(fill(i), i * 4);
  return PNG.sync.write(img);
};
type Tables = Record<string, { added?: Record<string, unknown>[]; changed?: { key: Record<string, unknown>; columns: Record<string, unknown[]> }[] }>;

describe('a policy with an icon and an icon once adopted', () => {
  it('writes two files and exports with no error', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    p.components.push(change('policy', 'POLICY_LIBERTY', { icon: add(p, 'i'), adoptedIcon: add(p, 'a', 64, 64) }, 'Liberty look'));
    const mod = generateMod(p);
    expect(mod.iconJobs.map((j) => j.fileBase)).toEqual(['FC_AB12CD34_IconTweak_Liberty_Look', 'FC_AB12CD34_IconTweak_Liberty_Look__Adopted']);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const built = buildMod(p, () => png(256, () => [200, 0, 0, 255]));
    expect(built.files.filter((f) => f.path.endsWith('_64.dds')).map((f) => f.path).sort()).toEqual(['Art/FC_AB12CD34_IconTweak_Liberty_Look_64.dds', 'Art/FC_AB12CD34_IconTweak_Liberty_Look__Adopted_64.dds']);
    const state = projectDatabaseState(p);
    expect(state.errors).toEqual([]);
    const row = (state.tables as Tables).Policies!.changed![0]!;
    expect(row.columns.IconAtlasAchieved![1]).toMatch(/__ADOPTED$/);
  });

  it('a clash inside one item says renaming would not help', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    const c = change('unit', 'UNIT_WARRIOR', { icon: add(p, 'i') }, 'Warrior look');
    p.components.push(c);
    const mod = generateMod(p);
    // The same item writing one file twice.
    mod.iconJobs.push({ ...mod.iconJobs[0]!, atlas: 'ATLAS_OTHER' });
    const issues: ValidationIssue[] = [];
    validateOutputCollisions(p, issues, new Set(), mod);
    expect(issues.length).toBeGreaterThan(0);
    for (const i of issues) {
      expect(i.message).toContain('renaming will not help');
      expect(i.message).not.toMatch(/Rename it\.$/);
    }
  });
});

describe('icons that meet or give way', () => {
  it('the white symbol made from colour contrast is warned at its picker', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    const rome = change('civilization', 'CIVILIZATION_ROME', { icon: add(p, 'i') }, 'Rome look');
    p.components.push(rome);
    // Opaque, a dark disc on white: no transparent background, so the symbol is traced from contrast.
    const built = buildMod(p, () => png(256, (i) => (Math.hypot((i % 256) - 128, Math.floor(i / 256) - 128) < 80 ? [0, 0, 0, 255] : [255, 255, 255, 255])));
    const warning = built.warnings.find((w) => /white (?:civilization )?symbol/.test(w.message) && w.componentId === rome.id);
    expect(warning?.field).toBe('assets.icon');
  });

  it('the area-switch question reads right for every mix of what a change holds', () => {
    const features: ((t: TweakComponent) => void)[] = [
      (t) => (t.columns = { Combat: 9 }),
      (t) => (t.columns = { Combat: 9, Moves: 3 }),
      (t) => (t.texts = { ...t.texts, Description: 'Club man' }),
      (t) => (t.texts = { ...t.texts, Help: 'Hits hard.' }),
      (t) => (t.texts = { ...t.texts, Strategy: 'Use it.' }),
      (t) => (t.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_MEDIC' }], removed: [] } }),
      (t) => (t.assets = { icon: 'i' }),
      (t) => (t.assets = { icon: 'i', flag: 'f' }),
    ];
    for (let mask = 1; mask < 1 << features.length; mask++) {
      // One column count and one picture count at a time.
      if ((mask & 3) === 3 || (mask & 192) === 192) continue;
      const t = change('unit', 'UNIT_WARRIOR', {}, 'Mix');
      features.forEach((f, i) => mask & (1 << i) && f(t));
      const parts = tweakContents(t);
      const sentence = clearedSentence(parts, 'the unit Warrior');
      expect(sentence, sentence).not.toMatch(/\bIts (its|the)\b/i);
      expect(sentence).not.toMatch(/ its /);
      const one = parts.length === 1 && !parts[0]!.plural;
      expect(sentence, sentence).toContain(one ? ' is cleared, because it does not' : ' are cleared, because they do not');
      if (parts.length > 1) expect(sentence, sentence).toContain(` and ${parts[parts.length - 1]!.words} for`);
    }
    expect(clearedSentence(tweakContents(change('unit', 'UNIT_WARRIOR', { icon: 'i' }, 'x')), 'the unit Warrior')).toBe('Its own picture for the unit Warrior is cleared, because it does not apply to the new area.');
  });

  it('a new item copying a game row a change gives an icon says it shows that icon', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    const look = change('unit', 'UNIT_WARRIOR', { icon: add(p, 'w'), flag: add(p, 'f', 32, 32) }, 'Warrior look');
    const unit = newUnit('Club');
    unit.row = { ...unit.row, new: 'UNIT_WARRIOR' };
    const own = newUnit('Own club');
    own.row = { ...own.row, new: 'UNIT_WARRIOR' };
    own.assets = { icon: add(p, 'o') };
    const granaryLook = change('building', 'BUILDING_GRANARY', { icon: add(p, 'g') }, 'Granary look');
    const store = newBuilding('Store');
    store.row = { ...store.row, new: 'BUILDING_GRANARY' };
    const shockLook = change('promotion', 'PROMOTION_SHOCK_1', { icon: add(p, 's') }, 'Shock look');
    const shock = newPromotion('Shocker');
    shock.row = { ...shock.row, new: 'PROMOTION_SHOCK_1' };
    p.components.push(unit, own, store, shock, look, granaryLook, shockLook);
    const words = (id: string) => generateMod(p).explain.filter((e) => e.componentId === id).flatMap((e) => e.details).join(' ');
    expect(words(unit.id)).toContain('Its icon and map flag: none imported, so it uses the new one your change “Warrior look” gives the Warrior.');
    expect(words(own.id)).not.toContain('Warrior look');
    expect(words(store.id)).toContain('your change “Granary look”');
    expect(words(shock.id)).toContain('your change “Shock look”');
  });

  it('a later change replacing an earlier change’s symbol on the same row is warned, at its picker, naming which wins', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    const first = change('civilization', 'CIVILIZATION_ROME', { alphaIcon: add(p, 'a') }, 'Rome symbol');
    const second = change('civilization', 'CIVILIZATION_ROME', { icon: add(p, 'i') }, 'Rome icon');
    p.components.push(first, second);
    const issues = validateProject(p).filter((i) => i.componentId === second.id && /earlier change/.test(i.message));
    expect(issues.map((i) => [i.severity, i.field])).toEqual([['warning', 'assets.icon']]);
    expect(issues[0]!.message).toContain('“Rome symbol”');
    expect(issues[0]!.message).toContain('the change lower in the list wins');
    expect(validateProject(p).filter((i) => i.componentId === first.id && /earlier change/.test(i.message))).toEqual([]);
    // One overwritten icon, one warning: the overlap check does not say it again on the earlier change.
    expect(validateProject(p).filter((i) => i.severity === 'warning' && [first.id, second.id].includes(i.componentId ?? ''))).toHaveLength(1);
  });

  it('an own icon and a game picture picked on another change of the same row: one warning, on the later change', () => {
    const scout = { IconAtlas: 'UNIT_ATLAS_1', PortraitIndex: 5 };
    for (const order of ['picture first', 'icon first'] as const) {
      const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
      const icon = change('unit', 'UNIT_WARRIOR', { icon: add(p, 'i') }, 'Warrior icon');
      const picture = change('unit', 'UNIT_WARRIOR', {}, 'Warrior picture');
      picture.columns = { ...scout };
      p.components.push(...(order === 'picture first' ? [picture, icon] : [icon, picture]));
      const later = order === 'picture first' ? icon : picture;
      const warnings = validateProject(p).filter((i) => i.severity === 'warning' && [icon.id, picture.id].includes(i.componentId ?? '') && /earlier change/.test(i.message));
      expect(warnings.map((i) => [i.componentId, i.field]), order).toEqual([[later.id, later === icon ? 'assets.icon' : 'gamePicture']]);
      expect(validateProject(p).filter((i) => /both change/.test(i.message)), order).toEqual([]);
    }
  });

  it('a leader’s picker is its Portrait, and each area says where its icon shows', () => {
    const image = (area: TweakTarget) => allSlots(areaLayout(area, 'change')!).find((s) => s.t === 'image' && s.place === 'icon') as { label: string; hint?: string };
    expect(image('leader').label).toBe('Portrait');
    expect(image('leader').hint).toContain('diplomacy list');
    expect(image('unit').label).toBe('Icon');
    expect(image('unit').hint).not.toContain('portrait');
    expect(image('build').hint).toContain('worker’s button');
  });

  it('a new unit based on the Caravan gets its own art definitions with its icon; one based on the Warrior gets none', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    const trader = newUnit('Trader');
    trader.row = { ...trader.row, new: 'UNIT_CARAVAN' };
    trader.assets = { icon: add(p, 't') };
    const club = newUnit('Club');
    club.row = { ...club.row, new: 'UNIT_WARRIOR' };
    club.assets = { icon: add(p, 'c') };
    p.components.push(trader, club);
    const state = projectDatabaseState(p);
    expect(state.errors).toEqual([]);
    const tables = state.tables as Tables;
    const defs = tables.ArtDefine_UnitInfos!.added!;
    expect(defs.map((r) => [r.Type, r.IconAtlas, String(r.PortraitIndex)])).toEqual([
      ['ART_DEF_UNIT_IC_TRADER', 'ATLAS_UNIT_IC_TRADER', '0'],
      ['ART_DEF_UNIT_IC_TRADER_POSTMODERN', 'ATLAS_UNIT_IC_TRADER', '0'],
    ]);
    expect(tables.ArtDefine_UnitInfoMemberInfos!.added!.length).toBe(6);
    expect(tables.ArtDefine_StrategicView!.added!.map((r) => r.StrategicViewType)).toEqual(['ART_DEF_UNIT_IC_TRADER']);
    const units = tables.Units!.added!;
    expect(units.find((u) => u.Type === 'UNIT_IC_TRADER')!.UnitArtInfo).toBe('ART_DEF_UNIT_IC_TRADER');
    expect(units.find((u) => u.Type === 'UNIT_IC_CLUB')!.UnitArtInfo).toBe('ART_DEF_UNIT__WARRIOR');
  });
});
