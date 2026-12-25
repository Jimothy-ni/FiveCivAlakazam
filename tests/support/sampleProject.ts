/**
 * A representative multi-component project used across the core test suites
 * (generation, modinfo, validation, build). Returns the project plus handles to
 * each component so individual tests can tweak one and re-generate.
 */

import { newCivilization, newUnit, newBuilding, newTechnology, newEra } from '../../src/core/factory';
import { markedProject } from './ownFiles';
import { namesEdit, pickEdit, yieldEdit } from './lists';
import { withText } from '../../src/core/types';

export function sampleProject() {
  const project = markedProject('Rise of Atlantis', 'Test Author');
  const civ = newCivilization('Atlantis');
  civ.texts = withText(civ.texts, 'Adjective', 'Atlantean');
  civ.ext.leader.name = 'Queen Keto';
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis', 'Poseidonis', 'Thera']) };
  civ.lists = { ...civ.lists, Civilization_SpyNames: namesEdit('SpyName', ['Nereus']) };
  civ.ext.ability = { name: 'Children of the Sea', texts: { Description: 'Stuff happens.' }, columns: { WonderProductionModifier: 20 }, assets: {} };
  const unit = newUnit('Wave Rider');
  unit.row = { ...unit.row, new: 'UNIT_TRIREME' };
  unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
  unit.columns = { ...unit.columns, Combat: 12 };
  const building = newBuilding('Grand Aquarium');
  building.ext.availability = { mode: 'wonder' };
  building.lists = { ...building.lists, Building_YieldChanges: yieldEdit({ YIELD_CULTURE: 3 }) };
  const tech = newTechnology('Hydrodynamics');
  tech.lists = { ...tech.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_SAILING']) };
  const era = newEra('Mythic Era');
  project.components.push(civ, unit, building, tech, era);
  return { project, civ, unit, building, tech, era };
}
