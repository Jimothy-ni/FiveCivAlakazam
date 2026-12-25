/**
 * Difficulty level child tables, worded by hand: the ancient ruin rewards
 * players can find, and the technologies players and the AI start with.
 */

import type { CitedValue } from '../tableFields/types';
import type { ChildTableSpecPatch } from './types';
import { isNew } from '../../types';
import { startRowsFromBase } from './startRows';

/** Every ancient ruin reward (GoodyHuts), in words; tests/speed-difficulty.test.tsx checks the list against the CSV. */
export const GOODIES: { value: string; label: string }[] = [
  { value: 'GOODY_WARRIOR', label: 'A Warrior' },
  { value: 'GOODY_POPULATION', label: 'Population' },
  { value: 'GOODY_CULTURE', label: 'Culture' },
  { value: 'GOODY_PANTHEON_FAITH', label: 'Faith for a pantheon' },
  { value: 'GOODY_PROPHET_FAITH', label: 'Faith towards a Great Prophet' },
  { value: 'GOODY_REVEAL_NEARBY_BARBS', label: 'Shows nearby barbarian camps' },
  { value: 'GOODY_GOLD', label: 'Gold' },
  { value: 'GOODY_MAP', label: 'Part of the map' },
  { value: 'GOODY_TECH', label: 'A technology' },
  { value: 'GOODY_REVEAL_RESOURCE', label: 'Shows a hidden resource' },
  { value: 'GOODY_UPGRADE_UNIT', label: 'Upgrades the unit' },
  { value: 'GOODY_BARBARIANS_WEAK', label: 'A few barbarians' },
  { value: 'GOODY_BARBARIANS_STRONG', label: 'Many barbarians' },
  { value: 'GOODY_LOW_GOLD', label: 'A little gold' },
  { value: 'GOODY_HIGH_GOLD', label: 'A lot of gold' },
  { value: 'GOODY_SETTLER', label: 'A Settler' },
  { value: 'GOODY_SCOUT', label: 'A Scout' },
  { value: 'GOODY_WORKER', label: 'A Worker' },
  { value: 'GOODY_EXPERIENCE', label: 'Experience for the unit' },
  { value: 'GOODY_HEALING', label: 'Heals the unit' },
];

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'HandicapInfo_Goodies',
    kinds: ['handicap'],
    // A new level starts with the game rewards of the level it is based on, written as rows of its own (not copied when
    // the game loads, which would also take a reward of this mod already on the base level, by file order); one by one,
    // as a reward of this mod writes its levels into the same table.
    sharedTable: true,
    startsWith: (item) => (isNew(item.component, 'handicap') ? startRowsFromBase('HandicapInfo_Goodies', item) : []),
    add: 'Add a reward',
    label: 'Ancient ruin rewards',
    hint: 'What a unit can find in ancient ruins at this difficulty.\nSettler adds a Settler and a Worker to the usual nine. This mod’s own rewards are offered too.',
    // This mod's own rewards are offered too, and accepted as the game's rewards are.
    columns: [{ column: 'GoodyType', label: 'Reward', kind: 'ref', ref: { options: GOODIES, own: ['goodyHut'] }, refTable: 'GoodyHuts' }],
    describe: (_row, value) => `Ruins can give: ${value('GoodyType')}`,
  },
  {
    table: 'HandicapInfo_FreeTechs',
    add: 'Add a technology',
    label: 'Free technologies at the start',
    // CvGame.cpp 1300-1331, for every living team; HandicapInfo_FreeTechs.csv is empty.
    hint: 'Technologies every player starts with, computer players and city-states included. No difficulty of the game gives any.',
    describe: (_row, value) => `Every player starts with ${value('TechType')}`,
  },
  {
    table: 'HandicapInfo_AIFreeTechs',
    add: 'Add a technology',
    label: 'Technologies computer players start with',
    hint: 'For every one of them. Deity: Mining, Animal Husbandry, The Wheel, Pottery and Archery.',
    describe: (_row, value) => `Computer players start with ${value('TechType')}`,
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
const deityTech = (tech: string): CitedValue => ({ table: 'HandicapInfo_AIFreeTechs', type: 'HANDICAP_DEITY', column: 'TechType', value: tech });
export const CITED: CitedValue[] = [
  { table: 'HandicapInfo_Goodies', type: 'HANDICAP_SETTLER', column: 'GoodyType', value: 'GOODY_SETTLER' },
  { table: 'HandicapInfo_Goodies', type: 'HANDICAP_SETTLER', column: 'GoodyType', value: 'GOODY_WORKER' },
  deityTech('TECH_MINING'),
  deityTech('TECH_ANIMAL_HUSBANDRY'),
  deityTech('TECH_THE_WHEEL'),
  deityTech('TECH_POTTERY'),
  deityTech('TECH_ARCHERY'),
];
