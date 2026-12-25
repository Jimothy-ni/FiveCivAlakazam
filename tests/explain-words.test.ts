/**
 * "What this mod does" in the beginner's words: the
 * lines with in-game names (names keep
 * their own capitals), plurals, and the technical side kept apart for the
 * "Technical details" fold.
 */

import { describe, expect, it } from 'vitest';
import { generateMod } from '../src/core/generate';
import { newBuilding, newCivilization, newProject, newResource, newTweak, newUnit } from '../src/core/factory';
import { groupGeneration } from '../src/core/preview';
import type { ModComponent, ModProject } from '../src/core/types';
import { flavourEdit, freeUnitsEdit, namesEdit, weightEdit } from './support/lists';

function testland(): ModProject {
  const p = newProject('Testland Mod', 'T');
  const civ = newCivilization('Testland');
  civ.ext.leader.name = 'King Bob';
  civ.ext.ability.name = 'Bob’s Luck';
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Bobton']) };
  civ.lists = { ...civ.lists, Civilization_SpyNames: namesEdit('SpyName', []) };
  civ.ext.borrowArtFromCiv = 'CIVILIZATION_ENGLAND';
  civ.lists = { ...civ.lists, Leader_Flavors: flavourEdit({ FLAVOR_OFFENSE: 10 }) };
  civ.ext.leader.columns = { ...civ.ext.leader.columns, Boldness: 10 };
  civ.lists = { ...civ.lists, Leader_MajorCivApproachBiases: weightEdit('MajorCivApproachType', { MAJOR_CIV_APPROACH_WAR: 9 }) };
  const spirit = newBuilding('Testland Spirit');
  spirit.ext.availability = { mode: 'freeOnly' };
  civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: 'BUILDING_TL_TESTLAND_SPIRIT' };
  const unit = newUnit('Testland Blade');
  unit.row = { ...unit.row, new: 'UNIT_SWORDSMAN' };
  unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
  const wonder = newBuilding('Big Stones');
  wonder.row = { ...wonder.row, new: 'BUILDING_STONEHENGE' };
  wonder.ext.availability = { mode: 'wonder' };
  wonder.lists = { ...wonder.lists, Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_GREAT_SCIENTIST', count: 1 }]) };
  const library = newBuilding('Reading Room');
  library.row = { ...library.row, new: 'BUILDING_LIBRARY' };
  library.ext.availability = { mode: 'everyone' };
  const res = newResource('Gems');
  res.columns = { ...res.columns, ResourceClassType: 'RESOURCECLASS_LUXURY' };
  const tweak = newTweak('Stronger Warriors');
  tweak.area = 'unit';
  tweak.row = { existing: 'UNIT_WARRIOR' };
  tweak.columns = { Combat: 9 };
  p.components.push(civ, spirit, unit, wonder, library, res, tweak);
  p.properties.typePrefix = 'TL';
  return p;
}

const lines = (p: ModProject, title: string) => generateMod(p).explain.find((e) => e.title === title)!;

