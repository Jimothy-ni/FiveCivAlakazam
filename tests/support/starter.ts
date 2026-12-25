import { newBuilding, newCivilization, newUnit } from '../../src/core/factory';
import type { BuildingComponent, CivilizationComponent, UnitComponent } from '../../src/core/types';

/** A civilization with a unique unit and a unique building already linked to it: the usual shape of a civilization mod. */
export function civilizationStarter(name: string): [CivilizationComponent, UnitComponent, BuildingComponent] {
  const civ = newCivilization(name);
  civ.lists = { Civilization_CityNames: { added: [{ CityName: 'Capital' }] } };
  const unit = newUnit('Unique Unit');
  unit.ext = { availability: { mode: 'unique', civilizationComponentId: civ.id } };
  const building = newBuilding('Unique Building');
  building.ext = { availability: { mode: 'unique', civilizationComponentId: civ.id } };
  return [civ, unit, building];
}

/** The city names of a new civilization, as its list holds them. */
export const cityNames = (...names: string[]) => ({ Civilization_CityNames: { added: names.map((CityName) => ({ CityName })) } });
