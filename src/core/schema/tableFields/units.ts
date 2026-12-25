/**
 * The Units table's friendly fields: every column not in `featured`, placed in a group.
 * Six goal tabs, every code box a picker, hints with base examples.
 */

import { RARELY_USED, TAB_NAMES, WORDS } from '../../vocabulary';
import { NO_ADVANCED_START } from '../gameLimits';
import type { CitedValue, TableFields } from './types';
import { n, f, pick } from './build';
import { CIVILIAN_PRIORITIES, DOMAINS, MOVE_RATES, POLICIES, PROJECTS, PROMOTIONS, SPECIAL_UNITS, TECHS, UNIT_AIS, UNIT_ART, UNIT_CLASSES, UNIT_COMBATS } from './choices';

export const UNITS_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description', 'Help', 'Strategy', 'Civilopedia', 'Requirements', 'Combat', 'RangedCombat', 'Moves', 'Cost', 'PrereqTech', 'ObsoleteTech', 'Class', 'IconAtlas', 'PortraitIndex', 'UnitFlagAtlas', 'UnitFlagIconOffset'],
  // The stat and technology boxes: the unit editor's own controls, and a change's boxes.
  words: {
    numbers: [
      n('Combat', 'Combat strength', 'Its strength in melee fights and when defending. For example, Warrior 8, Swordsman 14.', 0),
      n('RangedCombat', 'Ranged strength', 'Strength of its ranged attack; 0: it cannot shoot. It also needs an attack range. For example, Archer 7.', 0),
      n('Moves', 'Moves', 'Movement points per turn; flat open ground costs 1. For example, Warrior 2, Horseman 4.', 1),
      // -1 and 0 are the game's own (CvPlayer::canTrain refuses -1; getProductionNeeded makes 0 cost 1, and prices a unit that founds cities from them).
      {
        ...n(
          'Cost',
          'Production cost',
          'Production, at Standard speed. Warrior 40, Swordsman 75. -1: it cannot be built.\nWith -1 it can still be bought with faith or given, as the Great People. The Settler has 0: the game prices a unit that founds cities from your cities.',
          -1
        ),
        warnAt: [{ value: 0, why: 'a cost of 0 makes it cost 1 Production, unless it can found a city (the Settler), which the game prices from your cities. Use -1 for a unit nobody can build' }],
      },
    ],
    texts: [
      pick('PrereqTech', 'Unlocked by technology', 'The technology that lets players build it. For example, the Swordsman needs Iron Working.', TECHS, 'None: from the start'),
      pick('ObsoleteTech', WORDS.outOfDate, 'Once you research it the unit can no longer be built. For example, the Swordsman goes out of date with Steel.', TECHS, 'None: never goes out of date'),
    ],
  },
  tabs: [
    { id: 'basics', label: TAB_NAMES.basics },
    { id: 'abilities', label: 'Abilities' },
    { id: 'buying', label: 'Building and buying' },
    { id: 'type', label: 'Type and role' },
    { id: 'text', label: TAB_NAMES.textSound },
  ],
  groups: [
    // ── Basics ──
    {
      id: 'reach',
      label: 'Range, sight and faith cost',
      tab: 'basics',
      fold: 'open',
      numbers: [
        n('Range', 'Attack range (tiles)', 'How many tiles away it can shoot. 0: it attacks only by moving in. For example, Archer 2, Battleship 3.', 0),
        n('BaseSightRange', 'Sight', 'Tiles it can see around it. Every unit of the game has 2.', 0),
        n('FaithCost', 'Faith cost', 'Faith to buy it in a city. 0: not with faith; below 15 can be rounded down to 0. For example, Rifleman 450.', 0),
      ],
    },
    // ── Abilities ──
    {
      id: 'settling',
      label: 'Settling and working',
      tab: 'abilities',
      intro: 'Settlers found cities; Workers build improvements.',
      numbers: [
        n(
          'WorkRate',
          'Building speed for improvements',
          'How fast it builds farms, mines and roads. 100: a Worker; 0: it cannot build them.\nWhich improvements it can build comes from the unit it is based on.',
          0
        ),
      ],
      flags: [
        f('Found', 'Can found a city', 'The Settler sets this.'),
        f('FoundAbroad', 'Can found a city on another continent', 'The Conquistador sets this.'),
        f('Food', 'Uses food as well as production', 'While the city builds it, the city does not grow. The Settler sets this.'),
      ],
      flagsHeading: 'Settling',
    },
    {
      id: 'greatperson',
      label: 'Great Person actions',
      tab: 'abilities',
      intro: 'One-time actions a Great Person uses itself up for.',
      numbers: [
        n('BaseBeakersTurnsToCount', 'Science burst (turns of your science)', 'Great Scientist 8.', 0),
        n('BaseCultureTurnsToCount', 'Culture burst (turns of your culture)', 'Great Writer 8.', 0),
        n('BaseHurry', 'Production towards a wonder', 'Flat production it adds. Great Engineer 300.', 0),
        n('HurryMultiplier', 'Production towards a wonder, per citizen', 'Added for each citizen of the city, on top of the flat amount. Great Engineer 30.', 0),
        n('GoldenAgeTurns', 'Golden age turns it starts', 'Great Artist 8.', 0),
        n('OneShotTourism', 'Tourism burst (turns of your tourism)', 'Great Musician 10.', 0),
        n('OneShotTourismPercentOthers', 'Tourism burst for the other rivals (%)', 'All your other rivals get this percent of the burst too. Great Musician 20.', 0),
        n('FreePolicies', 'Free social policies it gives', 'No unit of the game sets this.', 0),
        n('NumFreeTechs', 'Free technologies it gives', 'No unit of the game sets this.', 0),
      ],
      flags: [{ ...f('RushBuilding', `Can hurry a building or wonder ${WORDS.noEffectTag}`, 'The game loads it but never uses it. Use “Production towards a wonder” above, as the Great Engineer does.'), noEffect: 'the game loads it but never uses it; “Production towards a wonder” does it' }], // CvUnit.cpp 7290-7356 has no caller; CvUnitMission.cpp 1063, 1476
      flagsHeading: 'Great Person',
    },
    {
      id: 'religion',
      label: 'Religion',
      tab: 'abilities',
      intro: 'Make it a Missionary, Inquisitor or Great Prophet.',
      numbers: [
        n('ReligionSpreads', 'Times it can spread religion', 'Missionary 2.', 0),
        n('ReligiousStrength', 'Religious pressure per spread', 'Missionary 1000, Inquisitor 1250.', 0),
      ],
      flags: [
        f('SpreadReligion', 'Can spread religion', 'Missionaries and Great Prophets.'),
        f('RemoveHeresy', 'Can remove other religions from a city', 'The Inquisitor.'),
        f('FoundReligion', 'Can found or enhance a religion', 'The Great Prophet.'),
        f('RequiresEnhancedReligion', 'Needs an enhanced religion to be bought', 'It can be bought with faith only in a city whose religion has been enhanced. The Inquisitor says Yes.'),
        f('ProhibitsSpread', 'Keeps other religions’ missionaries out of its city', 'Yes: while it is in or next to a city, others cannot spread their religion there. The Inquisitor.\nThe others are Missionaries and Great Prophets of another religion. Religious pressure still works.'),
      ],
      flagsHeading: 'Religion',
    },
    {
      id: 'trade',
      label: 'Trade',
      tab: 'abilities',
      intro: 'Trade routes, trade missions and city-states.',
      numbers: [
        n('BaseGold', 'Trade mission gold', 'Gold from a trade mission to a city-state. Great Merchant 300.', 0),
        n('NumGoldPerEra', 'Trade mission gold per era', 'Added for each era you have reached. Great Merchant 100.', 0),
        n('NumExoticGoods', 'Exotic goods it can sell', 'The Portuguese Nau 1.', 0),
      ],
      flags: [
        f('Trade', 'Can set up a trade route', 'The Caravan and Cargo Ship.'),
        f('CanBuyCityState', 'Can buy a city-state', 'The Venetian Merchant of Venice.'),
      ],
      flagsHeading: 'Trade',
    },
    {
      id: 'fighting',
      label: 'Fighting rules',
      tab: 'abilities',
      numbers: [
        n(
          'CombatLimit',
          'Melee attacks only units with less damage than this',
          '100: any unit. 50: only one above half health. 0: it cannot attack in melee.\nSettlers, Workers and aircraft have 0. It does not lower the damage it does.', // CvUnit.cpp 1809-1817, 2639-2642
          0
        ),
      ],
      flags: [
        { ...f('IgnoreBuildingDefense', `Ignores city walls ${WORDS.noEffectTag}`, 'The game loads it but never uses it in a fight.\nTo make a unit better against cities, give it a promotion with a bonus against cities. Ships and aircraft set this, for example the Battleship and the Fighter.'), noEffect: 'the game never uses it in a fight; a promotion with a bonus against cities does' }, // CvPlot.cpp 2742: the value is handed over and never read
        f('RangeAttackOnlyInDomain', 'Can shoot only at its own kind (sea at sea)', 'The Submarine sets this.'),
        { ...f('RangeAttackIgnoreLOS', 'Not used: shoot over hills and forests', 'The game never reads this from a unit.\nTo let it shoot over hills and forests, give it the Indirect Fire promotion, as Artillery has.'), noEffect: 'the game never reads it from a unit; the Indirect Fire promotion does it' },
        f('Pillage', 'Can pillage tiles', 'No: it can never pillage.\nCivilians (Settlers, Workers, Work Boats, Great People, Missionaries, Caravans, Cargo Ships), aircraft, missiles and spaceship parts say No.'),
        f('CaptureWhileEmbarked', 'Can be captured while embarked', 'No: a Settler or Worker taken at sea is destroyed, not captured. No unit of the game says Yes.'),
        f('RivalTerritory', 'Can enter rival territory freely', 'It can enter other players’ land without open borders, even in peace.\nNo unit of the game sets it here; Missionaries get it from the “Can Enter Rival Territory” promotion.'),
        f('NoBadGoodies', 'Never gets a bad result from ancient ruins', 'The Scout sets this.'),
      ],
      flagsHeading: 'Rules',
    },
    // ── Building and buying ──
    {
      id: 'where',
      label: 'Where it can be built',
      tab: 'buying',
      numbers: [n('MinAreaSize', 'Needs a sea or landmass this big (tiles)', 'Ships: water of at least this many tiles beside the city, usually 10. Others: land. -1: anywhere.\nThe landmass is the one the city stands on.')],
      texts: [
        pick('PolicyType', 'Needs this social policy', 'For example, the Landsknecht needs Mercenary Army.', POLICIES, 'None: no policy needed'),
        pick('ProjectPrereq', 'Needs this project first', 'It cannot be trained until its team has finished this project, one of the game’s or of this mod.\nFor example, spaceship parts need the Apollo Program.', PROJECTS, 'None: no project needed'),
      ],
      flags: [f('PrereqResources', 'Needs a resource in the sea beside the city', 'For ships only: some resource must lie in the city’s sea or lake, as for the Work Boat.\nIt may lie however far away in that water. Do not use it on another unit: the game then lets only a landmass with no resources build it.')],
      flagsHeading: 'Placement',
    },
    {
      id: 'buyingRules',
      label: 'Buying',
      tab: 'buying',
      numbers: [n('HurryCostModifier', 'Gold price change (%)', /* game test G495 */ '20 is 20% dearer, as the Settler; below 0 cheaper. -1 alone: it cannot be bought with gold.\nThe price is rounded down to whole tens. No game unit is cheaper. With -1 a spaceship part can still be bought once its owner has the policy Space Procurements. -100 makes it free, and below -100 buying it would give the buyer gold: 5CAM refuses that.')],
      flags: [
        f('PurchaseOnly', 'Can only be bought, never built', 'Yes: no city can build it with production.\nOnly the Landsknecht says Yes, and no civilization has that unit in Brave New World.'),
        f('MoveAfterPurchase', 'Can move the turn it is bought with gold', 'Bought with faith, it still waits a turn.\nOnly the Landsknecht says Yes, and no civilization has that unit in Brave New World.'),
        f('RequiresFaithPurchaseEnabled', 'Bought with faith only once something allows it', 'Most military units set this: a belief or policy has to allow buying them with faith first.'),
      ],
      flagsHeading: 'Buying',
    },
    {
      id: 'upkeep',
      label: 'Upkeep',
      tab: 'buying',
      numbers: [
        n('ExtraMaintenanceCost', 'Extra gold upkeep per turn', 'On top of the usual unit upkeep. No unit of the game sets this.', 0),
        n('Unhappiness', 'Unhappiness while it exists', 'No unit of the game sets this.', 0),
      ],
      flags: [
        f('NoMaintenance', 'Costs no gold upkeep', 'The Caravan sets this.'),
        { ...f('MilitarySupport', `Counts towards your unit supply limit ${WORDS.noEffectTag}`, 'The game never reads it: all units count but Caravans and Cargo Ships.\nThat holds in a normal game, whatever is set here.'), noEffect: 'every unit except trade units counts towards the supply limit, whatever is set here' }, // CvPlayer.cpp 8710-8730; read only at 20072, Advanced Start
        f('MilitaryProduction', 'Uses military production bonuses', 'Bonuses to building military units apply to it. Settlers, Workers and Great People do not.'),
      ],
      flagsHeading: 'Upkeep',
    },
    // ── Type and AI ──
    {
      id: 'type',
      label: 'Kind of unit',
      tab: 'type',
      fold: 'open',
      intro: 'The unit it is based on sets all of these; change them only when the new unit is a different kind.',
      numbers: [
        { ...n('XPValueAttack', `Experience from attacking ${WORDS.noEffectTag}`, 'The game never reads it. The experience rules on the Game rules page set what an attack gives.', 0), noEffect: 'the game never reads it; the experience rules under Game rules set what an attack gives' }, // CvUnit.cpp 11350 has no caller; CvUnitCombat.cpp 224-235
        { ...n('XPValueDefense', `Experience from defending ${WORDS.noEffectTag}`, 'The game never reads it. The experience rules on the Game rules page set what defending gives.', 0), noEffect: 'the game never reads it; the experience rules under Game rules set what defending gives' }, // CvUnit.cpp 11358 has no caller; CvUnitCombat.cpp 224-235
      ],
      texts: [
        pick(
          'CombatClass',
          'Combat type',
          'Decides which promotions it can take and which bonuses work against it.\nFor example, the Spearman is Melee, and its “Bonus vs Mounted (50)” promotion gives +50% against Mounted units. A combat type of this mod is offered too.',
          UNIT_COMBATS,
          'None, as a Worker'
        ),
        { ...pick('Domain', 'Moves on', 'Land, sea or air. Changing it may keep the old 3D model: choose a unit of the right kind under Based on instead.', DOMAINS), requiredWhy: 'a unit that moves neither on land nor on sea nor in the air cannot be placed' },
        { ...pick('DefaultUnitAI', 'Main role for computer players', 'How the computer players use it. For example, the Archer is Ranged.', UNIT_AIS), requiredWhy: 'the game gives every unit a job for the computer players' },
        pick('CivilianAttackPriority', 'How much enemies want to capture it', 'For civilians. The Settler is High, early in the game only.', CIVILIAN_PRIORITIES, 'None'),
        pick('Capture', 'Becomes when captured', 'Settlers become Workers.', UNIT_CLASSES, 'None'),
        pick('GoodyHutUpgradeUnitClass', 'Ancient ruin upgrade', 'The unit a ruin turns it into, as the Warrior into a Spearman.', UNIT_CLASSES, 'None: ruins never upgrade it'),
      ],
      flags: [{ ...f('Mechanized', `Mechanised (a vehicle) ${WORDS.noEffectTag}`, 'The game loads it but never uses it. Tanks, siege engines and ships are mechanised.'), noEffect: 'the game loads it but never uses it' }], // CvUnitClasses.cpp 883 has no caller
      flagsHeading: 'Kind',
    },
    // ── Text and art ──
    {
      id: 'display',
      label: '3D model and display',
      tab: 'text',
      fold: 'closed',
      intro: 'Usually leave these alone: Based on sets them.',
      texts: [
        { ...pick('UnitArtInfo', '3D model', 'Which game unit it looks like on the map. Leave it empty to keep the look of the unit it is based on.\nFor a model from another file, type its name; a wrong name shows no model.', UNIT_ART), requiredWhy: 'with no model the game draws nothing on the map' },
        { ...pick('MoveRate', 'Movement animation', 'How its model moves on the map: one of the game’s movement styles, such as On foot or Horse.\nTo change a style’s timing for every unit that uses it, change “Unit movement animation” in the game.', MOVE_RATES), requiredWhy: 'the game moves every unit’s model in one of these ways' },
      ],
      flags: [
        f('UnitArtInfoCulturalVariation', 'Model changes with the civilization’s culture', 'Only the Settler says Yes.'),
        f('UnitArtInfoEraVariation', 'Model changes with the era', 'Workers, Work Boats, Great People, Archaeologists, Caravans and Cargo Ships say Yes.'),
        f('DontShowYields', 'Do not show tile yields while it is selected', 'Yes: keeps off the yield icons that Workers, Settlers and Great People show.\nOnly the Great General, Khan and Great Admiral say Yes.'),
        f('ShowInPedia', 'Listed in the Civilopedia', 'Most barbarian units say No.'),
      ],
      flagsHeading: 'Display',
    },
    // ── More settings ──
    {
      id: 'air',
      label: 'Aircraft and carriers',
      intro: 'A Carrier carries Fighters: the Fighter is carried as “Aircraft” and the Carrier can carry “Aircraft”.',
      numbers: [
        n('AirUnitCap', 'Room it takes in a city', 'Aircraft and missiles take 1.\nOn a carrier each unit takes one place whatever is set here.', 0),
        n('AirInterceptRange', 'Air interception range (tiles)', 'The Destroyer 2, the Jet Fighter 10.', 0),
        n('RangedCombatLimit', 'Air strikes only units with less damage than this', 'For aircraft and missiles only. 100: any unit. 50: only one above half health. 0: none.\nEvery plane and missile of the game has 100. The damage they do stays the same.', 0),
      ],
      texts: [
        pick('Special', 'Carried as', 'What kind of cargo it is.', SPECIAL_UNITS, 'None'),
        pick('SpecialCargo', 'Can carry', 'What kind of cargo it carries.\nIt also needs a promotion that gives it room, such as “Can Carry 2 Cargo”, which the Carrier has.', SPECIAL_UNITS, 'None'),
        pick('DomainCargo', 'Carries units that move on', 'The Carrier carries air units.\nIt also needs a promotion that gives it room, such as “Can Carry 2 Cargo”, which the Carrier has.', DOMAINS, 'None'),
      ],
      flags: [f('Immobile', 'Cannot move on its own', 'Aircraft and missiles: they rebase or are carried.')],
      flagsHeading: 'Air',
    },
    {
      id: 'nuclear',
      label: 'Nuclear weapons and missiles',
      numbers: [
        // CvUnitCombat.cpp 2095-2145; CvPlayer.cpp 6884-6903: anything but -1 is a nuclear weapon.
        {
          ...n('NukeDamageLevel', 'Nuclear strength', '-1: a normal unit.\n1 damages units around the target, as the Atomic Bomb; 2 kills them and destroys cities under 5 citizens, as the Nuclear Missile; 3 or more destroys any city but an original capital. The size of the blast is a rule of the whole game.'),
          warnAt: [{ value: 0, why: 'the game takes 0 as a nuclear weapon, so it cannot be built until nuclear weapons are allowed. Type -1 for a normal unit' }],
        },
      ],
      flags: [f('Suicide', 'Used up when it attacks', 'Missiles and nuclear weapons.')],
      flagsHeading: 'Missiles',
    },
    {
      id: 'spaceship',
      label: 'Spaceship parts',
      texts: [pick('SpaceshipProject', 'Spaceship part it adds', 'The project it adds when it reaches your capital, where it is used up; one of the game’s or of this mod.\nIt can be trained only while those projects and these units stay under its kind’s limit per player, and only the spaceship units have one, so base the unit on a spaceship unit. For example, the Booster adds the SS Booster.', PROJECTS, 'None')],
    },
    {
      id: 'leader',
      label: 'Great General leading',
      intro: 'No unit of the game uses these.',
      // An amount, not a Yes/No (CvUnitEntry reads it with GetInt). It shares experience only as a unit leads, and a
      // unit leads only to give the promotion above (CvUnit::lead, CvUnit::promote; read in the DLL, not tried in a game).
      numbers: [
        n(
          'LeaderExperience',
          'Experience it gives the unit it leads',
          'Works only with a promotion it gives units it leads, set below. Its effect: not tried in a game yet.\nIt is one of the game’s old leading rules: the unit shares it when it leads a unit on its tile. Without such a promotion it never leads.',
          0
        ),
      ],
      // A leader's promotion: lead(-1) returns false (CvUnit.cpp 8789-8792); no computer player issues MISSION_LEAD (G468).
      texts: [pick('LeaderPromotion', 'Promotion it gives units it leads', 'From the game’s old leading rules: when it leads, a unit on its tile gets this promotion.\nIn the game, very likely nothing can make a unit lead without a script of your own: the Lead order names no unit to lead, and computer players never give it.', PROMOTIONS, 'None')],
      flagsHeading: 'Leading',
    },
    {
      id: 'rare',
      label: RARELY_USED,
      numbers: [
        n('CultureBombRadius', 'Land it claims when used up (distance in tiles)', '1: its own tile and the six around it. It must stand on or next to your land.\nThere is a wait between two. No unit of the game uses it.', 0),
        { ...n('AdvancedStartCost', `Price in Advanced Start games (% of its cost) ${WORDS.noEffectTag}`, 'What it costs from Advanced Start points; -1: not offered.'), noEffect: NO_ADVANCED_START },
        { ...n('Conscription', `Conscription order ${WORDS.noEffectTag}`, 'Which unit a city would draft, but nothing in the game ever orders a draft; only a script of your own can.\nThere is no draft button and computer players never draft.', 0), noEffect: 'nothing in the game ever orders a draft (no draft button, and computer players never draft); only a script can' }, // CvCity.cpp 1846-1848, 5513: only a draft reads it
      ],
      texts: [pick('PillagePrereqTech', 'Can pillage only after', 'No unit of the game uses it.', TECHS, 'None: from the start')],
    },
  ],
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Units', type: 'UNIT_SETTLER', column: 'Cost', value: 0 },
  { table: 'Units', type: 'UNIT_ARTIST', column: 'Cost', value: -1 },
  { table: 'Units', type: 'UNIT_ARCHER', column: 'Range', value: 2 },
  { table: 'Units', type: 'UNIT_BATTLESHIP', column: 'Range', value: 3 },
  { table: 'Units', type: 'UNIT_WARRIOR', column: 'BaseSightRange', value: 2 },
  { table: 'Units', type: 'UNIT_RIFLEMAN', column: 'FaithCost', value: 450 },
  { table: 'Units', type: 'UNIT_WORKER', column: 'WorkRate', value: 100 },
  { table: 'Units', type: 'UNIT_SETTLER', column: 'Found', value: 1 },
  { table: 'Units', type: 'UNIT_SETTLER', column: 'Food', value: 1 },
  { table: 'Units', type: 'UNIT_SCIENTIST', column: 'BaseBeakersTurnsToCount', value: 8 },
  { table: 'Units', type: 'UNIT_WRITER', column: 'BaseCultureTurnsToCount', value: 8 },
  { table: 'Units', type: 'UNIT_ENGINEER', column: 'BaseHurry', value: 300 },
  { table: 'Units', type: 'UNIT_ENGINEER', column: 'HurryMultiplier', value: 30 },
  { table: 'Units', type: 'UNIT_ARTIST', column: 'GoldenAgeTurns', value: 8 },
  { table: 'Units', type: 'UNIT_MUSICIAN', column: 'OneShotTourism', value: 10 },
  { table: 'Units', type: 'UNIT_MUSICIAN', column: 'OneShotTourismPercentOthers', value: 20 },
  { table: 'Units', type: 'UNIT_MISSIONARY', column: 'ReligionSpreads', value: 2 },
  { table: 'Units', type: 'UNIT_MISSIONARY', column: 'ReligiousStrength', value: 1000 },
  { table: 'Units', type: 'UNIT_INQUISITOR', column: 'ReligiousStrength', value: 1250 },
  { table: 'Units', type: 'UNIT_INQUISITOR', column: 'RemoveHeresy', value: 1 },
  { table: 'Units', type: 'UNIT_PROPHET', column: 'FoundReligion', value: 1 },
  { table: 'Units', type: 'UNIT_MERCHANT', column: 'BaseGold', value: 300 },
  { table: 'Units', type: 'UNIT_MERCHANT', column: 'NumGoldPerEra', value: 100 },
  { table: 'Units', type: 'UNIT_PORTUGUESE_NAU', column: 'NumExoticGoods', value: 1 },
  { table: 'Units', type: 'UNIT_CARAVAN', column: 'Trade', value: 1 },
  { table: 'Units', type: 'UNIT_CARGO_SHIP', column: 'Trade', value: 1 },
  { table: 'Units', type: 'UNIT_VENETIAN_MERCHANT', column: 'CanBuyCityState', value: 1 },
  { table: 'Units', type: 'UNIT_WARRIOR', column: 'CombatLimit', value: 100 },
  { table: 'Units', type: 'UNIT_SETTLER', column: 'CombatLimit', value: 0 },
  { table: 'Units', type: 'UNIT_FIGHTER', column: 'CombatLimit', value: 0 },
  { table: 'Units', type: 'UNIT_BATTLESHIP', column: 'IgnoreBuildingDefense', value: 1 },
  { table: 'Units', type: 'UNIT_FIGHTER', column: 'IgnoreBuildingDefense', value: 1 },
  { table: 'Units', type: 'UNIT_SPANISH_CONQUISTADOR', column: 'FoundAbroad', value: 1 },
  { table: 'Units', type: 'UNIT_BARBARIAN_SPEARMAN', column: 'ShowInPedia', value: 0 },
  { table: 'Units', type: 'UNIT_PROPHET', column: 'MilitarySupport', value: 0 },
  { table: 'Units', type: 'UNIT_SUBMARINE', column: 'RangeAttackOnlyInDomain', value: 1 },
  { table: 'Units', type: 'UNIT_SCOUT', column: 'NoBadGoodies', value: 1 },
  { table: 'Units', type: 'UNIT_TRIREME', column: 'MinAreaSize', value: 10 },
  { table: 'Units', type: 'UNIT_GERMAN_LANDSKNECHT', column: 'PolicyType', value: 'POLICY_TRADE_UNIONS' },
  { table: 'Units', type: 'UNIT_SS_BOOSTER', column: 'ProjectPrereq', value: 'PROJECT_APOLLO_PROGRAM' },
  { table: 'Units', type: 'UNIT_WORKBOAT', column: 'PrereqResources', value: 1 },
  { table: 'Units', type: 'UNIT_SETTLER', column: 'HurryCostModifier', value: 20 },
  { table: 'Units', type: 'UNIT_CARAVAN', column: 'NoMaintenance', value: 1 },
  { table: 'Units', type: 'UNIT_WORKER', column: 'MilitarySupport', value: 0 },
  { table: 'Units', type: 'UNIT_SETTLER', column: 'MilitaryProduction', value: 0 },
  { table: 'Units', type: 'UNIT_SPEARMAN', column: 'CombatClass', value: 'UNITCOMBAT_MELEE' },
  { table: 'UnitPromotions_UnitCombatMods', type: 'PROMOTION_ANTI_MOUNTED_I', column: 'Modifier', value: 50, where: { UnitCombatType: 'UNITCOMBAT_MOUNTED' } },
  { table: 'Unit_FreePromotions', type: 'UNIT_SPEARMAN', column: 'PromotionType', value: 'PROMOTION_ANTI_MOUNTED_I' },
  { table: 'Units', type: 'UNIT_ARCHER', column: 'DefaultUnitAI', value: 'UNITAI_RANGED' },
  { table: 'Units', type: 'UNIT_SETTLER', column: 'CivilianAttackPriority', value: 'CIVILIAN_ATTACK_PRIORITY_HIGH_EARLY_GAME_ONLY' },
  { table: 'Units', type: 'UNIT_SETTLER', column: 'Capture', value: 'UNITCLASS_WORKER' },
  { table: 'Units', type: 'UNIT_WARRIOR', column: 'GoodyHutUpgradeUnitClass', value: 'UNITCLASS_SPEARMAN' },
  { table: 'Units', type: 'UNIT_TANK', column: 'Mechanized', value: 1 },
  { table: 'Units', type: 'UNIT_CATAPULT', column: 'Mechanized', value: 1 },
  { table: 'Units', type: 'UNIT_TRIREME', column: 'Mechanized', value: 1 },
  { table: 'Units', type: 'UNIT_FIGHTER', column: 'AirUnitCap', value: 1 },
  { table: 'Units', type: 'UNIT_DESTROYER', column: 'AirInterceptRange', value: 2 },
  { table: 'Units', type: 'UNIT_JET_FIGHTER', column: 'AirInterceptRange', value: 10 },
  { table: 'Units', type: 'UNIT_FIGHTER', column: 'RangedCombatLimit', value: 100 },
  { table: 'Units', type: 'UNIT_FIGHTER', column: 'Special', value: 'SPECIALUNIT_FIGHTER' },
  { table: 'Units', type: 'UNIT_CARRIER', column: 'SpecialCargo', value: 'SPECIALUNIT_FIGHTER' },
  { table: 'Units', type: 'UNIT_CARRIER', column: 'DomainCargo', value: 'DOMAIN_AIR' },
  { table: 'Units', type: 'UNIT_FIGHTER', column: 'Immobile', value: 1 },
  { table: 'Units', type: 'UNIT_ATOMIC_BOMB', column: 'NukeDamageLevel', value: 1 },
  { table: 'Units', type: 'UNIT_NUCLEAR_MISSILE', column: 'NukeDamageLevel', value: 2 },
  { table: 'Units', type: 'UNIT_NUCLEAR_MISSILE', column: 'Suicide', value: 1 },
  { table: 'Units', type: 'UNIT_SS_BOOSTER', column: 'SpaceshipProject', value: 'PROJECT_SS_BOOSTER' },
  // The unit editor's own boxes (their words are in src/core/schema/fieldLabels.ts).
  { table: 'Units', type: 'UNIT_WARRIOR', column: 'Combat', value: 8 },
  { table: 'Units', type: 'UNIT_SWORDSMAN', column: 'Combat', value: 14 },
  { table: 'Units', type: 'UNIT_ARCHER', column: 'RangedCombat', value: 7 },
  { table: 'Units', type: 'UNIT_WARRIOR', column: 'Moves', value: 2 },
  { table: 'Units', type: 'UNIT_HORSEMAN', column: 'Moves', value: 4 },
  { table: 'Units', type: 'UNIT_WARRIOR', column: 'Cost', value: 40 },
  { table: 'Units', type: 'UNIT_SWORDSMAN', column: 'Cost', value: 75 },
  { table: 'Units', type: 'UNIT_SWORDSMAN', column: 'PrereqTech', value: 'TECH_IRON_WORKING' },
  { table: 'Units', type: 'UNIT_SWORDSMAN', column: 'ObsoleteTech', value: 'TECH_STEEL' },
  { table: 'Unit_YieldFromKills', type: 'UNIT_CELT_PICTISH_WARRIOR', column: 'Yield', value: 50, where: { YieldType: 'YIELD_FAITH' } },
  { table: 'Units', type: 'UNIT_INQUISITOR', column: 'RequiresEnhancedReligion', value: 1 },
  { table: 'Units', type: 'UNIT_INQUISITOR', column: 'ProhibitsSpread', value: 1 },
  { table: 'Units', type: 'UNIT_SETTLER', column: 'Pillage', value: 0 },
  { table: 'Units', type: 'UNIT_WORKER', column: 'Pillage', value: 0 },
  { table: 'Units', type: 'UNIT_SCIENTIST', column: 'Pillage', value: 0 },
  { table: 'Units', type: 'UNIT_SS_BOOSTER', column: 'Pillage', value: 0 },
  { table: 'Units', type: 'UNIT_GERMAN_LANDSKNECHT', column: 'PurchaseOnly', value: 1 },
  { table: 'Units', type: 'UNIT_GERMAN_LANDSKNECHT', column: 'MoveAfterPurchase', value: 1 },
  { table: 'Units', type: 'UNIT_SETTLER', column: 'UnitArtInfoCulturalVariation', value: 1 },
  { table: 'Units', type: 'UNIT_WORKER', column: 'UnitArtInfoEraVariation', value: 1 },
  { table: 'Units', type: 'UNIT_SCIENTIST', column: 'UnitArtInfoEraVariation', value: 1 },
  { table: 'Units', type: 'UNIT_CARAVAN', column: 'UnitArtInfoEraVariation', value: 1 },
  { table: 'Units', type: 'UNIT_CARGO_SHIP', column: 'UnitArtInfoEraVariation', value: 1 },
  { table: 'Units', type: 'UNIT_GREAT_GENERAL', column: 'DontShowYields', value: 1 },
  { table: 'Units', type: 'UNIT_MONGOLIAN_KHAN', column: 'DontShowYields', value: 1 },
  { table: 'Units', type: 'UNIT_GREAT_ADMIRAL', column: 'DontShowYields', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_ARTILLERY', column: 'PromotionType', value: 'PROMOTION_INDIRECT_FIRE' },
  { table: 'Unit_FreePromotions', type: 'UNIT_MISSIONARY', column: 'PromotionType', value: 'PROMOTION_RIVAL_TERRITORY' },
];
