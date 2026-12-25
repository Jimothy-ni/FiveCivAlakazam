import { andList } from './format';
import { componentTypeName, normalizeTypePrefix } from './ids';
import { DB_PROMOTIONS, DB_UNITS } from './schema/civ5db.generated';
import { isNew, type ModProject } from './types';

export interface UnitGrant {
  kind: 'unitGrant';
  promotionId: string;
  grantUnits: string[];
  allGreatPeople: boolean;
}

// Zero strength alone also matches missiles, trade units and spaceship parts.
const commonCivilians = ['UNIT_SETTLER', 'UNIT_WORKER', 'UNIT_ARCHAEOLOGIST', 'UNIT_MISSIONARY', 'UNIT_INQUISITOR'];
export const civilianChoices = DB_UNITS.filter(u => commonCivilians.includes(u.type) || u.type === 'UNIT_WORKBOAT');
export const personChoices = DB_UNITS.filter(u => u.greatPerson);

export function newUnitGrant(): UnitGrant {
  return { kind: 'unitGrant', promotionId: 'PROMOTION_MOBILITY', grantUnits: [...commonCivilians], allGreatPeople: false };
}

export function isUnitGrantData(r: Record<string, unknown>) {
  return typeof r.promotionId === 'string' && typeof r.allGreatPeople === 'boolean' &&
    Array.isArray(r.grantUnits) && r.grantUnits.every(u => typeof u === 'string');
}

export function grantPromotions(project: ModProject) {
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  return [
    ...project.components.filter(c => isNew(c, 'promotion')).map(c => ({
      value: 'project:' + c.id, label: c.name + ' (this mod)', type: componentTypeName('promotion', c, prefix),
    })),
    ...DB_PROMOTIONS.map(p => ({ value: p.type, label: p.label, type: p.type })),
  ];
}

export function describeGrant(project: ModProject, rule: UnitGrant) {
  const promotion = grantPromotions(project).find(p => p.value === rule.promotionId)?.label ?? 'the promotion you choose';
  const units = [...civilianChoices, ...personChoices].filter(u => rule.grantUnits.includes(u.type)).map(u => u.label);
  if (rule.allGreatPeople) units.push('Great Person (unique ones included)');
  return `Every ${andList(units) || 'chosen unit'} has ${promotion}. It is given when the game loads, when a unit appears or moves, and at the start of each turn. A unit that is upgraded gets it again if it still counts. A unit that is given away or captured may keep it, and this effect never takes it away.`;
}
