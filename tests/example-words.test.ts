/**
 * The two examples' words: every text they give the game in its nine other languages, with the English's numbers, icons
 * and line breaks; names, cities and places the game does not have; and canes that are their own, whatever another mod
 * does to Sugar.
 */

import { describe, expect, it } from 'vitest';
import { EXAMPLE_PROJECTS } from '../src/core/examples';
import { EXAMPLE_WORDS } from '../src/core/exampleWords';
import { generateMod } from '../src/core/generate';
import { GAME_LANGUAGES, markupDifferences, samePlaceholders, translationOf } from '../src/core/languages';
import { exportTableRows } from './support/civ5dbReal';
import { applyUpdateFiles, freshRealDb, modUpdateFiles } from './support/civ5dbState';

const project = (slug: string) => EXAMPLE_PROJECTS.find((e) => e.slug === slug)!.build();
const LATIN = ['fr_FR', 'de_DE', 'es_ES', 'it_IT', 'pl_PL'];

/** Every text an example writes, with its item's translation of it. */
function texts(slug: string) {
  const p = project(slug);
  return generateMod(p).writtenTexts!.filter((w) => w.key && !w.derived).map((w) => ({ ...w, translation: translationOf(p.components.find((c) => c.id === w.owner)?.translations, w.key!) }));
}

describe('the examples’ words', () => {
  it('come in every language of the game', () => {
    expect(EXAMPLE_WORDS.map((w) => w.code)).toEqual(GAME_LANGUAGES.map((l) => l.code));
  });

  for (const { slug } of EXAMPLE_PROJECTS) {
    it(`${slug}: every text is translated, and the English is left only where a place has the same name`, () => {
      const same = new Set<string>();
      for (const t of texts(slug)) {
        for (const { code } of GAME_LANGUAGES) {
          const words = t.translation?.words[code];
          expect(words?.trim(), `${t.key} ${code}`).toBeTruthy();
          if (words === t.text) {
            expect(LATIN, `${t.key} ${code}`).toContain(code);
            same.add(words);
          }
        }
      }
      const places = ['Rovaniemi', 'Korvatunturi', 'Drøbak', 'Christkindl', 'Seiffen', 'Himmelpfort', 'Savukoski', 'Uummannaq', 'Lauscha', 'Longyearbyen', 'Dimmuborgir', 'Santa Claussville', 'Kautokeino'];
      expect([...same].sort()).toEqual(slug === 'north-pole' ? places.sort() : []);
    });

    it(`${slug}: every translation has the English’s numbers, icons, values and line breaks`, () => {
      const wrong: string[] = [];
      for (const t of texts(slug)) {
        const numbers = t.text.match(/\d+/g) ?? [];
        for (const { code } of GAME_LANGUAGES) {
          const words = t.translation!.words[code]!;
          for (const n of new Set(numbers)) if ((words.match(new RegExp(`(?<!\\d)${n}(?!\\d)`, 'g')) ?? []).length !== numbers.filter((m) => m === n).length) wrong.push(`${t.key} ${code}: ${n}`);
          for (const d of markupDifferences(t.text, words)) wrong.push(`${t.key} ${code}: ${d}`);
          if (!samePlaceholders(t.text, words)) wrong.push(`${t.key} ${code}: values`);
        }
      }
      expect(wrong).toEqual([]);
    });
  }

  it('give a name its gender wherever the language has one', () => {
    for (const slug of ['north-pole', 'candy-canes']) {
      for (const t of texts(slug).filter((x) => /^TXT_KEY_(CIVILIZATION_\{ITEM\}_(SHORT_)?DESC|LEADER_\{LEADER\}|(UNIT|BUILDING|RESOURCE|PROMOTION)_\{ITEM\})$/.test(x.key!))) {
        expect(Object.keys(t.translation!.gender ?? {}).sort(), t.key).toEqual(GAME_LANGUAGES.filter((l) => l.gender).map((l) => l.code).sort());
      }
    }
  });

  it('name no city of the game', () => {
    const p = project('north-pole');
    const own = (p.components[0]!.lists!.Civilization_CityNames!.added ?? []).map((r) => String(r.CityName));
    expect(new Set(own).size).toBe(26);
    const key = (name: string) => name.normalize('NFD').replace(/[^a-z]/gi, '').toUpperCase();
    const taken = new Set([...exportTableRows('Civilization_CityNames'), ...exportTableRows('MinorCivilization_CityNames')].flat().map((k) => key(k.replace(/^TXT_KEY_(CITY_NAME|CITYSTATE)_/, ''))));
    expect(taken.has('PALMYRA')).toBe(true);
    expect(own.filter((c) => taken.has(key(c)))).toEqual([]);
  });

  it('are in plain marks in English: the game’s own font has no curly ones', () => {
    for (const { slug } of EXAMPLE_PROJECTS) {
      const p = project(slug);
      const english = [p.properties.teaser, p.properties.description, ...texts(slug).map((t) => t.text)];
      expect(english.filter((t) => /[‘’“”]/.test(t))).toEqual([]);
    }
  });

  it('put no “The” in the long name: the game’s sentences write “the” before it', () => {
    expect(project('north-pole').components[0]!.texts.Description).toBe('North Pole');
  });
});

