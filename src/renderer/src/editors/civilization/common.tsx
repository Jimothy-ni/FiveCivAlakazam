/**
 * What every tab of the civilization editor shares: its props, the words of
 * its boxes by their keys (src/core/schema/fieldLabels.ts, so a problem
 * names a box in the same words) and the "(Modders: …)" tip suffix.
 */

import type { CivilizationComponent, LinkedEdit } from '../../../../core/types';
import { fieldLabel, type FieldLabel } from '../../../../core/schema/fieldLabels';

export interface CivTabProps {
  component: CivilizationComponent;
  update: (patch: Partial<CivilizationComponent>) => void;
  /** The keys of the boxes its "From <mod>" tabs draw: not drawn again among its other settings. */
  otherFields?: ReadonlySet<string> | undefined;
}

/** The label and hint of a civilization field, by the key its box is given. */
export function L(key: string): FieldLabel {
  return fieldLabel('civilization', key) ?? { label: key };
}

/** A hint with the game's own name for the setting at its end, for modders. */
export function modders(hint: string | undefined, name: string): string {
  return `${hint ?? ''} (Modders: ${name})`.trim();
}

/** A patcher for the civilization's unique ability (its linked item edit, `ext.ability`). */
export function traitUpdater({ component, update }: CivTabProps): (patch: Partial<LinkedEdit>) => void {
  return (patch) => update({ ext: { ...component.ext, ability: { ...component.ext.ability, ...patch } } });
}

/** A patcher for the civilization's leader (its linked item edit, `ext.leader`). */
export function leaderUpdater({ component, update }: CivTabProps): (patch: Partial<LinkedEdit>) => void {
  return (patch) => update({ ext: { ...component.ext, leader: { ...component.ext.leader, ...patch } } });
}
