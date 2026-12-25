/**
 * The UnitPromotions table's friendly fields: every column not in `featured`, placed in a group.
 * Six goal tabs; the level-up columns have their own controls on Basics
 * (src/renderer/src/editors/cloned/promotion.tsx), so their group here is what a tweak shows.
 */

import { RARELY_USED, TAB_NAMES } from '../../vocabulary';
import type { CitedValue, ColumnChoices, TableFields } from './types';
import { n, f, pick } from './build';
import { TECHS, PROMOTIONS, INVISIBLES } from './choices';
import { keyColumnWords, orderPriorityWords } from './keyWords';
import { PROMOTION_DISABLED_HELP_REASON } from '../hiddenReasons';

const KEY_WORDS = keyColumnWords();

/** The Civilopedia sections a promotion can be listed under. */
const PEDIA_SECTIONS: ColumnChoices = {
  options: [
    { value: 'PEDIA_ATTRIBUTES', label: 'Attributes' },
    { value: 'PEDIA_MELEE', label: 'Melee' },
    { value: 'PEDIA_RANGED', label: 'Ranged' },
    { value: 'PEDIA_NAVAL', label: 'Naval' },
    { value: 'PEDIA_AIR', label: 'Air' },
    { value: 'PEDIA_HEAL', label: 'Healing' },
    { value: 'PEDIA_SCOUTING', label: 'Scouting' },
    { value: 'PEDIA_SHARED', label: 'Shared' },
  ],
};

/** The nine "needs one of these first" columns, in order. */
export const PROMOTION_PREREQ_OR_COLUMNS = Array.from({ length: 9 }, (_, i) => `PromotionPrereqOr${i + 1}`);

/** The columns the promotion editor's Basics edits with controls of its own. */
export const PROMOTION_LEVEL_UP_COLUMNS = ['CannotBeChosen', 'LostWithUpgrade', 'TechPrereq', 'PromotionPrereq', ...PROMOTION_PREREQ_OR_COLUMNS];

