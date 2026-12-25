/**
 * The projects behind the golden outputs (tests/golden/*.txt): fixed names, so
 * the generated files are deterministic. Shared by tests/golden.test.ts and the
 * database-state baselines (tests/db-state-baselines.test.ts).
 */

import { newCivilization, newUnit, newBuilding, newTechnology, newEra, newTweak } from '../../src/core/factory';
import type { ModProject } from '../../src/core/types';
import { keyedYieldEdit, namesEdit, pickEdit, yieldEdit } from './lists';
import { withText } from '../../src/core/types';
import { markedProject } from './ownFiles';

/** A representative full civ project (fixed names → deterministic output). */
export function fullProject(): ModProject {
  const project = markedProject('Rise of Atlantis', 'Tester');
  const civ = newCivilization('Atlantis');
  civ.texts = withText(civ.texts, 'Adjective', 'Atlantean');
  civ.ext.leader.name = 'Queen Keto';
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis', 'Poseidonis']) };
  civ.lists = { ...civ.lists, Civilization_SpyNames: namesEdit('SpyName', ['Nereus']) };
  civ.ext.ability = { name: 'Children of the Sea', texts: { Description: 'Bonuses at sea.' }, columns: { WonderProductionModifier: 20 }, assets: {} };
  const unit = newUnit('Wave Rider');
  unit.row = { ...unit.row, new: 'UNIT_TRIREME' };
  unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
  unit.columns = { ...unit.columns, Combat: 12 };
  unit.lists = { ...unit.lists, Unit_YieldFromKills: yieldEdit({ YIELD_SCIENCE: 5 }) };
  const building = newBuilding('Grand Aquarium');
  building.ext.availability = { mode: 'wonder' };
  building.lists = { ...building.lists, Building_YieldChanges: yieldEdit({ YIELD_CULTURE: 3 }) };
  building.lists = { ...building.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_FISH', yieldType: 'YIELD_CULTURE', amount: 2 }]) };
  const tech = newTechnology('Hydrodynamics');
  tech.lists = { ...tech.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_SAILING']) };
  const era = newEra('Mythic Era');
  project.components.push(civ, unit, building, tech, era);
  return project;
}

/** A tweak-only mod (no new content, just edits to base-game rows). */
export function tweakProject(): ModProject {
  const project = markedProject('Rebalance Pack', 'Tester');
  const warriors = newTweak('Stronger Warriors');
  warriors.area = 'unit';
  warriors.row = { existing: 'UNIT_WARRIOR' };
  warriors.columns = { Combat: 9 };
  const library = newTweak('Cheaper Libraries');
  library.area = 'building';
  library.row = { existing: 'BUILDING_LIBRARY' };
  library.columns = { Cost: 60 };
  library.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 3 }] } };
  // Exercises the keyed-yield families (resource × 2 rows, specialist) through
  // the shared kernel: one section comment then a delete-then-insert per row.
  const bank = newTweak('Richer Banks');
  bank.area = 'building';
  bank.row = { existing: 'BUILDING_BANK' };
  bank.lists = {
    Building_ResourceYieldChanges: {
      added: [
        { ResourceType: 'RESOURCE_WHEAT', YieldType: 'YIELD_GOLD', Yield: 2 },
        { ResourceType: 'RESOURCE_IRON', YieldType: 'YIELD_GOLD', Yield: 1 },
      ],
    },
    Building_SpecialistYieldChanges: { added: [{ SpecialistType: 'SPECIALIST_MERCHANT', YieldType: 'YIELD_GOLD', Yield: 3 }] },
  };
  project.components.push(warriors, library, bank);
  return project;
}
