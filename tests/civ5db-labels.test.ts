/**
 * Display labels in the generated catalogues. The export has no localisation
 * table, so labels come from type names plus hand-written fixups in
 * tools/generate-civ5db.mjs; these tests catch the rule's known failure modes
 * (title-cased Roman numerals, short tags for natural wonders, names Brave New
 * World changed) coming back.
 */

import { describe, expect, it } from 'vitest';
import {
  DB_BELIEFS,
  DB_ACTION_BUTTONS,
  DB_BUILDING_CLASSES,
  DB_BUILDINGS,
  DB_BUILDS,
  DB_CIVILIZATIONS,
  DB_FEATURES,
  DB_FLAVORS,
  DB_IMPROVEMENTS,
  DB_OTHER_NAMES,
  DB_POLICIES,
  DB_PROMOTIONS,
  DB_RELIGIONS,
  DB_RESOURCES,
  DB_TRAITS,
  DB_UNITS,
} from '../src/core/schema/civ5db.generated';

const ALL: { type: string; label: string }[] = [
  ...DB_UNITS, ...DB_BUILDINGS, ...DB_PROMOTIONS, ...DB_CIVILIZATIONS, ...DB_POLICIES, ...DB_BELIEFS,
  ...DB_RESOURCES, ...DB_IMPROVEMENTS, ...DB_FEATURES, ...DB_FLAVORS, ...DB_TRAITS,
];

const labelOf = (type: string) => ALL.find((r) => r.type === type)?.label;

describe('generated labels', () => {
  it('write Roman-numeral ranks in capitals, never "Ii", "Iii" or "Iv"', () => {
    const bad = ALL.filter((r) => /\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix)$/.test(r.label));
    expect(bad.map((r) => `${r.type} = ${r.label}`)).toEqual([]);
    expect(labelOf('PROMOTION_MEDIC_II')).toBe('Medic II');
    expect(labelOf('PROMOTION_DRILL_2')).toBe('Drill II');
  });

  it('give every natural wonder its in-game name', () => {
    const wonders = Object.fromEntries(DB_FEATURES.filter((f) => f.naturalWonder).map((f) => [f.type, f.label]));
    expect(wonders).toEqual({
      FEATURE_CRATER: 'Barringer Crater',
      FEATURE_FUJI: 'Mt. Fuji',
      FEATURE_MESA: 'Grand Mesa',
      FEATURE_REEF: 'Great Barrier Reef',
      FEATURE_VOLCANO: 'Krakatoa',
      FEATURE_GIBRALTAR: 'Rock of Gibraltar',
      FEATURE_GEYSER: 'Old Faithful',
      FEATURE_FOUNTAIN_YOUTH: 'Fountain of Youth',
      FEATURE_POTOSI: 'Cerro de Potosi',
      FEATURE_EL_DORADO: 'El Dorado',
      FEATURE_SRI_PADA: 'Sri Pada',
      FEATURE_MT_SINAI: 'Mt. Sinai',
      FEATURE_MT_KAILASH: 'Mt. Kailash',
      FEATURE_ULURU: 'Uluru',
      FEATURE_LAKE_VICTORIA: 'Lake Victoria',
      FEATURE_KILIMANJARO: 'Mt. Kilimanjaro',
      FEATURE_SOLOMONS_MINES: "King Solomon’s Mines",
    });
  });

  it('use the names Brave New World shows, not the older type names', () => {
    expect(labelOf('BUILDING_THEATRE')).toBe('Zoo');
    expect(labelOf('BUILDING_NATIONAL_TREASURY')).toBe('East India Company');
    expect(labelOf('BUILDING_TOURIST_CENTER')).toBe('National Visitor Center');
    expect(labelOf('UNIT_PROPHET')).toBe('Great Prophet');
    expect(labelOf('BELIEF_FORMAL_LITURGY')).toBe('Religious Idols');
    expect(labelOf('POLICY_ARSENAL_DEMOCRACY')).toBe('Arsenal of Democracy');
    expect(labelOf('CIVILIZATION_MONGOL')).toBe('Mongolia');
  });

  it('are the English names the game shows, where the words of the Type say another', () => {
    const shown = new Map([...ALL, ...DB_RELIGIONS, ...DB_BUILDING_CLASSES].map((r) => [r.type, r.label]));
    for (const [type, name] of Object.entries({
      RELIGION_CHRISTIANITY: 'Catholicism', RELIGION_ORTHODOXY: 'Eastern Orthodoxy', BUILDING_WATERMILL: 'Water Mill', BUILDINGCLASS_WATERMILL: 'Water Mill',
      BUILDING_INTELLIGENCE_AGENCY: 'National Intelligence Agency', BUILDINGCLASS_INTELLIGENCE_AGENCY: 'National Intelligence Agency',
      BUILDING_GLOBE_THEATER: 'Globe Theatre', BUILDINGCLASS_GLOBE_THEATER: 'Globe Theatre', IMPROVEMENT_WELL: 'Oil Well', IMPROVEMENT_BARBARIAN_CAMP: 'Encampment',
      IMPROVEMENT_LUMBERMILL: 'Lumber Mill', PROMOTION_NATIONALISM: 'Patriotic War', PROMOTION_ANTI_MOUNTED_I: 'Bonus vs Mounted (50)', PROMOTION_GREAT_GENERAL: 'Leadership',
      UNIT_KOREAN_HWACHA: 'Hwach’a',
    })) expect(shown.get(type), type).toBe(name);
    // A worker's action and its button are named after the improvement they make.
    for (const rows of [DB_BUILDS, DB_ACTION_BUTTONS]) {
      expect(rows.find((b) => b.type === 'BUILD_WELL')?.label).toBe('Oil Well');
      expect(rows.find((b) => b.type === 'BUILD_LUMBERMILL')?.label).toBe('Lumber Mill');
    }
  });

  it('keep, for a search, the name the label is not', () => {
    expect(DB_OTHER_NAMES.RELIGION_CHRISTIANITY).toBe('Christianity');
    expect(DB_OTHER_NAMES.BUILDING_NATIONAL_TREASURY).toBe('National Treasury');
    expect(DB_OTHER_NAMES.UNITCOMBAT_RECON).toBe('Recon Units');
  });

  it('are unique within each catalogue: two choices of one name cannot be told apart', () => {
    for (const catalogue of [DB_UNITS, DB_BUILDINGS, DB_PROMOTIONS, DB_CIVILIZATIONS, DB_POLICIES, DB_BELIEFS,
      DB_RESOURCES, DB_IMPROVEMENTS, DB_FEATURES, DB_FLAVORS, DB_TRAITS]) {
      const seen = new Set<string>();
      for (const r of catalogue) {
        if (seen.has(r.label)) throw new Error(`duplicate label ${r.label} (${r.type})`);
        seen.add(r.label);
      }
    }
  });
});