describe('explain lines in the game’s words', () => {
  const p = testland();

  it('a civilization: who leads it, its ability, its look, its icon, its AI', () => {
    const d = lines(p, 'Civilization: Testland').details;
    // Its leader's and ability's names are its words, said once, by their boxes' words.
    expect(d).toContain('Adds a civilization, with its leader and its unique ability. Civilization name: Testland.');
    expect(d).toContain('Its words: Leader name “King Bob”; Ability name “Bob’s Luck”.');
    expect(d[1]).toMatch(/^1 city name, no spy names of its own \(its spies are called “Agent”\) and two colours\./);
    expect(d).toContain("Looks like England (Elizabeth’s diplomacy scene).");
    expect(d).toContain('Free building in every city: Testland Spirit, wherever it could be built.');
    expect(d).toContain('Made from its name: full name Testland Empire; adjective Testland.');
    expect(d).toContain('How a computer player plays it: Boldness 10, the rest normal.');
    // Its leader's goals and attitudes are lists since format 8, worded as lists are.
    expect(d).toContain('What it focuses on: Offence 5 → 10.');
    expect(d).toContain('Attitude towards other civilizations: War 5 → 9.');
  });

  it('a civilization whose AI is untouched is "normal in every way"', () => {
    const q = newProject('Q', 'T');
    q.components.push(newCivilization('Plain'));
    expect(lines(q, 'Civilization: Plain').details).toContain('How a computer player plays it: normal in every way.');
  });

  it('units, buildings, resources and changes name what they are based on, replace, give and change', () => {
    expect(lines(p, 'Unit: Testland Blade').details).toContain('Unique to Testland: replaces the Swordsman.');
    const wonder = lines(p, 'Building: Big Stones').details;
    expect(wonder[0]).toBe('Based on Stonehenge: it starts with what Stonehenge has.');
    // Its free units are a list since format 8, worded as every list is.
    expect(wonder).toContain('Free units when finished: 1 Great Scientist.');
    expect(lines(p, 'Building: Reading Room').details).toContain('Every civilization can build it.');
    expect(lines(p, 'Building: Testland Spirit').details).toContain('Nobody can build it: it is only given free, by a unique ability, a policy or another building.');
    expect(lines(p, 'Resource: Gems').details).toContain('Kind of resource: Luxury.');
    expect(lines(p, 'Change to the game: Stronger Warriors').details[0]).toBe('Changes the Warrior for every player.');
  });

  it('says every effect an item still has from its base, once one of its own is set too', () => {
    const said = (c: ModComponent, name: string) => lines({ ...newProject('M', 'T', { typePrefix: 'M' }), components: [c] }, name).details.filter((d) => d.startsWith('Still has from'));
    const science = 'Still has from the Library: Yield for every few citizens: +1 Science for every 2 citizens.';
    const bakery = newBuilding('Bakery');
    expect(said(bakery, 'Building: Bakery')).toEqual([science]);
    bakery.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 2 }] } };
    expect(said(bakery, 'Building: Bakery')).toEqual([science]);
    // Taken away, changed, or started with no copied effects: nothing is left to say.
    const without = { ...bakery, lists: { Building_YieldChangesPerPop: { removed: [{ YieldType: 'YIELD_SCIENCE' }] } } };
    expect(said(without, 'Building: Bakery')).toEqual([]);
    const changed = { ...bakery, lists: { Building_YieldChangesPerPop: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 100 }] } } };
    expect(said(changed, 'Building: Bakery')).toEqual([]);
    expect(said({ ...bakery, row: { ...bakery.row, noCopiedEffects: true } }, 'Building: Bakery')).toEqual([]);
    // Units too; a long list is counted, and named for its place in the editor.
    expect(said({ ...newUnit('Blade'), columns: { Combat: 16 } }, 'Unit: Blade')).toEqual(['Still has from the Swordsman: Upgrades to: Longswordsman; Needs a resource: 1 Iron.']);
    const delver = newUnit('Delver');
    delver.row = { new: 'UNIT_WORKER' };
    expect(said(delver, 'Unit: Delver')[0]).toMatch(/Road, Railroad, .*; and \d+ more, listed under “What it keeps from Worker” in its editor\.$/);
  });

  it('keeps database names, files and tables out of the words, in the technical lines', () => {
    const mod = generateMod(p);
    for (const e of mod.explain) {
      for (const d of e.details) expect(d, `${e.title}: ${d}`).not.toMatch(/\b[A-Z]{3,}_[A-Z_]+\b|\bSQL\b|\bXML\b|\.sql\b|\.xml\b/);
      expect(e.technical!.length, e.title).toBeGreaterThan(0);
    }
    const civ = mod.explain.find((e) => e.title === 'Civilization: Testland')!;
    expect(civ.technical!.join(' ')).toContain('CIVILIZATION_TL_TESTLAND');
    expect(civ.technical!.join(' ')).toContain('XML/Civ_Testland.xml');
    // The preview carries them to the fold.
    const group = groupGeneration(p, mod).components.find((g) => g.name === 'Testland')!;
    expect(group.technical).toEqual(civ.technical);
  });
});
