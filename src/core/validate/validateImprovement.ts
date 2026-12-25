/** Improvement validation. */

import { plural } from '../format';
import type { ImprovementComponent } from '../types';
import { beyondGameWhole, componentChecks, isProjectType, type V } from './shared';
import { IMPROVEMENT_CLONE_SET, UNIT_BY_TYPE } from '../schema/catalog';
import { improvementBuildStyle, isWaterImprovement } from '../schema/improvementData';
import { slowBuildWarning, slowBuildersOf } from '../schema/childTables/builds';
import { BUILD_KEYS_FIELD, KEY_COLUMN_NAMES } from '../schema/tableFields/keyWords';
import { columnLabel } from '../schema/tableFields';
import { KEYS } from '../schema/uiActions';

const KNOWN_KEYS = new Set(KEYS.map((k) => k.value));

export function validateImprovement(v: V, c: ImprovementComponent): void {
  const { knownTech } = v;
  const { err, warn, checkAsset, checkColumns, checkStat } = componentChecks(v, c);
  if (!IMPROVEMENT_CLONE_SET.has(c.row.new)) {
    err(`the improvement it is based on is not in the game (Modders: ${c.row.new}). Choose another under “Based on”.`, 'row');
  }
  // Built only on a feature with no features to be built on, and nowhere to build at all: rules of the game row (./itemRules).
  if (c.ext.availability.mode === 'unique' && !c.ext.availability.civilizationComponentId) {
    err(`an improvement for one civilization needs a civilization of this mod. Choose one, or set “Who can build it?” to Everyone.`, 'ext.availability');
  } else if (c.ext.availability.mode === 'unique' && c.ext.availability.civilizationComponentId && v.isProjectCiv && !v.isProjectCiv(c.ext.availability.civilizationComponentId)) {
    err(`the civilization it is for is no longer in this mod, so no one can build it. Choose its civilization again.`, 'ext.availability');
  }
  if ((c.ext.builderUnits ?? []).length === 0) {
    err(`no unit can build it. Under “Built by”, add at least one, usually the Worker.`, 'ext.builderUnits');
  }
  for (const unit of c.ext.builderUnits ?? []) {
    if (!UNIT_BY_TYPE.has(unit) && !isProjectType(v, 'Units', unit)) {
      err(`one of the units under “Built by” is not in the game or this mod (Modders: ${unit}). Remove it, or choose another.`, 'ext.builderUnits');
    }
  }
  if (c.ext.prereqTech && !knownTech(c.ext.prereqTech)) {
    err(`the technology that unlocks it is not in the game or this mod (Modders: ${c.ext.prereqTech}). Choose another.`, 'ext.prereqTech');
  }
  // Its terrains, features, yields and yields after a technology are lists (format 8), checked as every list is (./childRows.ts).
  // A Worker-style build takes work; a Great Person among its builders works 100 times slower.
  if (improvementBuildStyle(c, v.project, v.prefix) === 'worker') {
    const slow = slowBuildWarning(
      slowBuildersOf({ component: c, project: v.project, prefix: v.prefix }),
      'Build it the way the Academy is built, or leave that unit out of its builders.'
    );
    if (slow) warn(`it is built the Worker’s way, with ${plural((c.ext.buildTime ?? 700) / 100, 'Worker turn', 'Worker turns')} of work: ${slow}`, 'ext.builderUnits');
  }
  // CvUnit.cpp 8437-8444: asked only on a water tile.
  if (c.ext.buildWhileEmbarked && !isWaterImprovement(c)) {
    warn('“Can be done by a unit carried over water” only matters for something built on water, and this is built on land, so it does nothing. Turn it off.', 'ext.buildWhileEmbarked');
  }
  // Its build action's columns (Builds), as a change to a game build action has them.
  checkStat(c.ext.buildGoldCost, 'Builds', 'Cost', 'ext.buildGoldCost');
  checkStat(c.ext.buildGoldPerImprovement, 'Builds', 'CostIncreasePerImprovement', 'ext.buildGoldPerImprovement');
  // Its build's keyboard keys: a key the game knows, numbers that are
  // whole, a held key Yes or No. What it shares a key with is the project's clash report (core/keyboardShortcuts.ts).
  const keys = c.ext.buildKeys ?? {};
  for (const [column, value] of Object.entries(keys)) {
    if (value === null || value === undefined || value === '') continue;
    const field = `${BUILD_KEYS_FIELD}.${column}`;
    if (column === 'HotKey' || column === 'HotKeyAlt') {
      if (typeof value !== 'string' || !KNOWN_KEYS.has(value)) err(`its build’s “${columnLabel('Builds', column)}” holds “${String(value)}”, which is no key the game knows, so it has no key. Choose one from the list, or remove it.`, field);
    } else if (column === 'HotKeyPriority' || column === 'HotKeyPriorityAlt' || column === 'OrderPriority') {
      if (typeof value !== 'number') err(`its build’s “${columnLabel('Builds', column)}” must be a whole number.`, field);
      else checkStat(value, 'Builds', column, field);
    } else if (KEY_COLUMN_NAMES.includes(column)) {
      if (![0, 1, true, false].includes(value as never)) err(`its build’s “${columnLabel('Builds', column)}” is Yes or No, but it holds “${String(value)}”. Choose Yes or No.`, field);
    } else {
      warn(`it holds a setting of its build 5CAM does not have (“${column}”), left by a hand edit or another version of 5CAM; it is not written. Remove it.`, BUILD_KEYS_FIELD);
    }
  }
  if (c.ext.buildTime != null && (!Number.isInteger(c.ext.buildTime) || c.ext.buildTime <= 0)) {
    err(`build time must be a positive whole number.`, 'ext.buildTime');
  } else if (beyondGameWhole(c.ext.buildTime)) {
    err(`build time is ${beyondGameWhole(c.ext.buildTime)}.`, 'ext.buildTime');
  }
  // Its boxes of its own row (its pillage gold, "Also on hills", whose land, …): columns of its row.
  checkColumns(c.columns, 'Improvements', false);
  checkAsset(c.assets.icon, 'improvement icon', 'assets.icon');
}
