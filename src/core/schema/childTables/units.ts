/**
 * Unit child tables, worded by hand: the rows a new unit starts with from the
 * unit it is based on, and the ones its editor adds or removes — the resources
 * it needs, what it upgrades to, the building its city needs, its AI roles and
 * the improvements it can build.
 */

import { gameNameWords } from './tweaks';
import { componentTypeName } from '../../ids';
import { isNew } from '../../types';
import { humanizeType, possessive, withArticle, faster, quotedName } from '../../format';
import { gameTypeLabel, hasTypeLabel } from '../catalog';
import { WORDS } from '../../vocabulary';
import type { CitedValue } from '../tableFields/types';
import type { ChildTableSpecPatch } from './types';
import { KILL_YIELDS, KILL_YIELDS_WHY, someYields } from './someYields';
import { GREAT_WORKS } from '../tableFields/choices';
import { DB_GREAT_WORK_UNITS, DB_GREAT_WORKS } from '../civ5db.generated';
import { ARTIFACT, GREAT_WORK_KINDS, greatWorkFacts, greatWorkKind } from '../greatWorks';

/** The Great Works a Great Person makes in the game: books, paintings and music, not artifacts or works found only by digging. */
const PERSON_WORKS = {
  // This mod's own writings, paintings and music a Great Person may carry (never an artifact, nor a writing found only by archaeologists).
  own: ['carriedWork'] as const,
  groups: (GREAT_WORKS.groups ?? [])
    .filter((g) => g.label !== 'Artifact')
    .map((g) => ({ ...g, options: g.options.filter((o) => !DB_GREAT_WORKS.find((w) => w.type === o.value)?.archaeologyOnly) })),
};

