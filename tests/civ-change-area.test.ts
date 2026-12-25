/**
 * A change area for the game's own
 * civilizations (their names, city look, colours and every list a new
 * civilization has), a game Great Person's names, and lists whose order the
 * game reads ("Make it first"). The game's code: docs/reference/game-code/
 * civilization-starts.md (the starting kit, the Civilizations columns),
 * city-states.md Part 2 (city names: the first free one is taken) and
 * ability-and-improvement-lists.md (Unit_UniqueNames, Civilization_DisableTechs).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newCityState, newProject, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { loadProject } from '../src/core/migrate';
import { componentTypeName } from '../src/core/ids';
import { childTableSpec, orderWithFirst, OWN_NAME, rowsAfterList } from '../src/core/schema/childTables';
import { CIVILIZATION_COLOURS, tweakTargetInfo } from '../src/core/schema/tweaks';
import type { ModComponent, ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Catch-up', 'Test');
  p.components.push(...components);
  return p;
};
const change = (target: TweakTarget, targetType: string, patch: Partial<TweakComponent> = {}): TweakComponent => ({ ...newTweak(`${targetType} changes`), area: target, row: { existing: targetType }, ...patch });
const issuesOf = (p: ModProject, c: ModComponent) => validateProject(p).filter((i) => i.componentId === c.id);
const explainOf = (p: ModProject) => generateMod(p).explain.map((e) => e.details.join(' ')).join(' ');
const gameText = (p: ModProject) => generateMod(p).files.find((f) => f.path === 'XML/GameText.xml')!.content;

describe('changing a game civilization', () => {
  it('is an area over the 43 playable civilizations, with the lists a new civilization has', () => {
    const info = tweakTargetInfo('civilization');
    expect(info.table).toBe('Civilizations');
    expect(info.types.size).toBe(43);
    // The barbarians and the one civilization every city-state plays as are not offered.
    expect(info.types.has('CIVILIZATION_BARBARIAN')).toBe(false);
    expect(info.types.has('CIVILIZATION_MINOR')).toBe(false);
    const tables = info.childTables.map((t) => t.table);
    for (const t of ['Civilization_CityNames', 'Civilization_SpyNames', 'Civilization_FreeBuildingClasses', 'Civilization_FreeTechs', 'Civilization_FreeUnits', 'Civilization_DisableTechs', 'Civilization_UnitClassOverrides', 'Civilization_Religions']) {
      expect(tables).toContain(t);
    }
    // Its unique ability's and leader's lists stay in those areas.
    expect(tables.filter((t) => t.startsWith('Trait_') || t.startsWith('Leader_'))).toEqual([]);
    expect(tweakTargetInfo('trait').childTables.map((t) => t.table)).toEqual(expect.arrayContaining(['Trait_NoTrain', 'Trait_FreePromotionUnitCombats', 'Trait_Terrains']));
    // Not Trait_FreePromotions: the game never reads it (tests/trait-free-promotions.test.ts).
    expect(tweakTargetInfo('trait').childTables.map((t) => t.table)).not.toContain('Trait_FreePromotions');
    // The game civilization's kit is its own rows (no new-civilization start rows).
    expect(childTableSpec('Civilization_FreeUnits')!.kinds).toContain('tweak');
  });

  it('gives America a second Settler, locks a technology and names its capital first, on the real database', () => {
    const t = change('civilization', 'CIVILIZATION_AMERICA', {
      lists: {
        Civilization_FreeUnits: { added: [{ UnitClassType: 'UNITCLASS_SETTLER', Count: 2, UnitAIType: 'UNITAI_SETTLE' }] },
        Civilization_DisableTechs: { added: [{ TechType: 'TECH_SAILING' }] },
        Civilization_CityNames: { added: [{ CityName: 'Liberty' }], order: [{ CityName: 'Liberty' }] },
      },
    });
    const p = projectOf(t);
    expect(issuesOf(p, t).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(Civilizations|Civilization_.*)$/);
    expect(rows(db, "SELECT Count, UnitAIType FROM Civilization_FreeUnits WHERE CivilizationType = 'CIVILIZATION_AMERICA'")).toEqual([{ Count: 2, UnitAIType: 'UNITAI_SETTLE' }]);
    expect(rows(db, "SELECT TechType FROM Civilization_DisableTechs WHERE CivilizationType = 'CIVILIZATION_AMERICA'")).toEqual([{ TechType: 'TECH_SAILING' }]);
    // The game reads the names in the order written: every row is written again, the new one first.
    const names = rows(db, "SELECT CityName FROM Civilization_CityNames WHERE CivilizationType = 'CIVILIZATION_AMERICA' ORDER BY rowid").map((r) => String(r.CityName));
    expect(names).toHaveLength(59);
    expect(names[0]).toMatch(/^TXT_KEY_.*CITYNAME__1$/);
    expect(names[1]).toBe('TXT_KEY_CITY_NAME_WASHINGTON');
    expect(names[2]).toBe('TXT_KEY_CITY_NAME_NEW_YORK');
    // Other civilizations' names are untouched.
    expect(rows(db, "SELECT COUNT(*) AS n FROM Civilization_CityNames WHERE CivilizationType = 'CIVILIZATION_ENGLAND'")[0]!.n).toBeGreaterThan(30);
    db.close();
    expect(gameText(p)).toContain('<Text>Liberty</Text>');
    const words = explainOf(p);
    expect(words).toMatch(/City names, in this order \(the first is the capital’s name\): Liberty; Washington; New York/);
    expect(words).toMatch(/Units it starts with: Settler ×1 \(found cities\) → Settler ×2/);
    expect(words).toMatch(/and 54 more, as before/);
  });

  it('warns when a change breaks the start: no Palace, no Settler, a lock on what it starts with or needs', () => {
    const t = change('civilization', 'CIVILIZATION_AMERICA', {
      lists: {
        Civilization_FreeBuildingClasses: { removed: [{ BuildingClassType: 'BUILDINGCLASS_PALACE' }] },
        Civilization_FreeUnits: { removed: [{ UnitClassType: 'UNITCLASS_SETTLER' }] },
        Civilization_DisableTechs: { added: [{ TechType: 'TECH_AGRICULTURE' }, { TechType: 'TECH_GUNPOWDER' }] },
      },
    });
    const text = issuesOf(projectOf(t), t).map((i) => i.message).join('\n');
    expect(text).toMatch(/without the Palace it has no capital/);
    expect(text).toMatch(/would probably crash/);
    expect(text).toMatch(/without a Settler it cannot found a city/);
    expect(text).toMatch(/starts with Agriculture, so this does nothing/);
    // The Minuteman, America's own, needs Gunpowder.
    expect(text).toMatch(/Minuteman needs this technology, and B17 needs a technology that needs this one, so they could never be made/);
  });

  it('sets its city look as one set, refuses a mix, and words the colours it shares', () => {
    const look = change('civilization', 'CIVILIZATION_AMERICA', { columns: { ArtStyleType: 'ARTSTYLE_ASIAN', ArtStyleSuffix: '_ASIA', ArtStylePrefix: 'ASIAN' } });
    const p = projectOf(look);
    expect(issuesOf(p, look).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^Civilizations$/);
    expect(rows(db, "SELECT ArtStyleType, ArtStyleSuffix, ArtStylePrefix FROM Civilizations WHERE Type = 'CIVILIZATION_AMERICA'")).toEqual([{ ArtStyleType: 'ARTSTYLE_ASIAN', ArtStyleSuffix: '_ASIA', ArtStylePrefix: 'ASIAN' }]);
    db.close();
    expect(explainOf(p)).toMatch(/City look: European \(like England, France, Germany\) → Asian \(like China, Japan, India\)/);
    const mixed = change('civilization', 'CIVILIZATION_AMERICA', { columns: { ArtStyleSuffix: '_ASIA' } });
    expect(issuesOf(projectOf(mixed), mixed).some((i) => i.severity === 'error' && /is set to a mix/.test(i.message))).toBe(true);
    const english = CIVILIZATION_COLOURS.options.find((o) => o.label.startsWith('England'))!.value;
    const colour = change('civilization', 'CIVILIZATION_AMERICA', { columns: { DefaultPlayerColor: english } });
    expect(issuesOf(projectOf(colour), colour).map((i) => i.message).join(' ')).toMatch(/now has the colours of England/);
    const bad = change('civilization', 'CIVILIZATION_AMERICA', { columns: { DefaultPlayerColor: 'PLAYERCOLOR_NOPE' } });
    expect(issuesOf(projectOf(bad), bad).some((i) => i.severity === 'error' && i.field === 'DefaultPlayerColor')).toBe(true);
  });

  it('renames it, with its full name, adjective and Dawn of Man words as text of their own', () => {
    const t = change('civilization', 'CIVILIZATION_AMERICA', { texts: { ShortDescription: 'Columbia', Description: 'Columbian Republic', Adjective: 'Columbian' } });
    const p = projectOf(t);
    const sql = generateMod(p).files.find((f) => f.path.startsWith('SQL/Tweak_'))!.content;
    expect(sql).toMatch(/UPDATE Civilizations SET .*ShortDescription = 'TXT_KEY_/);
    expect(sql).toMatch(/Adjective = 'TXT_KEY_/);
    const text = gameText(p);
    expect(text).toContain('<Text>Columbia</Text>');
    expect(text).toContain('<Text>Columbian Republic</Text>');
  });

  it('a new city-state named like a game civilization’s city warns, and stops once this mod removes that city name', () => {
    const cs = newCityState('Boston');
    const warns = (p: ModProject) => issuesOf(p, cs).some((i) => /also a city name of the game’s America/.test(i.message));
    expect(warns(projectOf(cs))).toBe(true);
    const t = change('civilization', 'CIVILIZATION_AMERICA', { lists: { Civilization_CityNames: { removed: [{ CityName: 'TXT_KEY_CITY_NAME_BOSTON' }] } } });
    expect(warns(projectOf(cs, t))).toBe(false);
  });
});

describe('a game Great Person’s names', () => {
  it('adds a name with its Great Work to the Great Writer, on the real database', () => {
    const t = change('unit', 'UNIT_WRITER', { lists: { Unit_UniqueNames: { added: [{ UniqueName: 'Ada Lovelace', GreatWorkType: 'GREAT_WORK_ODYSSEY' }] } } });
    const p = projectOf(t);
    expect(issuesOf(p, t).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^Unit_UniqueNames$/);
    const added = rows(db, "SELECT UniqueName, GreatWorkType FROM Unit_UniqueNames WHERE UnitType = 'UNIT_WRITER' AND GreatWorkType = 'GREAT_WORK_ODYSSEY'");
    expect(added.length).toBeGreaterThanOrEqual(1);
    expect(added.some((r) => /^TXT_KEY_.*UNIQUENAME__1$/.test(String(r.UniqueName)))).toBe(true);
    db.close();
    expect(gameText(p)).toContain('<Text>Ada Lovelace</Text>');
  });

  it('shows the game’s names in words, and warns when every name with a Great Work is gone', () => {
    const spec = childTableSpec('Unit_UniqueNames')!;
    const kept = rowsAfterList(spec, 'UNIT_WRITER', {});
    expect(kept.length).toBe(70);
    expect(spec.describe!(kept[0]!, () => 'a work')).not.toMatch(/TXT_KEY/);
    const t = change('unit', 'UNIT_WRITER', { lists: { Unit_UniqueNames: { removed: kept.map((r) => ({ UniqueName: r.UniqueName! })) } } });
    expect(issuesOf(projectOf(t), t).map((i) => i.message).join(' ')).toMatch(/none of its names has one now/);
  });
});

describe('a list whose order the game reads', () => {
  it('puts an added name first on a new city-state, keeps the order through save and load, and writes it in that order', () => {
    const cs = newCityState('Atlantis');
    const spec = childTableSpec('MinorCivilization_CityNames')!;
    expect(spec.ordered).toBeDefined();
    const edit = { added: [{ CityName: 'Poseidonia' }] };
    const ends = rowsAfterList(spec, undefined, edit, { component: cs });
    expect(ends.map((r) => r.CityName)).toEqual([OWN_NAME, 'Poseidonia']);
    const order = orderWithFirst(spec, ends, { CityName: 'Poseidonia' });
    expect(order).toEqual([{ CityName: 'Poseidonia' }, { CityName: OWN_NAME }]);
    cs.lists = { MinorCivilization_CityNames: { ...edit, order } };
    const p = loadProject(JSON.parse(JSON.stringify(projectOf(cs))));
    const loaded = p.components[0]!;
    expect(loaded.lists?.MinorCivilization_CityNames?.order).toEqual(order);
    expect(rowsAfterList(spec, undefined, loaded.lists!.MinorCivilization_CityNames!, { component: loaded }).map((r) => r.CityName)).toEqual(['Poseidonia', OWN_NAME]);
    const db = runOnRealDb(p, /^(MinorCivilizations|MinorCivilization_.*)$/);
    const type = componentTypeName('cityState', cs, '');
    const keys = rows(db, 'SELECT CityName FROM MinorCivilization_CityNames WHERE MinorCivType = ? ORDER BY rowid', type).map((r) => String(r.CityName));
    expect(keys).toHaveLength(2);
    db.close();
    const text = gameText(p);
    // The first key written holds the capital's new name.
    expect(new RegExp(`<Row Tag="${keys[0]}">\\s*<Text>Poseidonia</Text>`).test(text)).toBe(true);
    expect(new RegExp(`<Row Tag="${keys[1]}">\\s*<Text>Atlantis</Text>`).test(text)).toBe(true);
  });

  it('puts a game city-state’s kept name after a new first one', () => {
    const t = change('cityState', 'MINOR_CIV_GENEVA', { lists: { MinorCivilization_CityNames: { added: [{ CityName: 'Genf' }], order: [{ CityName: 'Genf' }] } } });
    const p = projectOf(t);
    const db = runOnRealDb(p, /^(MinorCivilizations|MinorCivilization_.*)$/);
    const keys = rows(db, "SELECT CityName FROM MinorCivilization_CityNames WHERE MinorCivType = 'MINOR_CIV_GENEVA' ORDER BY rowid").map((r) => String(r.CityName));
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe('TXT_KEY_CITYSTATE_GENEVA');
    db.close();
  });

  it('an order on a list whose order does not matter is ignored', () => {
    const spec = childTableSpec('Civilization_SpyNames')!;
    expect(spec.ordered).toBeUndefined();
    const ends = rowsAfterList(spec, 'CIVILIZATION_AMERICA', { order: [{ SpyName: 'TXT_KEY_SPY_NAME_AMERICA_9' }] });
    expect(ends[0]!.SpyName).toBe('TXT_KEY_SPY_NAME_AMERICA_0');
  });
});

describe('several changes to one game row', () => {
  it('a later change keeps the rows an earlier change added, even when it writes the whole list again in a new order', () => {
    const more = change('civilization', 'CIVILIZATION_AMERICA', { name: 'More names', lists: { Civilization_CityNames: { added: [{ CityName: 'Springwell' }] } } });
    const first = change('civilization', 'CIVILIZATION_AMERICA', { name: 'Capital first', lists: { Civilization_CityNames: { added: [{ CityName: 'Liberty' }], order: [{ CityName: 'Liberty' }] } } });
    const p = projectOf(more, first);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(Civilizations|Civilization_.*)$/);
    const names = rows(db, "SELECT CityName FROM Civilization_CityNames WHERE CivilizationType = 'CIVILIZATION_AMERICA' ORDER BY rowid").map((r) => String(r.CityName));
    db.close();
    expect(names).toHaveLength(60);
    expect(names[0]).toMatch(/CAPITAL_FIRST_5CAM_CITYNAME__1$/);
    // Springwell, added by the earlier change, is written again with the key that change gave it.
    expect(names).toContain(names.find((n) => /MORE_NAMES_5CAM_CITYNAME__1$/.test(n)));
    expect(names.filter((n) => /MORE_NAMES_5CAM_CITYNAME__1$/.test(n))).toHaveLength(1);
    // Validation and the editor read the same chain: the later change keeps Springwell.
    const spec = childTableSpec('Civilization_CityNames')!;
    expect(rowsAfterList(spec, 'CIVILIZATION_AMERICA', first.lists!.Civilization_CityNames!, { component: first, project: p }).map((r) => r.CityName).slice(0, 2)).toEqual(['Liberty', 'TXT_KEY_CITY_NAME_WASHINGTON']);
    expect(rowsAfterList(spec, 'CIVILIZATION_AMERICA', first.lists!.Civilization_CityNames!, { component: first, project: p }).map((r) => r.CityName)).toContain('Springwell');
  });

  it('a later change can remove a name an earlier one added, by the key that one wrote', () => {
    const more = change('civilization', 'CIVILIZATION_AMERICA', { name: 'More names', lists: { Civilization_CityNames: { added: [{ CityName: 'Springwell' }] } } });
    const less = change('civilization', 'CIVILIZATION_AMERICA', { name: 'Fewer names', lists: { Civilization_CityNames: { removed: [{ CityName: 'Springwell' }] } } });
    const p = projectOf(more, less);
    expect(issuesOf(p, less).filter((i) => /nothing to remove/.test(i.message))).toEqual([]);
    const db = runOnRealDb(p, /^(Civilizations|Civilization_.*)$/);
    expect(rows(db, "SELECT COUNT(*) AS n FROM Civilization_CityNames WHERE CivilizationType = 'CIVILIZATION_AMERICA'")[0]!.n).toBe(58);
    db.close();
    // A name no city can take writes no text; one that stays does.
    expect(generateMod(p).files.map((f) => f.content).join('\n')).not.toContain('Springwell');
    const kept = projectOf(change('civilization', 'CIVILIZATION_AMERICA', { name: 'More names', lists: { Civilization_CityNames: { added: [{ CityName: 'Springwell' }] } } }), less);
    kept.components.reverse(); // removed first, then added again: it stays
    expect(gameText(kept)).toContain('Springwell');
  });

  it('a later change that adds the same name again writes its own text, and the earlier one none', () => {
    const more = change('civilization', 'CIVILIZATION_AMERICA', { name: 'More names', lists: { Civilization_CityNames: { added: [{ CityName: 'Springwell' }, { CityName: 'Shellbrook' }] } } });
    const again = change('civilization', 'CIVILIZATION_AMERICA', { name: 'Again', lists: { Civilization_CityNames: { added: [{ CityName: 'Springwell' }] } } });
    const p = projectOf(more, again);
    const text = gameText(p);
    expect(text).not.toMatch(/MORE_NAMES_5CAM_CITYNAME__1"/);
    expect(text).toMatch(/MORE_NAMES_5CAM_CITYNAME__2"/);
    expect(text).toMatch(/AGAIN_5CAM_CITYNAME__1"/);
    // And the database holds the later change's row only: the earlier one's (under its own key) is deleted.
    const db = runOnRealDb(p, /^(Civilizations|Civilization_.*)$/);
    const names = rows(db, "SELECT CityName FROM Civilization_CityNames WHERE CivilizationType = 'CIVILIZATION_AMERICA' AND CityName LIKE '%5CAM%'").map((r) => String(r.CityName));
    db.close();
    expect(names).toHaveLength(2);
    expect(names.filter((n) => /_AGAIN_5CAM_CITYNAME__1$/.test(n) || /_MORE_NAMES_5CAM_CITYNAME__2$/.test(n))).toHaveLength(2);
  });

  it('two changes to one city-state keep each other’s names, with the first made first', () => {
    const more = change('cityState', 'MINOR_CIV_GENEVA', { name: 'More names', lists: { MinorCivilization_CityNames: { added: [{ CityName: 'Carouge' }] } } });
    const first = change('cityState', 'MINOR_CIV_GENEVA', { name: 'Capital first', lists: { MinorCivilization_CityNames: { added: [{ CityName: 'Genf' }], order: [{ CityName: 'Genf' }] } } });
    const p = projectOf(more, first);
    const db = runOnRealDb(p, /^(MinorCivilizations|MinorCivilization_.*)$/);
    const keys = rows(db, "SELECT CityName FROM MinorCivilization_CityNames WHERE MinorCivType = 'MINOR_CIV_GENEVA' ORDER BY rowid").map((r) => String(r.CityName));
    db.close();
    expect(keys).toHaveLength(3);
    expect(keys[0]).toMatch(/CAPITAL_FIRST_5CAM_CITYNAME__1$/);
    expect(keys[1]).toBe('TXT_KEY_CITYSTATE_GENEVA');
    expect(keys[2]).toMatch(/MORE_NAMES_5CAM_CITYNAME__1$/);
  });
});

describe('facts the hints state, from the game’s data', () => {
  const csv = (table: string) => {
    const [head, ...lines] = readFileSync(join(__dirname, '..', 'docs/reference/civ5db', `${table}.csv`), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const cols = head!.split(',');
    return lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i]!, v])));
  };
  it('43 major civilizations, plus the barbarians and the one every city-state plays as; every one of them, and the city-states’, starts with Agriculture', () => {
    const civs = csv('Civilizations');
    expect(civs).toHaveLength(45);
    const majors = civs.filter((c) => c.Playable === '1').map((c) => c.Type);
    expect(majors).toHaveLength(43);
    expect(civs.filter((c) => c.Playable !== '1').map((c) => c.Type).sort()).toEqual(['CIVILIZATION_BARBARIAN', 'CIVILIZATION_MINOR']);
    const agriculture = new Set(csv('Civilization_FreeTechs').filter((r) => r.TechType === 'TECH_AGRICULTURE').map((r) => r.CivilizationType));
    for (const civ of [...majors, 'CIVILIZATION_MINOR']) expect(agriculture.has(civ!), civ).toBe(true);
    // The words that say so.
    expect(readFileSync(join(__dirname, '..', 'docs/reference/game-code/civilization-starts.md'), 'utf8')).toMatch(/all 43 major civilizations start with `TECH_AGRICULTURE`/);
    expect(tweakTargetInfo('civilization').types.size).toBe(majors.length);
  });
});

describe('the lock warning on a game civilization', () => {
  it('names its unique improvement: the Inca barring Construction cannot build the Terrace Farm', () => {
    const t = change('civilization', 'CIVILIZATION_INCA', { lists: { Civilization_DisableTechs: { added: [{ TechType: 'TECH_CONSTRUCTION' }] } } });
    expect(issuesOf(projectOf(t), t).map((i) => i.message).join(' ')).toMatch(/Terrace Farm needs this technology, so it could never be made/);
  });
});
