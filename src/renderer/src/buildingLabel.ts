import type { BuildingComponent } from '../../core/types';

/** The saved availability determines the label, even after a rename. */
export type BuildingMode = BuildingComponent['ext']['availability']['mode'];

export function buildingLabel(mode: BuildingMode): string {
  return {
    everyone: 'Building',
    wonder: 'World wonder',
    national: 'National wonder',
    unique: 'Unique building',
    freeOnly: 'Free building',
  }[mode];
}