/** The game's sounds whose name is not their unit's Type (UnitGameplay2DScripts). */
const UNIT_OF_SOUND: Readonly<Record<string, string>> = {
  CAMEL_ARCHER: 'UNIT_ARABIAN_CAMELARCHER', INDIAN_WAR_ELEPHANT: 'UNIT_INDIAN_WARELEPHANT', SIAMESE_WAR_ELEPHANT: 'UNIT_SIAMESE_WARELEPHANT',
  MECH_INFANTRY: 'UNIT_MECHANIZED_INFANTRY', WARRIER: 'UNIT_WARRIOR', WORK_BOAT: 'UNIT_WORKBOAT',
};
/** A unit's selection sound by the unit it was made for: "the Swordsman’s"; another by the words of its name, in quotation marks. */
function unitSoundWords(sound: string): string {
  const rest = sound.replace(/^AS2D_(?:(?:SELECT|BIRTH)_)?/i, '');
  const unit = UNIT_OF_SOUND[rest] ?? `UNIT_${rest}`;
  return hasTypeLabel(unit) ? `the ${possessive(gameTypeLabel(unit))}` : `“${humanizeType(rest, '')}”`;
}

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    // CvUnit::init, CvUnit::canCreateGreatWork; docs/reference/game-code/ability-and-improvement-lists.md.
    // A copy keeps none of its base's names (cloneCoverage.ts omits the table): they would clash with the base's.
    table: 'Unit_UniqueNames',
    add: 'Add a name',
    parent: 'UnitType',
    kinds: ['unit'],
    key: ['UniqueName'],
    role: 'effect',
    label: 'Names of each one',
    hint: 'Each unit made takes an unused one at random; later ones have none.\nThe game’s Great People are named this way. A name added here joins the draw, so it is not sure to come up in a game. A Great Writer, Artist or Musician makes a Great Work (a book, painting or piece of music) only through a name here that has one.',
    columns: [
      { column: 'UniqueName', label: 'Name', kind: 'words' },
      {
        column: 'GreatWorkType',
        label: 'Great Work it makes',
        kind: 'ref',
        ref: PERSON_WORKS,
        refTable: 'GreatWorks',
        limit: { of: GREAT_WORKS, why: 'the picker offers the works a Great Person makes in the game; artifacts, and the writings found only by digging, come from archaeology.' },
        hint: 'For a Great Writer, Artist or Musician: a book for a writer, a painting for an artist, music for a musician.\nThe game’s own Great People carry nearly every book, painting and piece of music, and the game does not stop a work being made twice, so one of the game’s chosen here may exist twice in a game. This mod’s own writings, paintings and music are offered under This mod.',
      },
    ],
    // religions-great-works-routes.md, Part 2 and W4, W10: what a name may carry.
    rowWarning: (row, item) => {
      const facts = typeof row.GreatWorkType === 'string' ? greatWorkFacts(item.project, row.GreatWorkType, item.prefix) : undefined;
      if (!facts) return undefined;
      // An artifact (a hand edit, or a work switched to one: the picker offers none). The game lets it (the slot follows
      // the work), but none of its own Great People carries one, and an artifact opens no page from the city (CityView.lua 392).
      if (facts.workClass === ARTIFACT) {
        return `${quotedName(facts.name)} is an artifact, which archaeologists dig up and no Great Person of the game carries. The game allows it, but may show nothing for it on the Great Person’s page. Not tried in a game yet. Choose a writing, painting or music.`;
      }
      if (facts.own && facts.archaeologyOnly) {
        return `${quotedName(facts.name)} is found only by archaeologists, and this name carries it too, so it could exist twice in one game. Choose one way.`;
      }
      // A person carrying another kind's work: the game lets it (the slot follows the work), but none of its own does.
      const person = GREAT_WORK_KINDS.find((k) => k.carrier && k.carrier.unit === item.sourceType);
      const work = greatWorkKind(facts.workClass);
      if (!person || !work || person.type === work.type || work.type === ARTIFACT) return undefined;
      return `${quotedName(facts.name)} is ${work.one}, carried by a ${person.carrier!.words}. The game lets it (the work goes in a slot of its own kind), but none of its own ${person.carrier!.words}s carries one.`;
    },
    // A game Great Person's names are text keys named after the person (TXT_KEY_GREAT_PERSON_HOMER), shown as words.
    describe: (row, value) => (row.GreatWorkType ? `${gameNameWords(row.UniqueName)}, who makes ${value('GreatWorkType')}` : gameNameWords(row.UniqueName)),
    neededWhen: {
      // The base is a Great Person who makes Great Works: the game's own names of it carry them.
      when: (item) => !!item.sourceType && DB_GREAT_WORK_UNITS.includes(item.sourceType),
      counts: (row) => !!row.GreatWorkType,
      why: (item) =>
        item.mode === 'existing'
          ? 'this Great Person makes Great Works only through a name that has one, and none of its names has one now. As it is, it can never make a Great Work. Keep some of the game’s names, or add names, each with a Great Work.'
          : 'the Great Person it is based on makes Great Works, but only through a name that has one, and it keeps none of its base’s names. As it is, it can never make a Great Work. Add names, each with a Great Work.',
    },
  },
  {
    table: 'Unit_ResourceQuantityRequirements',
    add: 'Add a resource',
    label: 'Resources it needs',
    hint: 'Each unit uses up this many of a strategic resource while it exists. The Swordsman needs 1 Iron.',
    columns: [
      { column: 'ResourceType', label: 'Resource' },
      { column: 'Cost', label: 'How many', gameDefault: 1 },
    ],
    describe: (row, value) => `Needs ${row.Cost ?? 1} ${value('ResourceType')}`,
  },
  {
    table: 'Unit_ClassUpgrades',
    add: 'Add an upgrade',
    label: 'Upgrades to',
    hint: 'The unit it can be upgraded to with gold. The Warrior upgrades to the Swordsman.',
    columns: [{ column: 'UnitClassType', label: 'Unit' }],
    // CvUnit::DoUpgrade creates the destination directly, bypassing the training limit.
    rowWarning: (row, item) => {
      const target = item.project?.components.find((c) => isNew(c, 'unit') && c.ext.availability.mode === 'exclusive'
        && componentTypeName('unitClass', c, item.prefix) === row.UnitClassType);
      if (!target || !isNew(target, 'unit') || target.ext.availability.mode !== 'exclusive') return undefined;
      const source = item.component;
      if (source.id === target.id) return 'this unit upgrades to itself. Choose another unit or Nothing.';
      const unlimited = target.ext.availability.trainingLimit === 'unlimited';
      if (isNew(source, 'unit') && source.ext.availability.mode !== 'everyone') {
        if (source.ext.availability.civilizationComponentId !== target.ext.availability.civilizationComponentId) {
          return 'this upgrade leads to an extra unit for a different civilization. Choose one for the same civilization.';
        }
        if (unlimited) return undefined;
      }
      if (unlimited) return 'only the chosen civilization has this upgrade.';
      return 'only the chosen civilization has this upgrade. Upgrades can bypass the one-per-player training limit and give that player another copy.';
    },
    describe: (_row, value) => `Upgrades to ${value('UnitClassType')}`,
  },
  {
    table: 'Unit_BuildingClassRequireds',
    add: 'Add a building',
    label: 'Needs a building in the city',
    hint: 'Only a city with this building can build the unit. The Archaeologist needs a University.',
    columns: [{ column: 'BuildingClassType', label: 'Building' }],
    describe: (_row, value) => `Needs ${withArticle(value('BuildingClassType'))} in the city`,
  },
  {
    table: 'Unit_AITypes',
    add: 'Add a role',
    label: 'Roles for computer players',
    hint: 'How else computer players may use it, besides its main role. The Warrior may attack, defend and explore.',
    columns: [{ column: 'UnitAIType', label: 'Role' }],
    describe: (_row, value) => `Role: ${value('UnitAIType')}`,
  },
  {
    table: 'Unit_NotAITypes',
    add: 'Add a role',
    noEffect: 'the game reads it but nothing uses it',
    label: 'Roles computer players never give it',
    hint: 'Does nothing, as far as is known: nothing in the game’s code uses this list. No unit of the game has one.',
    columns: [{ column: 'UnitAIType', label: 'Role' }],
    describe: (_row, value) => `Never used as: ${value('UnitAIType')}`,
  },
  {
    table: 'Unit_Builds',
    add: 'Add an improvement',
    label: 'Improvements it can build',
    hint: /* game test G499 */ 'Needs a building speed above 0 (under Abilities), or it never finishes anything.\nA ship builds on the sea tile it is on; an embarked land unit builds on water only where the build allows it. A build that does not use the unit up keeps it. The Worker builds farms, mines, roads and more.',
    columns: [{ column: 'BuildType', label: 'Builds' }],
    describe: (_row, value) => `Can build: ${value('BuildType')}`,
  },
  {
    table: 'Unit_ProductionModifierBuildings',
    add: 'Add a building',
    label: 'Built faster with a building',
    hint: 'A city with this building builds the unit faster by this percent. No unit of the game uses it.',
    columns: [
      { column: 'BuildingType', label: 'Building' },
      { column: 'ProductionModifier', label: 'Faster by', kind: 'percent' },
    ],
    describe: (row, value) => `${faster(row.ProductionModifier)} to build with ${withArticle(value('BuildingType'))}`,
  },
  // Lists the unit editor draws its own way.
  {
    table: 'Unit_FreePromotions',
    make: 'promotion',
    add: 'Add a promotion',
    label: 'Free promotions',
    hint: 'Promotions every unit of this kind starts with.\nThe ones ticked under the name of the unit it is based on are its own: untick one to drop it. For example, the Jaguar starts with Woodsman.',
    present: 'promotions',
    describe: (_row, value) => value('PromotionType'),
  },
  {
    table: 'Unit_YieldFromKills',
    add: 'Add a yield',
    label: 'Yield from kills',
    hint: 'In percent of the beaten unit’s strength. Only gold, culture, faith and science work.\nEarned each time it destroys an enemy unit. For example, the Pictish Warrior gets Faith 50.',
    columns: [someYields(KILL_YIELDS, KILL_YIELDS_WHY), { column: 'Yield', label: 'Percent of the enemy’s strength' }],
    present: 'yieldGrid',
    describe: (row, value) => `${value('YieldType')} from each kill: ${row.Yield ?? 0}% of the enemy’s strength`,
  },
  {
    table: 'Unit_Flavors',
    add: 'Add a goal',
    label: WORDS.aiWants,
    hint: 'How much the computer players want to build it, for each of their goals.\nYour automated cities and what the advisors recommend follow it too.',
    present: 'flavours',
  },
  // Lists worded from CvUnitClasses.cpp, CvPlayer::canTrain, CvDllDatabaseUtility.cpp.
  {
    table: 'UnitGameplay2DScripts',
    add: 'Add a sound',
    label: 'Sounds when selected',
    hint: 'The sound played when you select the unit, and the one the first time.\nEvery unit needs an entry: when the game loads, it notes an error for a unit without one.',
    columns: [
      { column: 'SelectionSound', label: 'Sound when selected' },
      { column: 'FirstSelectionSound', label: 'Sound the first time' },
    ],
    // UnitType is unique (UnitGameplay.xml): the second row stops the unit's file, and what follows in it is lost.
    rowsWarning: { count: 1, why: 'a unit can have only one entry. Change the one it has, or remove one of them.', refused: true },
    describe: (row) => {
      const [each, first] = [row.SelectionSound, row.FirstSelectionSound].map((v) => (v ? unitSoundWords(String(v)) : ''));
      return [each || 'none', ...(first && first !== each ? [`${first} the first time`] : [])].join(', ');
    },
  },
  {
    table: 'Unit_Buildings',
    add: 'Add a building',
    noEffect: 'the game reads it but nothing uses it',
    label: 'Buildings it lists',
    hint: 'Does nothing, as far as is known: nothing in the game’s code uses this list. No unit of the game has one.',
  },
  {
    table: 'Unit_GreatPersons',
    add: 'Add a specialist',
    noEffect: 'the game reads it but nothing uses it',
    label: 'Great Person kinds',
    hint: 'Does nothing, as far as is known: nothing in the game’s code uses this list. No unit of the game has one.',
    columns: [{ column: 'GreatPersonType', label: 'Specialist' }],
  },
  {
    table: 'Unit_ProductionTraits',
    add: 'Add a unique ability',
    label: 'Built faster with a unique ability',
    hint: 'A civilization with this unique ability builds the unit faster by this percent. No unit of the game uses it.',
    columns: [
      { column: 'TraitType', label: 'Unique ability' },
      { column: 'Trait', label: 'Faster by (percent)' },
    ],
  },
  {
    table: 'Unit_TechTypes',
    add: 'Add a technology',
    label: 'Also needs these technologies',
    hint: 'All must be known, besides the one that unlocks it. Only three are read. No unit of the game uses it.',
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Unit_ResourceQuantityRequirements', type: 'UNIT_SWORDSMAN', column: 'Cost', value: 1, where: { ResourceType: 'RESOURCE_IRON' } },
  { table: 'Unit_ClassUpgrades', type: 'UNIT_WARRIOR', column: 'UnitClassType', value: 'UNITCLASS_SWORDSMAN' },
  { table: 'Unit_BuildingClassRequireds', type: 'UNIT_ARCHAEOLOGIST', column: 'BuildingClassType', value: 'BUILDINGCLASS_UNIVERSITY' },
  { table: 'Unit_AITypes', type: 'UNIT_WARRIOR', column: 'UnitAIType', value: 'UNITAI_ATTACK' },
  { table: 'Unit_AITypes', type: 'UNIT_WARRIOR', column: 'UnitAIType', value: 'UNITAI_DEFENSE' },
  { table: 'Unit_AITypes', type: 'UNIT_WARRIOR', column: 'UnitAIType', value: 'UNITAI_EXPLORE' },
  { table: 'Unit_Builds', type: 'UNIT_WORKER', column: 'BuildType', value: 'BUILD_FARM' },
  { table: 'Unit_Builds', type: 'UNIT_WORKER', column: 'BuildType', value: 'BUILD_MINE' },
  { table: 'Unit_FreePromotions', type: 'UNIT_AZTEC_JAGUAR', column: 'PromotionType', value: 'PROMOTION_WOODSMAN' },
  { table: 'Unit_YieldFromKills', type: 'UNIT_CELT_PICTISH_WARRIOR', column: 'Yield', value: 50, where: { YieldType: 'YIELD_FAITH' }, hint: 'child:Unit_YieldFromKills', shown: 'Faith 50' },
];