describe('Candy Canes beside a mod that changes Sugar', () => {
  const type = 'RESOURCE_XMAS_CANDY_CANES';
  const LISTS = ['Resource_TerrainBooleans', 'Resource_FeatureBooleans', 'Resource_FeatureTerrainBooleans', 'Resource_YieldChanges', 'Resource_QuantityTypes', 'Resource_Flavors', 'Improvement_ResourceTypes', 'Improvement_ResourceType_Yields'];
  const canes = (before: string) => {
    const db = freshRealDb();
    db.exec(before);
    expect(applyUpdateFiles(db, modUpdateFiles(project('candy-canes')))).toEqual([]);
    const all = (sql: string) => db.prepare(sql).all(type).map((r) => JSON.stringify(r)).sort();
    return [
      all('SELECT Hills, Flatlands, NoRiverSide, MinAreaSize, MinLatitude, MaxLatitude, Happiness, TechReveal, TechCityTrade, ResourceClassType, OnlyMinorCivs, CivilizationType, PolicyReveal, TechObsolete FROM Resources WHERE Type = ?'),
      ...LISTS.map((t) => all(`SELECT * FROM ${t} WHERE ResourceType = ?`)),
    ];
  };

  it('stay as they are', () => {
    const alone = canes('');
    expect(alone.map((rows) => rows.length)).toEqual([1, 2, 0, 0, 2, 0, 1, 1, 1]);
    const beside = canes(`
      UPDATE Resources SET Hills = 1, Flatlands = 0, MinLatitude = 10, MaxLatitude = 30, Happiness = 9, TechReveal = 'TECH_SAILING', OnlyMinorCivs = 1, CivilizationType = 'CIVILIZATION_ROME', PolicyReveal = 'POLICY_LIBERTY', TechObsolete = 'TECH_FLIGHT' WHERE Type = 'RESOURCE_SUGAR';
      INSERT INTO Resource_TerrainBooleans (ResourceType, TerrainType) VALUES ('RESOURCE_SUGAR', 'TERRAIN_GRASS');
      INSERT INTO Resource_FeatureBooleans (ResourceType, FeatureType) VALUES ('RESOURCE_SUGAR', 'FEATURE_JUNGLE');
      INSERT INTO Resource_FeatureTerrainBooleans (ResourceType, TerrainType) VALUES ('RESOURCE_SUGAR', 'TERRAIN_TUNDRA');
      INSERT INTO Resource_YieldChanges (ResourceType, YieldType, Yield) VALUES ('RESOURCE_SUGAR', 'YIELD_CULTURE', 3);
      INSERT INTO Resource_QuantityTypes (ResourceType, Quantity) VALUES ('RESOURCE_SUGAR', 4);
      UPDATE Resource_Flavors SET Flavor = 40 WHERE ResourceType = 'RESOURCE_SUGAR';
      UPDATE Improvement_ResourceTypes SET ImprovementType = 'IMPROVEMENT_CAMP' WHERE ResourceType = 'RESOURCE_SUGAR';
      UPDATE Improvement_ResourceType_Yields SET Yield = 5 WHERE ResourceType = 'RESOURCE_SUGAR';`);
    expect(beside).toEqual(alone);
  });
});
