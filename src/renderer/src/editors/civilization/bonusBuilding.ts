/**
 * The building every city of a new civilization gets free (Traits.FreeBuilding), made when there is none yet: the city
 * bonus and the effects whose yields sit on that building both open it this way.
 */

import { freeBuildingCarrier } from '../../../../core/gameplay';
import { newFreeBonusBuilding } from '../../../../core/factory';
import { componentTypeName } from '../../../../core/ids';
import type { BuildingComponent, CivilizationComponent, LinkedEdit, ModProject } from '../../../../core/types';
import { useAppState, withUniqueNames } from '../../state';
import { requestGoTo, useTypePrefix } from '../shared';

export function useBonusBuilding(project: ModProject, civ: CivilizationComponent, setTrait: (patch: Partial<LinkedEdit>) => void) {
  const { dispatch } = useAppState();
  const prefix = useTypePrefix();
  const carrier = freeBuildingCarrier(project, civ);
  /** Opens it at a box, made and linked first when the ability gives none. */
  const open = (field: string) => {
    if (carrier.kind === 'other') return;
    let building = carrier.kind === 'own' ? carrier.building : undefined;
    if (!building) {
      // Numbered as adding it would, so the link names what it ends up as; both in this click, so a save sees them together.
      [building] = withUniqueNames(project.components, [newFreeBonusBuilding(`${civ.ext.ability.name.trim() || civ.name || 'City'} Bonus`)]) as [BuildingComponent];
      dispatch({ type: 'addComponent', component: building, keepSelection: true });
      setTrait({ columns: { ...civ.ext.ability.columns, FreeBuilding: componentTypeName('building', building, prefix) } });
    }
    dispatch({ type: 'select', selection: building.id });
    requestGoTo(field, building.id);
  };
  return { carrier, open };
}
