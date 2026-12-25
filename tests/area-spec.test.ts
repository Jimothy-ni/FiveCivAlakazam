/**
 * One declarative spec per area: every new kind and every change area has one, gathered from the
 * registries that own each part, and the parts agree with what the app writes.
 */
import { describe, expect, it } from 'vitest';
import { areaAssets, areaSpec, areaTexts } from '../src/core/schema/areas';
import { DB_TABLE_COLUMNS } from '../src/core/schema/civ5db.generated';
import { knownTableColumns } from '../src/core/schema/catalog';
import { COMPONENT_KINDS } from '../src/core/registry';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { allSettings } from '../src/core/settings';
import type { NewKind } from '../src/core/types';
import { OTHER_MOD_TABLE_KINDS } from '../src/core/otherMods';

const NEW = COMPONENT_KINDS.filter((k): k is NewKind => k !== 'tweak');

describe('area specs', () => {
  it('every new kind and every change area has one, with its table (the global rules have none)', () => {
    // A kind whose rows go to another mod's table has none of the game's.
    for (const k of NEW) expect(!!areaSpec(k, 'new').table, k).toBe(!OTHER_MOD_TABLE_KINDS.has(k));
    for (const t of TWEAK_TARGETS) expect(!!areaSpec(t.target, 'existing').table, t.target).toBe(t.target !== 'defines');
  });

  it('a new item and a change of the same area edit the same table', () => {
    for (const t of TWEAK_TARGETS) {
      if (!(NEW as string[]).includes(t.target)) continue;
      expect(areaSpec(t.target as NewKind, 'new').table, t.target).toBe(areaSpec(t.target, 'existing').table);
    }
  });

  it('its columns are the boxes the settings index lists for it', () => {
    for (const k of NEW) {
      if (k === 'civilization') continue; // its boxes are its ability's (Traits) and its leader's, in the index
      const spec = areaSpec(k, 'new');
      const boxes = allSettings().filter((s) => s.owner === k && s.column && s.table === spec.table && s.record === 'columns').map((s) => s.column!);
      expect(boxes.filter((c) => !spec.columns.includes(c)), k).toEqual([]);
      // Its texts and images are settings of their own records, exactly the spec's.
      const texts = allSettings().filter((s) => s.owner === k && s.record === 'texts').map((s) => s.column!);
      expect(texts.sort(), `${k} texts`).toEqual(spec.texts.map((t) => t.column).sort());
      const media = new Set(allSettings().filter((s) => s.owner === k && s.record === 'assets').map((s) => s.key));
      expect([...media].sort(), `${k} media`).toEqual([...spec.assets, ...spec.recordings].map((a) => a.place).sort());
    }
    for (const t of TWEAK_TARGETS) {
      const spec = areaSpec(t.target, 'existing');
      const boxes = allSettings().filter((s) => s.owner === `tweak:${t.target}` && s.column && s.record === 'columns').map((s) => s.column!);
      expect(boxes.filter((c) => !spec.columns.includes(c)), t.target).toEqual([]);
    }
  });

  it('its texts are by the column the game reads them from; a change\'s are its name, help and other text columns', () => {
    // A unit's extra tooltip line is a text of its own.
    expect(areaTexts('unit', 'new').map((t) => t.column)).toEqual(['Help', 'Strategy', 'Requirements', 'Civilopedia']);
    expect(areaTexts('belief', 'new').map((t) => t.column)).toEqual(['Description']);
    // A city-state has no Help column, a promotion no Civilopedia (MinorCivilizations, UnitPromotions).
    expect(areaTexts('cityState', 'new').map((t) => t.column)).toEqual(['Civilopedia', 'Adjective']);
    expect(areaTexts('promotion', 'new').map((t) => t.column)).toEqual(['Help']);
    expect(areaSpec('belief', 'new').assets).toEqual([]);
    expect(areaTexts('belief', 'existing').map((t) => [t.column, t.role])).toEqual([
      ['ShortDescription', 'name'],
      ['Description', 'help'],
    ]);
    expect(areaTexts('defines', 'existing')).toEqual([]);
    expect(areaSpec('civilization', 'new').assets.map((a) => a.place)).toEqual(['icon', 'alphaIcon', 'dawnOfMan', 'map']);
    // A change's own icons (areas.ts changeIcons), then its pictures.
    expect(areaSpec('unit', 'existing').assets.map((a) => [a.place, a.column])).toEqual([['icon', 'IconAtlas'], ['flag', 'UnitFlagAtlas']]);
    // A wonder's picture: a new building's, and a change to a game building's.
    expect(areaSpec('building', 'new').assets).toEqual([{ place: 'icon', column: 'IconAtlas' }, { place: 'wonderSplash', column: 'WonderSplashImage' }]);
    expect(areaSpec('building', 'existing').assets.map((a) => [a.place, a.column])).toEqual([['icon', 'IconAtlas'], ['wonderSplash', 'WonderSplashImage']]);
  });

  it('what a new one copies, its lists and its own parts', () => {
    expect(areaSpec('unit', 'new').copies).toContain('Unit_FreePromotions');
    expect(areaSpec('unit', 'existing').copies).toEqual([]);
    expect(areaSpec('improvement', 'new').ext).toContain('builderUnits');
    expect(areaSpec('unit', 'new').lists.map((l) => l.table)).toContain('Unit_FreePromotions');
  });

  it('every text and image of every area is a real column of its table (one source with the editors)', () => {
    const cols = (t: string | undefined) => new Set(t ? (DB_TABLE_COLUMNS[t] ?? knownTableColumns(t) ?? []) : []);
    const missing: string[] = [];
    for (const k of NEW) {
      const table = areaSpec(k, 'new').table;
      for (const t of areaTexts(k, 'new')) if (!cols(table).has(t.via ?? t.column)) missing.push(`${k} text ${t.column}`);
      for (const a of areaAssets(k, 'new')) if (!cols(table).has(a.column)) missing.push(`${k} image ${a.place}`);
    }
    for (const t of TWEAK_TARGETS) {
      if (t.target === 'defines') continue;
      for (const x of areaTexts(t.target, 'existing')) if (!cols(t.table).has(x.column)) missing.push(`change ${t.target} text ${x.column}`);
    }
    expect(missing).toEqual([]);
  });
});