export const PROMOTIONS_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description', 'Help', 'IconAtlas', 'PortraitIndex'],
  hidden: [
    { column: 'PediaEntry', reason: '5CAM writes it: the title of its Civilopedia page is the promotion’s name.' },
    // The unit panel never shows it for a promotion (PROMOTION_DISABLED_HELP_REASON).
    { column: 'DisabledHelp', reason: PROMOTION_DISABLED_HELP_REASON },
    { column: 'Button', reason: 'Never read for a promotion: no part of the game’s code or screens asks a promotion for it (its picture is its icon).' },
    {
      column: 'Sound',
      reason: /* CvPromotionEntry::GetSound has no caller; UnitPanel.lua 890 */ 'Never played: the game loads it, but nothing asks a promotion for its sound; the unit panel plays its own sound when a promotion is chosen.',
    },
    { column: 'LayerAnimationPath', reason: 'Never read: no part of the game’s code or screens asks a promotion for it.' },
  ],
  tabs: [
    { id: 'basics', label: TAB_NAMES.basics },
    { id: 'combat', label: 'Combat' },
    { id: 'movement', label: 'Movement and sight' },
    { id: 'healing', label: 'Healing and experience' },
    { id: 'air', label: 'Air and sea' },
  ],
  groups: [
    // ── Basics (each has a control of its own there; this group is what a tweak of a promotion shows) ──
    {
      id: 'levelup',
      label: 'Level-up rules',
      numbers: [],
      texts: [
        pick('TechPrereq', 'Offered only after researching', 'The promotion is not offered on level-up until you have researched this technology. Ambush I needs Combustion.', TECHS, 'None: from the start'),
        pick('PromotionPrereq', 'Also needs', 'Must have this as well. Wolfpack II needs Wolfpack I.', PROMOTIONS, 'None'),
        // The nine slots are labelled here (problem messages, the table's coverage), but no editor shows them as
        // boxes: the promotion editor and a tweak both draw them as one "Needs one of these first" list
        // (src/renderer/src/editors/shared/PrereqOrList.tsx) and leave them out of this group.
        // One label for all nine, the list's: the slots are one list on screen, so a problem or the preview names the list.
        // CvUnit.cpp 16886-16995 (canAcquirePromotion).
        ...PROMOTION_PREREQ_OR_COLUMNS.map((c) => pick(c, 'Needs one of these first', 'A unit must already have one of these promotions to take it. For example, Shock II needs Shock I.', PROMOTIONS)),
      ],
      flags: [
        f('CannotBeChosen', 'Only given free (never picked on level-up)', 'Yes: never offered as a level-up choice: a unit, civilization, building, policy or technology gives it.'),
        f('LostWithUpgrade', 'Lost when the unit upgrades', 'Yes: the unit drops it when it upgrades to a new kind.\nUsed for what a kind of unit starts with: the Spearman’s “Bonus vs Mounted (50)” is lost when it upgrades.'),
      ],
      flagsHeading: 'Level-up',
    },
    // ── Combat ──
    {
      id: 'strength',
      label: 'Strength',
      tab: 'combat',
      fold: 'open',
      intro: 'Percent bonuses: +15 makes the unit 15% stronger.',
      numbers: [
        n('CombatPercent', 'Combat strength (%)', 'Applies to attack and defence everywhere. Morale gives +15.'),
        n('AttackMod', 'Attack (%)', 'Wolfpack I gives +25.'),
        n('DefenseMod', 'Defence (%)', 'Survivalism I gives +25.'),
        n('RangedAttackModifier', 'Ranged attack (%)', 'Applies only to its ranged attacks. Weak Ranged Attack uses -50.'),
        n('RangedDefenseMod', 'Defence against ranged attacks (%)', 'Cover I gives +33.'),
        n('CityAttack', 'When attacking a city (%)', 'Siege gives +50.'),
        // CvUnit.cpp 10332 alone reads it, but an attack on a city tile fights the city (CvUnitCombat.cpp 110, 525, 2616), whose
        // strength counts only the garrison's base strength (CvCity.cpp 10331-10380); what is left is shooting down aircraft (CvUnit.cpp 11160).
        n('CityDefense', 'When defending a city (%)', 'Almost no effect: enemies attack the city, not the unit in it. Give a building Defence instead.\nThe city’s strength does not count this either. No promotion of the game uses it.'),
      ],
    },
    {
      id: 'situations',
      label: 'Situations',
      tab: 'combat',
      numbers: [
        // CvUnit.cpp 10043-10056, in the strength of a melee attack only.
        n('FlankAttackModifier', 'Flanking bonus (%)', '50: each friendly unit next to the enemy is worth 15% instead of 10%. Melee only.\nA number below 0 does nothing. Enhanced Flank Attack gives +50.'),
        n('AttackFortifiedMod', 'Against fortified units (%)', 'Volley gives +50.'),
        n('AttackWoundedMod', 'Against damaged units (%)', 'Charge gives +33.'),
        n('AdjacentMod', 'Next to a friendly unit (%)', 'Attack and defence beside a friendly military unit. Not for its own ranged attacks. Discipline gives +15.'),
        n('NearbyEnemyCombatMod', 'Weakens enemies nearby (%)', 'Use a minus number. Haka War Dance: -10 within 1 tile.'),
        n('NearbyEnemyCombatRange', 'Weakens enemies within (tiles)', 'How far the weakening above reaches, at most 2. Haka War Dance: 1.\nThe game looks no further than 2, the same distance a Great General reaches. Feared Elephant uses 1 too.', 0),
        n('CapitalDefenseModifier', 'Combat near your capital (%)', 'Attack and defence, less with each tile away (the box below). Not for ranged attacks. Near Capital Bonus: 30.'),
        n('CapitalDefenseFalloff', 'Combat near your capital, change per tile away', 'A minus number: with -3, a bonus of 30 is gone at 10 tiles. 0: the whole bonus everywhere.'),
        n('ExtraAttacks', 'Extra attacks per turn', 'Turn on “Can move after attacking” too (Movement and sight), or its first attack ends its turn.\nEach attack still costs moves. Blitz gives 1 and has both.', 0),
        // CvUnit.cpp 19991-20035 (CanWithdrawFromMelee).
        n('ExtraWithdrawal', 'Chance to retreat from melee (%)', 'Chance to step back instead of fighting when it is attacked in melee.\nThe game takes off 20 for each move the attacker has beyond 2, and 20 for each of the three tiles behind it that is blocked; with all three blocked it stays. Survivalism III gives 50.', 0),
      ],
    },
    {
      id: 'terrain',
      label: 'Terrain and territory',
      tab: 'combat',
      intro: 'Rough ground is forest, jungle and hills; open ground is the rest, marsh included. What counts is the tile the defender stands on.',
      numbers: [
        n('OpenAttack', 'Attacking on open ground (%)', 'Shock I gives +15.'),
        n('OpenDefense', 'Defending on open ground (%)', 'Shock I gives +15.'),
        n('OpenRangedAttackMod', 'Ranged attack on open ground (%)', 'Accuracy I gives +15.'),
        n('RoughAttack', 'Attacking in rough ground (%)', 'Drill I gives +15.'),
        n('RoughDefense', 'Defending in rough ground (%)', 'Drill I gives +15.'),
        n('RoughRangedAttackMod', 'Ranged attack in rough ground (%)', 'Barrage I gives +15.'),
        n('HillsAttack', 'Attacking on hills (%)', 'No promotion of the game uses it.'),
        n('HillsDefense', 'Defending on hills (%)', 'No promotion of the game uses it.'),
        n('FriendlyLandsModifier', 'In your own territory (%)', 'Attack and defence, whenever it fights in your territory, or on land whose borders are open to you.\nHomeland Guardian (Berber Cavalry) gives +25.'),
        n('FriendlyLandsAttackModifier', 'Attacking in your own territory (%)', 'For a melee attack on a unit in your land. Not for ranged attacks. Patriotic War: 15.\nLand whose borders are open to you counts as yours. It is for an attack on a unit, not on a city.'),
        n('OutsideFriendlyLandsModifier', 'Outside your territory (%)', 'Attack and defence, whenever it fights outside your territory and any land whose borders are open to you.\nForeign Lands Bonus (Foreign Legion) gives +20.'),
      ],
    },
    {
      id: 'rules',
      label: 'Combat rules',
      tab: 'combat',
      flags: [
        f('Blitz', 'Unlimited attacks each turn', 'Yes: it attacks as long as it has moves left, and may move on afterwards.\nEach shot of a ranged unit costs 1 move. No promotion of the game uses it: the Blitz promotion gives one extra attack instead.'),
        f('MustSetUpToRangedAttack', 'Must set up before a ranged attack', 'Siege units: setting up uses a move.'),
        f('RangedSupportFire', 'Fires a ranged shot before a melee attack', 'Before a melee attack on a unit, it shoots at half its melee strength. Not at cities. The Impi has it (Spear Throw).'),
        // CvUnit.cpp 10319-10323, 10711, 11278.
        f('NoDefensiveBonus', 'Gets no defence bonus from terrain', 'Hills, forest and jungle do not help it defend (terrain penalties still count), and it cannot fortify.\nHorsemen, Knights, Catapults and most other mounted and siege units have it (No Defensive Terrain Bonuses).'),
        f('OnlyDefensive', 'Cannot make melee attacks', 'Yes: it can still shoot, as Archers and Catapults do.\nTheirs is the promotion May Not Melee Attack.'),
        // CvUnit.cpp 2527.
        f('CityAttackOnly', 'Can attack only cities', 'It cannot attack units outside a city. The Battering Ram and Siege Tower have it (City Attack Only).'),
        // CvUnit.cpp 2508-2516; 12806-12810: civilians are still captured.
        f('NoCapture', 'Cannot capture cities', 'It cannot take a city.\nIt can still capture Workers, Settlers and the like by moving onto them. The Helicopter Gunship has it (Unable to Capture Cities).'),
        f('CaptureDefeatedEnemy', 'May capture the units it defeats', 'Yes: 10% to 80%, more the stronger it is, for a unit that moves the same way. The Privateer has it.\nIt captures the unit instead of destroying it: a ship can capture a ship. The Sea Beggar has it too (Prize Ships).'),
        f('RangeAttackIgnoreLOS', 'Can shoot over hills and forests', 'Hills, forests and other things in the way do not block its ranged attacks.\nArtillery and the Battleship have it (Indirect Fire).'),
        f('Sapper', 'Helps nearby units attack a city', 'Next to an enemy city, it gives your units within 2 tiles +50% attacking it. The Siege Tower has it (Sapper).'),
        f('HeavyCharge', 'Pushes back the units it attacks', 'If it does more damage than it takes, the defender is pushed back a tile.\nIts attack on a defender with nowhere to go is 50% stronger. The Winged Hussar has it (Heavy Charge).'),
      ],
      flagsHeading: 'Rules',
    },
    // ── Movement and sight ──
    {
      id: 'moves',
      label: 'Moves and sight',
      tab: 'movement',
      fold: 'open',
      numbers: [
        n('MovesChange', 'Extra moves', 'Mobility gives +1.'),
        n('VisibilityChange', 'Sight change (tiles)', 'Sentry gives +1.'),
        n('RangeChange', 'Range change (tiles)', 'Range gives +1.'),
      ],
      flags: [
        f('IgnoreTerrainCost', 'Every tile costs 1 move, whatever is on it', 'Forest, jungle, hills and rivers cost it no extra moves; roads still speed it up.\nThe Scout and Minuteman have it (Ignores Terrain Cost).'),
        // CvUnitMovement.cpp 140, 222-234 (CostsOnlyOne).
        f('FlatMovementCost', 'Every tile costs 1 move, even on roads', 'Forest, hills and rivers cost it no extra, but roads and railways do not speed it up either.\nThe Helicopter Gunship has it (All Tiles Cost 1 Move).'),
        f('HillsDoubleMove', 'Moves twice as far on hills', 'Entering a hill costs it half the usual moves. The Norwegian Ski Infantry has it.'),
        f('River', 'No penalty for attacking across a river', 'Without it, attacking across a river costs -20%.\nCrossing a river still costs moves. The Marine and Berserker have it (Amphibious).'),
        f('Amphib', 'No penalty for attacking from the water', 'Without it, a land unit attacking from the water onto land gets -50%.\nThe Marine and Berserker have it (Amphibious).'),
        f('IgnoreZOC', 'Can move past enemy units without stopping', 'Lightning Warfare gives it.'),
        f('EnemyRoute', 'Can use enemy roads', 'Enemy roads and railways normally do nothing for your units; with this they do. No promotion of the game uses it.'),
        f('CanMoveAfterAttacking', 'Can move after attacking', 'Without it, attacking ends the unit’s turn.\nHorsemen, Knights, Tanks and most other mounted and armoured units have it.'),
        f('RoughTerrainEndsTurn', 'Rough ground ends its move', 'Entering forest, jungle or hills uses up all its moves, except along a road. The Chariot Archer has it.'),
        f('FreePillageMoves', 'Pillaging costs no moves', 'Pillaging normally costs 1 move.\nThe Sipahi, Paratrooper and Pictish Warrior have it (No Movement Cost to Pillage).'),
        f('RivalTerritory', 'Can enter rival territory freely', 'Yes: without open borders, even in peace. Missionaries have it.\nCity-states do not mind it in their land. Great Prophets have it too (“Can Enter Rival Territory”).'),
      ],
      flagsHeading: 'Movement',
    },
    {
      id: 'embark',
      label: 'Embarking and sea moves',
      tab: 'movement',
      numbers: [
        n('EmbarkExtraVisibility', 'Extra sight while embarked (tiles)', 'Added to its sight only while embarked; its usual sight bonuses do not count on water.\nExtra Sight While Embarked (Marine) gives +2.'),
        n('EmbarkDefenseModifier', 'Defence while embarked (%)', 'Added to its defence while embarked; only a plus number counts.\nEmbarkation with Defence (Marine, Conquistador) gives +100.'),
        n('ExtraNavalMovement', 'Extra moves at sea', 'For a ship, or for a land unit while embarked. Naval Movement gives +2.'),
      ],
      flags: [
        f('AllowsEmbarkation', 'Can go onto water (embark)', 'Your land units are given the Embarkation promotion, which sets this, once you research Optics.'),
        f('EmbarkedAllWater', 'Can go onto deep ocean too', 'While embarked it can enter deep ocean before Astronomy. “Embarkation with Ocean Movement” sets it.'),
      ],
      flagsHeading: 'Embarking',
    },
    // ── Healing and experience ──
    {
      id: 'heal',
      label: 'Healing',
      tab: 'healing',
      fold: 'open',
      intro: 'Units have 100 hit points.',
      numbers: [
        n('EnemyHealChange', 'Extra healing per turn in enemy land', 'Hit points added to what it heals each turn in enemy land, normally 10. Survivalism I gives +5.'),
        n('NeutralHealChange', 'Extra healing per turn in neutral land', 'Hit points on top of the usual 10, in land that is neither yours nor an enemy’s. Survivalism I gives +5.'),
        n('FriendlyHealChange', 'Extra healing per turn in your land', 'Hit points on top of the usual 20. The Immortal: 10.\nLand whose borders are open to you counts too. The Immortal’s promotion is Heals at Double Rate.'),
        // CvUnit.cpp 4797-4812: the units of the team on the tile, the healed one too.
        n('SameTileHealChange', 'Heals units on its tile (hit points)', 'Extra healing for itself and your units there. Only the best such bonus counts. No promotion of the game uses it.'),
        n('AdjacentTileHealChange', 'Heals units next to it (hit points)', 'Medic gives 5.'),
        n('HPHealedIfDestroyEnemy', 'Heals on a kill (hit points)', 'The Janissary heals 50.', 0),
      ],
      flags: [
        // CvPlayer.cpp 4451-4465 (DoUnitReset).
        f('AlwaysHeal', 'Heals every turn, even after acting', 'Normally a unit heals only on turns it did not act. The Carolean’s March promotion gives it.'),
        f('HealOutsideFriendly', 'Can heal outside your territory', 'For ships: they normally heal only in your land, or where borders are open to you. The Sea Beggar has it (Supply).'),
        f('HealOnPillage', 'Heals fully when it pillages', 'Yes: pillaging an improvement heals it completely, not just 25 hit points.\nPillaging a road heals nothing. No promotion of the game uses it.'),
        // CvUnit.cpp 8750-8764, 17019-17023.
        f('InstaHeal', 'Heals at once instead of being kept', 'Yes: choosing it heals 50 hit points and uses up the level-up. Only for a damaged unit.\nThe unit does not keep the promotion. Heal Instantly sets it.'),
        f('HealIfDestroyExcludesBarbarians', 'No healing for killing barbarians', 'With “Heals on a kill” set, killing a barbarian unit does not heal it. The Janissary has both.'),
      ],
      flagsHeading: 'Healing',
    },
    {
      id: 'damage',
      label: 'Damage it takes in foreign land',
      tab: 'healing',
      numbers: [
        n('EnemyDamage', 'Hit points it loses each turn in enemy land', 'Harms this unit, not its enemies, if the chance below comes up. Enemy Blade: 20.\nThe Enemy Blade is a random result of the Mystic Blade.'),
        n('EnemyDamageChance', 'Chance it loses them in enemy land (%)', 'Rolled each turn it is in enemy land. Enemy Blade uses 100.'),
        n('NeutralDamage', 'Hit points it loses each turn in neutral land', 'Harms this unit, if the chance below comes up.\nNeutral land is neither yours nor an enemy’s. No promotion of the game uses it.'),
        n('NeutralDamageChance', 'Chance it loses them in neutral land (%)', 'Rolled each turn it is in neutral land. No promotion of the game uses it.'),
      ],
    },
    {
      id: 'experience',
      label: 'Experience and rewards',
      tab: 'healing',
      numbers: [
        n('ExperiencePercent', 'Experience gained (%)', 'Quick Study gives +50.'),
        n('UpgradeDiscount', 'Upgrade cost discount (%)', 'Percent off the gold it costs to upgrade this unit. No promotion of the game uses it.'),
        n('GreatGeneralModifier', 'Great General points (%)', 'Added to the Great General points this land unit earns in battle.\nGreat Generals I gives +50 (Companion Cavalry, Keshik), Great Generals II +100 (Samurai).'),
        n('GoldenAgeValueFromKills', 'Golden age points from kills (% of the enemy’s strength)', '100 is as many points as the beaten unit’s strength. The Minuteman has 100.\nIts melee or ranged strength counts, whichever is higher. The Pracinha has 100 too.'),
        n('CityAttackPlunderModifier', 'Gold from damaging cities (% of the damage)', 'Stolen by each melee attack that does not take the city. Coastal Raider I: 33. Ranged attacks steal nothing.'),
      ],
    },
    // ── Air and sea ──
    {
      id: 'aircraft',
      label: 'Aircraft and interception',
      tab: 'air',
      numbers: [
        n('InterceptionCombatModifier', 'Strength when intercepting (%)', 'Interception I gives +33.'),
        n('InterceptionDefenseDamageModifier', 'Damage taken when intercepted (%)', 'Evasion gives -50.'),
        n('AirSweepCombatModifier', 'Strength in air sweeps (%)', 'Dogfighting I gives +33.'),
        // CvUnit.cpp 11898-11902.
        n('InterceptChanceChange', 'Chance to intercept (%)', 'A unit’s chance to intercept aircraft comes only from promotions like this. The Fighter has Interception (100).'),
        n('NumInterceptionChange', 'Extra interceptions per turn', 'A unit can intercept once a turn; this adds more. Sortie gives +1.', 0),
        n('EvasionChange', 'Chance to dodge interception (%)', 'Chance it slips past an enemy interceptor untouched. The Stealth Bomber starts with Evasion (100).'),
        n('DropRange', 'Paradrop range (tiles)', 'How far it can paradrop from a tile in your own land, before it moves that turn.\nMay Paradrop (Paratrooper) gives 9, Skyranger (XCOM Squad) 40.', 0),
      ],
      flags: [
        f('AirSweepCapable', 'Can make air sweeps', 'An air sweep attacks a tile ahead of your bombers to fight the enemy interceptors there.\nThe Fighter, Triplane and Jet Fighter have it (Air Sweep).'),
        f('NukeImmune', 'Not hurt by nuclear weapons', 'It takes no damage from nuclear attacks, even on the tile that is hit. No promotion of the game uses it.'),
      ],
      flagsHeading: 'Air',
    },
    {
      id: 'carry',
      label: 'Carrying',
      tab: 'air',
      numbers: [n('CargoChange', 'Extra units it can carry', 'Flight Deck I gives +1.')],
    },
    {
      id: 'stealth',
      label: 'Hidden units',
      tab: 'air',
      // CvUnit.cpp 11796-11826 (isInvisible).
      intro: 'Submarines are hidden; only units that can see them find them.',
      texts: [
        pick('Invisible', 'Hidden as', 'Only units that can see this kind see it, as the Submarine. The first such promotion counts.', INVISIBLES, 'None: not hidden'),
        pick('SeeInvisible', 'Can see hidden units of type', 'The Destroyer, Submarine, Nuclear Submarine and Missile Cruiser can see submarines (Can See Submarines).', INVISIBLES, 'None'),
      ],
    },
    // ── More settings ──
    {
      id: 'leadership',
      label: 'Great General and Admiral',
      // CvUnit.cpp 9896-9904, 15349-15380.
      numbers: [n('GreatGeneralCombatModifier', 'Extra Great General bonus (%)', 'Added on top of the Great General bonus, only while a Great General stands on its tile.\nThe Hakkapeliitta has +15 (Great General Combat Bonus).')],
      flags: [
        f('GreatGeneral', 'Acts as a Great General', 'Your units within 2 tiles get the Great General bonus from it, land with land. The Great General and Khan have it.'),
        f('GreatAdmiral', 'Acts as a Great Admiral', 'Your ships within 2 tiles get the bonus a Great General gives land units. The Great Admiral has it.'),
        f('GreatGeneralReceivesMovement', 'A Great General on its tile moves as far as it does', 'A Great General on the same tile can keep up with it. The Hakkapeliitta has it (Transfer Movement to General).'),
        f('IgnoreGreatGeneralBenefit', 'Gets no Great General bonus', 'It gets no bonus from nearby Great Generals or Great Admirals. No promotion of the game uses it.'),
      ],
      flagsHeading: 'Leaders',
    },
    {
      id: 'missions',
      label: 'Trade missions and religion',
      numbers: [
        n('TradeMissionInfluenceModifier', 'Trade mission influence (%)', 'Added to the city-state influence its trade mission gives, normally 30.\nTrade Mission Bonus (Merchant of Venice) gives +100.'),
        n('TradeMissionGoldModifier', 'Trade mission gold (%)', 'Added to the gold its trade mission gives. Trade Mission Bonus (Merchant of Venice) gives +100.'),
        n('ReligiousStrengthLossRivalTerritory', 'Religious strength lost in rival land (%)', 'Each turn without open borders; at nothing left, the unit is gone. The Missionary: 25.\nIt is a share of its full religious strength, lost in another player’s land. City-states do not count. The Missionary’s promotion is Unwelcome Evangelist.'),
      ],
    },
    // Keyboard shortcuts: its keys, as every key table's (./keyWords.ts), on Basics (a
    // promotion's editor has its six tabs). No game promotion has one; the game reads them as it reads a command's
    // (CvHotKeyInfo::CacheResults, CvInfos.cpp 491-520): a promotion is an action the unit panel offers.
    {
      id: 'key',
      label: 'Keyboard key',
      tab: 'basics',
      first: ['texts', 'flags'],
      texts: [KEY_WORDS.texts[0]!],
      flags: KEY_WORDS.flags.slice(0, 3),
      numbers: [KEY_WORDS.numbers[0]!],
    },
    {
      id: 'key-alt',
      label: 'Second key',
      tab: 'basics',
      first: ['texts', 'flags'],
      texts: [KEY_WORDS.texts[1]!],
      flags: KEY_WORDS.flags.slice(3),
      numbers: [KEY_WORDS.numbers[1]!],
    },
    {
      id: 'rare',
      label: RARELY_USED,
      numbers: [
        { ...orderPriorityWords(false), hint: 'Its button comes before those with a lower number.\nOf two actions with the same key and priority, the one with the higher number is done.' },
        // CvUnitMovement.cpp 38-60: at least 1, then the river on top.
        n('MoveDiscountChange', 'Movement cost discount', '1: forest, jungle and hills cost 1 move instead of 2. Never below 1.\nRivers still cost extra. No promotion of the game uses it.'),
      ],
      texts: [pick('PediaType', 'Civilopedia section', 'Which list of the Civilopedia shows it. Most of the game’s are under Attributes; Shock I is under Melee.', PEDIA_SECTIONS, 'None: on no list')],
      flags: [
        f('HoveringUnit', 'Hovers over water and land', 'Like the Helicopter Gunship: it crosses mountains, and ending a turn on one costs it 50 hit points.\nIt crosses coast water (not deep ocean) too, until its owner researches Optics: a land unit whose combat type can embark then does so there, as any other.'),
        f('CanMoveImpassable', 'Can enter impassable tiles', 'Such as ice and most natural wonders; mountains are a separate rule.\nSubmarines have it (May Enter Ice Tiles).'),
        f('CanMoveAllTerrain', 'Can move on any terrain', 'It moves over land, water and mountains alike, without embarking. No promotion of the game uses it.'),
        f('Recon', 'Reveals the land around where it is based', 'At the start of each turn it reveals the land within 6 tiles of where it is. The Fighter has it.\nThe Triplane and Stealth Bomber have it too (Air Recon).'),
        f('NoRevealMap', 'Cannot move where it would uncover new land', 'It may not step onto a tile from which it would see unexplored land. No promotion of the game uses it.'),
        f('HiddenNationality', 'Hides whose unit it is', 'Other players see it as a barbarian unit, except inside a city. No promotion of the game uses it.'),
        f('AlwaysHostile', 'Always hostile', 'Yes: others treat it as a barbarian outside cities, and it needs no war to attack. In play: not tried in a game yet.\nOutside cities it can attack other players’ units that way. No promotion of the game uses it.'),
        f(
          'NotWithUpgrade',
          'Not given to units upgraded into its kind',
          'Yes: only newly made units of a kind that starts with it get it, not upgraded ones.\nOne the old unit already had is kept all the same (see “Lost when the unit upgrades”).'
        ),
        f('HasPostCombatPromotions', 'Gets a random promotion after combat', 'Yes: after its first fight, the unit swaps this promotion for one from the list below.\nEverything else this promotion gives goes too. The new one is picked at random; with an empty list the unit just loses this one. The Mystic Blade does this.'),
        // CvPromotionClasses.cpp 1935, 1955-1970.
        f(
          'PostCombatPromotionsExclusive',
          'After-combat promotions only one unit at a time',
          'Yes: each random promotion goes to one unit of a player at a time.\nIt is picked only among those no unit of the same player has yet. With all of them taken, it picks none. No promotion of the game has it.'
        ),
        // CvUnit.cpp canPromote 8694-8705, lead 8778-8800. lead(-1) fails (8789-8792), and the
        // unit panel's Lead order carries no unit; no computer player gives the order (MISSION_LEAD is pushed nowhere in the
        // DLL), and no shipped Lua handles BUTTONPOPUP_LEADUNIT (registered only, CvLuaEnums.cpp 95). So only a script can (G468).
        f(
          'Leader',
          'Given only by a leading unit (needs a script)',
          'Yes: without a script of your own, no unit ever gets it.\nIt can never be earned or picked on level-up, and taking it does not raise the unit’s level; a unit gets it only when a unit whose “Promotion it gives units it leads” names it leads that unit. In the game, very likely nothing can make a unit lead: the Lead order on the unit panel names no unit to lead, so it fails, computer players never give it, and no screen asks which unit to lead. No promotion or unit of the game uses this.'
        ),
      ],
      flagsHeading: 'Rare',
    },
  ],
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'UnitPromotions', type: 'PROMOTION_WOLFPACK_2', column: 'PromotionPrereq', value: 'PROMOTION_WOLFPACK_1' },
  { table: 'UnitPromotions', type: 'PROMOTION_SHOCK_2', column: 'PromotionPrereqOr1', value: 'PROMOTION_SHOCK_1' },
  { table: 'UnitPromotions', type: 'PROMOTION_MORALE', column: 'CombatPercent', value: 15 },
  { table: 'UnitPromotions', type: 'PROMOTION_WOLFPACK_1', column: 'AttackMod', value: 25 },
  { table: 'UnitPromotions', type: 'PROMOTION_SURVIVALISM_1', column: 'DefenseMod', value: 25 },
  { table: 'UnitPromotions', type: 'PROMOTION_COVER_1', column: 'RangedDefenseMod', value: 33 },
  { table: 'UnitPromotions', type: 'PROMOTION_SIEGE', column: 'CityAttack', value: 50 },
  { table: 'UnitPromotions', type: 'PROMOTION_FLANK_ATTACK_BONUS', column: 'FlankAttackModifier', value: 50 },
  { table: 'UnitPromotions', type: 'PROMOTION_VOLLEY', column: 'AttackFortifiedMod', value: 50 },
  { table: 'UnitPromotions', type: 'PROMOTION_CHARGE', column: 'AttackWoundedMod', value: 33 },
  { table: 'UnitPromotions', type: 'PROMOTION_ADJACENT_BONUS', column: 'AdjacentMod', value: 15 },
  { table: 'UnitPromotions', type: 'PROMOTION_HAKA_WAR_DANCE', column: 'NearbyEnemyCombatMod', value: -10 },
  { table: 'UnitPromotions', type: 'PROMOTION_HAKA_WAR_DANCE', column: 'NearbyEnemyCombatRange', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_DEFEND_NEAR_CAPITAL', column: 'CapitalDefenseModifier', value: 30 },
  { table: 'UnitPromotions', type: 'PROMOTION_DEFEND_NEAR_CAPITAL', column: 'CapitalDefenseFalloff', value: -3 },
  { table: 'UnitPromotions', type: 'PROMOTION_BLITZ', column: 'ExtraAttacks', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_SURVIVALISM_3', column: 'ExtraWithdrawal', value: 50 },
  { table: 'UnitPromotions', type: 'PROMOTION_SHOCK_1', column: 'OpenAttack', value: 15 },
  { table: 'UnitPromotions', type: 'PROMOTION_SHOCK_1', column: 'OpenDefense', value: 15 },
  { table: 'UnitPromotions', type: 'PROMOTION_ACCURACY_1', column: 'OpenRangedAttackMod', value: 15 },
  { table: 'UnitPromotions', type: 'PROMOTION_DRILL_1', column: 'RoughAttack', value: 15 },
  { table: 'UnitPromotions', type: 'PROMOTION_DRILL_1', column: 'RoughDefense', value: 15 },
  { table: 'UnitPromotions', type: 'PROMOTION_BARRAGE_1', column: 'RoughRangedAttackMod', value: 15 },
  { table: 'UnitPromotions', type: 'PROMOTION_MOBILITY', column: 'MovesChange', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_SENTRY', column: 'VisibilityChange', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_RANGE', column: 'RangeChange', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_LIGHTNING_WARFARE', column: 'IgnoreZOC', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_MEDIC', column: 'AdjacentTileHealChange', value: 5 },
  { table: 'UnitPromotions', type: 'PROMOTION_HEAL_IF_DESTROY_ENEMY', column: 'HPHealedIfDestroyEnemy', value: 50 },
  { table: 'UnitPromotions', type: 'PROMOTION_GAIN_EXPERIENCE', column: 'ExperiencePercent', value: 50 },
  { table: 'UnitPromotions', type: 'PROMOTION_COASTAL_RAIDER_1', column: 'CityAttackPlunderModifier', value: 33 },
  { table: 'UnitPromotions', type: 'PROMOTION_INTERCEPTION_1', column: 'InterceptionCombatModifier', value: 33 },
  { table: 'UnitPromotions', type: 'PROMOTION_EVASION', column: 'InterceptionDefenseDamageModifier', value: -50 },
  { table: 'UnitPromotions', type: 'PROMOTION_DOGFIGHTING_1', column: 'AirSweepCombatModifier', value: 33 },
  { table: 'UnitPromotions', type: 'PROMOTION_FLIGHT_DECK_1', column: 'CargoChange', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_MYSTIC_BLADE', column: 'HasPostCombatPromotions', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_AMBUSH_1', column: 'TechPrereq', value: 'TECH_COMBUSTION' },
  { table: 'UnitPromotions', type: 'PROMOTION_ANTI_MOUNTED_I', column: 'LostWithUpgrade', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_SPEARMAN', column: 'PromotionType', value: 'PROMOTION_ANTI_MOUNTED_I' },
  { table: 'UnitPromotions', type: 'PROMOTION_WEAK_RANGED', column: 'RangedAttackModifier', value: -50 },
  { table: 'UnitPromotions', type: 'PROMOTION_FEARED_ELEPHANT', column: 'NearbyEnemyCombatRange', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_HOMELAND_GUARDIAN', column: 'FriendlyLandsModifier', value: 25 },
  { table: 'Unit_FreePromotions', type: 'UNIT_BERBER_CAVALRY', column: 'PromotionType', value: 'PROMOTION_HOMELAND_GUARDIAN' },
  { table: 'UnitPromotions', type: 'PROMOTION_NATIONALISM', column: 'FriendlyLandsAttackModifier', value: 15 },
  { table: 'UnitPromotions', type: 'PROMOTION_FOREIGN_LANDS', column: 'OutsideFriendlyLandsModifier', value: 20 },
  { table: 'Unit_FreePromotions', type: 'UNIT_FRENCH_FOREIGNLEGION', column: 'PromotionType', value: 'PROMOTION_FOREIGN_LANDS' },
  { table: 'UnitPromotions', type: 'PROMOTION_ANTI_GUNPOWDER', column: 'RangedSupportFire', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_ZULU_IMPI', column: 'PromotionType', value: 'PROMOTION_ANTI_GUNPOWDER' },
  { table: 'UnitPromotions', type: 'PROMOTION_NO_DEFENSIVE_BONUSES', column: 'NoDefensiveBonus', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_HORSEMAN', column: 'PromotionType', value: 'PROMOTION_NO_DEFENSIVE_BONUSES' },
  { table: 'Unit_FreePromotions', type: 'UNIT_KNIGHT', column: 'PromotionType', value: 'PROMOTION_NO_DEFENSIVE_BONUSES' },
  { table: 'Unit_FreePromotions', type: 'UNIT_CATAPULT', column: 'PromotionType', value: 'PROMOTION_NO_DEFENSIVE_BONUSES' },
  { table: 'UnitPromotions', type: 'PROMOTION_ONLY_DEFENSIVE', column: 'OnlyDefensive', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_ARCHER', column: 'PromotionType', value: 'PROMOTION_ONLY_DEFENSIVE' },
  { table: 'Unit_FreePromotions', type: 'UNIT_CATAPULT', column: 'PromotionType', value: 'PROMOTION_ONLY_DEFENSIVE' },
  { table: 'UnitPromotions', type: 'PROMOTION_ONLY_ATTACKS_CITIES', column: 'CityAttackOnly', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_HUN_BATTERING_RAM', column: 'PromotionType', value: 'PROMOTION_ONLY_ATTACKS_CITIES' },
  { table: 'Unit_FreePromotions', type: 'UNIT_ASSYRIAN_SIEGE_TOWER', column: 'PromotionType', value: 'PROMOTION_ONLY_ATTACKS_CITIES' },
  { table: 'UnitPromotions', type: 'PROMOTION_NO_CAPTURE', column: 'NoCapture', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_HELICOPTER_GUNSHIP', column: 'PromotionType', value: 'PROMOTION_NO_CAPTURE' },
  { table: 'UnitPromotions', type: 'PROMOTION_PRIZE_SHIPS', column: 'CaptureDefeatedEnemy', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_PRIVATEER', column: 'PromotionType', value: 'PROMOTION_PRIZE_SHIPS' },
  { table: 'Unit_FreePromotions', type: 'UNIT_DUTCH_SEA_BEGGAR', column: 'PromotionType', value: 'PROMOTION_PRIZE_SHIPS' },
  { table: 'Defines', type: 'COMBAT_CAPTURE_MIN_CHANCE', column: 'Value', value: 10 },
  { table: 'Defines', type: 'COMBAT_CAPTURE_MAX_CHANCE', column: 'Value', value: 80 },
  { table: 'UnitPromotions', type: 'PROMOTION_INDIRECT_FIRE', column: 'RangeAttackIgnoreLOS', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_ARTILLERY', column: 'PromotionType', value: 'PROMOTION_INDIRECT_FIRE' },
  { table: 'Unit_FreePromotions', type: 'UNIT_BATTLESHIP', column: 'PromotionType', value: 'PROMOTION_INDIRECT_FIRE' },
  { table: 'UnitPromotions', type: 'PROMOTION_SAPPER', column: 'Sapper', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_ASSYRIAN_SIEGE_TOWER', column: 'PromotionType', value: 'PROMOTION_SAPPER' },
  { table: 'Defines', type: 'SAPPER_BONUS_RANGE', column: 'Value', value: 2 },
  { table: 'Defines', type: 'SAPPED_CITY_ATTACK_MODIFIER', column: 'Value', value: 50 },
  { table: 'UnitPromotions', type: 'PROMOTION_HEAVY_CHARGE', column: 'HeavyCharge', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_POLISH_WINGED_HUSSAR', column: 'PromotionType', value: 'PROMOTION_HEAVY_CHARGE' },
  { table: 'UnitPromotions', type: 'PROMOTION_IGNORE_TERRAIN_COST', column: 'IgnoreTerrainCost', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_SCOUT', column: 'PromotionType', value: 'PROMOTION_IGNORE_TERRAIN_COST' },
  { table: 'Unit_FreePromotions', type: 'UNIT_AMERICAN_MINUTEMAN', column: 'PromotionType', value: 'PROMOTION_IGNORE_TERRAIN_COST' },
  { table: 'UnitPromotions', type: 'PROMOTION_FLAT_MOVEMENT_COST', column: 'FlatMovementCost', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_HELICOPTER_GUNSHIP', column: 'PromotionType', value: 'PROMOTION_FLAT_MOVEMENT_COST' },
  { table: 'UnitPromotions', type: 'PROMOTION_SKI_INFANTRY', column: 'HillsDoubleMove', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_DANISH_SKI_INFANTRY', column: 'PromotionType', value: 'PROMOTION_SKI_INFANTRY' },
  { table: 'UnitPromotions', type: 'PROMOTION_AMPHIBIOUS', column: 'River', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_AMPHIBIOUS', column: 'Amphib', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_MARINE', column: 'PromotionType', value: 'PROMOTION_AMPHIBIOUS' },
  { table: 'Unit_FreePromotions', type: 'UNIT_DANISH_BERSERKER', column: 'PromotionType', value: 'PROMOTION_AMPHIBIOUS' },
  { table: 'Defines', type: 'RIVER_ATTACK_MODIFIER', column: 'Value', value: -20 },
  { table: 'Defines', type: 'AMPHIB_ATTACK_MODIFIER', column: 'Value', value: -50 },
  { table: 'UnitPromotions', type: 'PROMOTION_CAN_MOVE_AFTER_ATTACKING', column: 'CanMoveAfterAttacking', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_HORSEMAN', column: 'PromotionType', value: 'PROMOTION_CAN_MOVE_AFTER_ATTACKING' },
  { table: 'Unit_FreePromotions', type: 'UNIT_KNIGHT', column: 'PromotionType', value: 'PROMOTION_CAN_MOVE_AFTER_ATTACKING' },
  { table: 'Unit_FreePromotions', type: 'UNIT_TANK', column: 'PromotionType', value: 'PROMOTION_CAN_MOVE_AFTER_ATTACKING' },
  { table: 'UnitPromotions', type: 'PROMOTION_ROUGH_TERRAIN_ENDS_TURN', column: 'RoughTerrainEndsTurn', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_CHARIOT_ARCHER', column: 'PromotionType', value: 'PROMOTION_ROUGH_TERRAIN_ENDS_TURN' },
  { table: 'UnitPromotions', type: 'PROMOTION_FREE_PILLAGE_MOVES', column: 'FreePillageMoves', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_OTTOMAN_SIPAHI', column: 'PromotionType', value: 'PROMOTION_FREE_PILLAGE_MOVES' },
  { table: 'Unit_FreePromotions', type: 'UNIT_PARATROOPER', column: 'PromotionType', value: 'PROMOTION_FREE_PILLAGE_MOVES' },
  { table: 'Unit_FreePromotions', type: 'UNIT_CELT_PICTISH_WARRIOR', column: 'PromotionType', value: 'PROMOTION_FREE_PILLAGE_MOVES' },
  { table: 'UnitPromotions', type: 'PROMOTION_RIVAL_TERRITORY', column: 'RivalTerritory', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_MISSIONARY', column: 'PromotionType', value: 'PROMOTION_RIVAL_TERRITORY' },
  { table: 'Unit_FreePromotions', type: 'UNIT_PROPHET', column: 'PromotionType', value: 'PROMOTION_RIVAL_TERRITORY' },
  { table: 'UnitPromotions', type: 'PROMOTION_EMBARKED_SIGHT', column: 'EmbarkExtraVisibility', value: 2 },
  { table: 'Unit_FreePromotions', type: 'UNIT_MARINE', column: 'PromotionType', value: 'PROMOTION_EMBARKED_SIGHT' },
  { table: 'UnitPromotions', type: 'PROMOTION_DEFENSIVE_EMBARKATION', column: 'EmbarkDefenseModifier', value: 100 },
  { table: 'Unit_FreePromotions', type: 'UNIT_MARINE', column: 'PromotionType', value: 'PROMOTION_DEFENSIVE_EMBARKATION' },
  { table: 'Unit_FreePromotions', type: 'UNIT_SPANISH_CONQUISTADOR', column: 'PromotionType', value: 'PROMOTION_DEFENSIVE_EMBARKATION' },
  { table: 'UnitPromotions', type: 'PROMOTION_OCEAN_MOVEMENT', column: 'ExtraNavalMovement', value: 2 },
  { table: 'UnitPromotions', type: 'PROMOTION_EMBARKATION', column: 'AllowsEmbarkation', value: 1 },
  { table: 'Technologies', type: 'TECH_OPTICS', column: 'AllowsEmbarking', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_ALLWATER_EMBARKATION', column: 'EmbarkedAllWater', value: 1 },
  { table: 'Technologies', type: 'TECH_ASTRONOMY', column: 'EmbarkedAllWaterPassage', value: 1 },
  { table: 'Defines', type: 'ENEMY_HEAL_RATE', column: 'Value', value: 10 },
  { table: 'Defines', type: 'NEUTRAL_HEAL_RATE', column: 'Value', value: 10 },
  { table: 'Defines', type: 'FRIENDLY_HEAL_RATE', column: 'Value', value: 20 },
  { table: 'UnitPromotions', type: 'PROMOTION_SURVIVALISM_1', column: 'EnemyHealChange', value: 5 },
  { table: 'UnitPromotions', type: 'PROMOTION_SURVIVALISM_1', column: 'NeutralHealChange', value: 5 },
  { table: 'UnitPromotions', type: 'PROMOTION_FASTER_HEAL', column: 'FriendlyHealChange', value: 10 },
  { table: 'Unit_FreePromotions', type: 'UNIT_PERSIAN_IMMORTAL', column: 'PromotionType', value: 'PROMOTION_FASTER_HEAL' },
  { table: 'UnitPromotions', type: 'PROMOTION_MARCH', column: 'AlwaysHeal', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_SWEDISH_CAROLEAN', column: 'PromotionType', value: 'PROMOTION_MARCH' },
  { table: 'UnitPromotions', type: 'PROMOTION_SUPPLY', column: 'HealOutsideFriendly', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_DUTCH_SEA_BEGGAR', column: 'PromotionType', value: 'PROMOTION_SUPPLY' },
  { table: 'Defines', type: 'PILLAGE_HEAL_AMOUNT', column: 'Value', value: 25 },
  { table: 'Defines', type: 'INSTA_HEAL_RATE', column: 'Value', value: 50 },
  { table: 'UnitPromotions', type: 'PROMOTION_INSTA_HEAL', column: 'InstaHeal', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_HEAL_IF_DESTROY_ENEMY', column: 'HealIfDestroyExcludesBarbarians', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_OTTOMAN_JANISSARY', column: 'PromotionType', value: 'PROMOTION_HEAL_IF_DESTROY_ENEMY' },
  { table: 'UnitPromotions', type: 'PROMOTION_ENEMY_BLADE', column: 'EnemyDamage', value: 20 },
  { table: 'UnitPromotions', type: 'PROMOTION_ENEMY_BLADE', column: 'EnemyDamageChance', value: 100 },
  { table: 'UnitPromotions_PostCombatRandomPromotion', type: 'PROMOTION_MYSTIC_BLADE', column: 'NewPromotion', value: 'PROMOTION_ENEMY_BLADE' },
  { table: 'UnitPromotions', type: 'PROMOTION_SPAWN_GENERALS_I', column: 'GreatGeneralModifier', value: 50 },
  { table: 'UnitPromotions', type: 'PROMOTION_SPAWN_GENERALS_II', column: 'GreatGeneralModifier', value: 100 },
  { table: 'Unit_FreePromotions', type: 'UNIT_GREEK_COMPANIONCAVALRY', column: 'PromotionType', value: 'PROMOTION_SPAWN_GENERALS_I' },
  { table: 'Unit_FreePromotions', type: 'UNIT_MONGOLIAN_KESHIK', column: 'PromotionType', value: 'PROMOTION_SPAWN_GENERALS_I' },
  { table: 'Unit_FreePromotions', type: 'UNIT_JAPANESE_SAMURAI', column: 'PromotionType', value: 'PROMOTION_SPAWN_GENERALS_II' },
  { table: 'UnitPromotions', type: 'PROMOTION_GOLDEN_AGE_POINTS', column: 'GoldenAgeValueFromKills', value: 100 },
  { table: 'Unit_FreePromotions', type: 'UNIT_AMERICAN_MINUTEMAN', column: 'PromotionType', value: 'PROMOTION_GOLDEN_AGE_POINTS' },
  { table: 'Unit_FreePromotions', type: 'UNIT_BRAZILIAN_PRACINHA', column: 'PromotionType', value: 'PROMOTION_GOLDEN_AGE_POINTS' },
  { table: 'UnitPromotions', type: 'PROMOTION_INTERCEPTION_IV', column: 'InterceptChanceChange', value: 100 },
  { table: 'Unit_FreePromotions', type: 'UNIT_FIGHTER', column: 'PromotionType', value: 'PROMOTION_INTERCEPTION_IV' },
  { table: 'UnitPromotions', type: 'PROMOTION_SORTIE', column: 'NumInterceptionChange', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_EVASION_II', column: 'EvasionChange', value: 100 },
  { table: 'Unit_FreePromotions', type: 'UNIT_STEALTH_BOMBER', column: 'PromotionType', value: 'PROMOTION_EVASION_II' },
  { table: 'UnitPromotions', type: 'PROMOTION_PARADROP', column: 'DropRange', value: 9 },
  { table: 'UnitPromotions', type: 'PROMOTION_EXTENDED_PARADROP', column: 'DropRange', value: 40 },
  { table: 'Unit_FreePromotions', type: 'UNIT_PARATROOPER', column: 'PromotionType', value: 'PROMOTION_PARADROP' },
  { table: 'Unit_FreePromotions', type: 'UNIT_XCOM_SQUAD', column: 'PromotionType', value: 'PROMOTION_EXTENDED_PARADROP' },
  { table: 'UnitPromotions', type: 'PROMOTION_AIR_SWEEP', column: 'AirSweepCapable', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_FIGHTER', column: 'PromotionType', value: 'PROMOTION_AIR_SWEEP' },
  { table: 'Unit_FreePromotions', type: 'UNIT_TRIPLANE', column: 'PromotionType', value: 'PROMOTION_AIR_SWEEP' },
  { table: 'Unit_FreePromotions', type: 'UNIT_JET_FIGHTER', column: 'PromotionType', value: 'PROMOTION_AIR_SWEEP' },
  { table: 'UnitPromotions', type: 'PROMOTION_INVISIBLE_SUBMARINE', column: 'Invisible', value: 'INVISIBLE_SUBMARINE' },
  { table: 'Unit_FreePromotions', type: 'UNIT_SUBMARINE', column: 'PromotionType', value: 'PROMOTION_INVISIBLE_SUBMARINE' },
  { table: 'UnitPromotions', type: 'PROMOTION_SEE_INVISIBLE_SUBMARINE', column: 'SeeInvisible', value: 'INVISIBLE_SUBMARINE' },
  { table: 'Unit_FreePromotions', type: 'UNIT_DESTROYER', column: 'PromotionType', value: 'PROMOTION_SEE_INVISIBLE_SUBMARINE' },
  { table: 'Unit_FreePromotions', type: 'UNIT_SUBMARINE', column: 'PromotionType', value: 'PROMOTION_SEE_INVISIBLE_SUBMARINE' },
  { table: 'Unit_FreePromotions', type: 'UNIT_NUCLEAR_SUBMARINE', column: 'PromotionType', value: 'PROMOTION_SEE_INVISIBLE_SUBMARINE' },
  { table: 'Unit_FreePromotions', type: 'UNIT_MISSILE_CRUISER', column: 'PromotionType', value: 'PROMOTION_SEE_INVISIBLE_SUBMARINE' },
  { table: 'UnitPromotions', type: 'PROMOTION_GENERAL_STACKING', column: 'GreatGeneralCombatModifier', value: 15 },
  { table: 'Unit_FreePromotions', type: 'UNIT_SWEDISH_HAKKAPELIITTA', column: 'PromotionType', value: 'PROMOTION_GENERAL_STACKING' },
  { table: 'UnitPromotions', type: 'PROMOTION_GREAT_GENERAL', column: 'GreatGeneral', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_GREAT_GENERAL', column: 'PromotionType', value: 'PROMOTION_GREAT_GENERAL' },
  { table: 'Unit_FreePromotions', type: 'UNIT_MONGOLIAN_KHAN', column: 'PromotionType', value: 'PROMOTION_GREAT_GENERAL' },
  { table: 'Defines', type: 'GREAT_GENERAL_RANGE', column: 'Value', value: 2 },
  { table: 'UnitPromotions', type: 'PROMOTION_GREAT_ADMIRAL', column: 'GreatAdmiral', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_GREAT_ADMIRAL', column: 'PromotionType', value: 'PROMOTION_GREAT_ADMIRAL' },
  { table: 'UnitPromotions', type: 'PROMOTION_MOVEMENT_TO_GENERAL', column: 'GreatGeneralReceivesMovement', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_SWEDISH_HAKKAPELIITTA', column: 'PromotionType', value: 'PROMOTION_MOVEMENT_TO_GENERAL' },
  { table: 'UnitPromotions', type: 'PROMOTION_TRADE_MISSION_BONUS', column: 'TradeMissionInfluenceModifier', value: 100 },
  { table: 'UnitPromotions', type: 'PROMOTION_TRADE_MISSION_BONUS', column: 'TradeMissionGoldModifier', value: 100 },
  { table: 'Unit_FreePromotions', type: 'UNIT_VENETIAN_MERCHANT', column: 'PromotionType', value: 'PROMOTION_TRADE_MISSION_BONUS' },
  { table: 'Defines', type: 'MINOR_FRIENDSHIP_FROM_TRADE_MISSION', column: 'Value', value: 30 },
  { table: 'UnitPromotions', type: 'PROMOTION_UNWELCOME_EVANGELIST', column: 'ReligiousStrengthLossRivalTerritory', value: 25 },
  { table: 'Unit_FreePromotions', type: 'UNIT_MISSIONARY', column: 'PromotionType', value: 'PROMOTION_UNWELCOME_EVANGELIST' },
  { table: 'UnitPromotions', type: 'PROMOTION_SHOCK_1', column: 'PediaType', value: 'PEDIA_MELEE' },
  { table: 'UnitPromotions', type: 'PROMOTION_HOVERING_UNIT', column: 'HoveringUnit', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_HELICOPTER_GUNSHIP', column: 'PromotionType', value: 'PROMOTION_HOVERING_UNIT' },
  { table: 'UnitPromotions', type: 'PROMOTION_CAN_MOVE_IMPASSABLE', column: 'CanMoveImpassable', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_SUBMARINE', column: 'PromotionType', value: 'PROMOTION_CAN_MOVE_IMPASSABLE' },
  { table: 'Features', type: 'FEATURE_ICE', column: 'Impassable', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_AIR_RECON', column: 'Recon', value: 1 },
  { table: 'Unit_FreePromotions', type: 'UNIT_FIGHTER', column: 'PromotionType', value: 'PROMOTION_AIR_RECON' },
  { table: 'Unit_FreePromotions', type: 'UNIT_TRIPLANE', column: 'PromotionType', value: 'PROMOTION_AIR_RECON' },
  { table: 'Unit_FreePromotions', type: 'UNIT_STEALTH_BOMBER', column: 'PromotionType', value: 'PROMOTION_AIR_RECON' },
  { table: 'Defines', type: 'RECON_VISIBILITY_RANGE', column: 'Value', value: 6 },
];

