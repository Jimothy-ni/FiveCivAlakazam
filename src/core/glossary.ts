/**
 * The words of Civilization V and of 5CAM that a hint may use, each explained once. A marked word in a hint opens its
 * entry as a tip, and the words marked inside that entry open theirs (core/glossaryMarks.ts finds them; the entries
 * name no links, so none can lead nowhere). One truth per word: a screen that must explain one of these takes it here.
 *
 * What an entry says is true of the game with Brave New World as shipped, and "normally" stands before a number a mod
 * can change. The comment above an entry names where its facts were read: tables of docs/reference/civ5db ("db"),
 * files of docs/reference/game-code ("doc"), and functions of the game's own code, CvGameCoreDLL_Expansion2 ("code").
 * Pure data, browser-safe.
 */

export interface GlossaryEntry {
  /** Its key: lower case, words joined by "-". */
  id: string;
  /** The heading of its tip. */
  name: string;
  /** The words that lead to it, in lower case; a plural or possessive "s" is found by itself. Capitals never matter. */
  forms: readonly string[];
  /** A form that is more than fixed words, as the source of a regular expression; the only kind found inside quotation marks. */
  pattern?: string;
  /** Two or three short sentences. */
  text: string;
  /** Marked only in a text that also matches this, where the word alone could mean something else. */
  near?: RegExp;
  /** Never marked in a text that matches this: the word means something else there. */
  not?: RegExp;
  /** A word everyone who has played knows: marked inside a tip, never in a hint, or nothing else would stand out. */
  plain?: true;
  /** Named in very many hints: gives way to other words where a hint has more of them than are marked. */
  common?: true;
}

const CITY_STATES = /city-states?/i;
/** An improvement that turns into another by itself, a unit a ruin changes for nothing, and an older file of 5CAM's own. */
const UPGRADE_NOT = /(?:improvement|specialist|river-side|coastal|hills|fresh-water) upgrade|^turns to upgrade|^upgrades into$|\bruins?\b|file as it was before/i;

export const GLOSSARY: readonly GlossaryEntry[] = [
  // ─── What cities and land give ───
  // db Yields (six rows: tourism and happiness are not among them); code CvPlot::calculateYield.
  { id: 'yield', common: true, name: 'Yield', forms: ['yield'],
    text: 'What tiles, buildings and citizens give each turn. The game has six yields: food, production, gold, science, culture and faith. Happiness and tourism are counted apart.' },
  // db Defines FOOD_CONSUMPTION_PER_POPULATION 2; code CvCity::doGrowth.
  { id: 'food', common: true, name: 'Food', forms: ['food'],
    text: 'Feeds a city. Each citizen normally eats 2 food a turn, and what is left over goes towards the next citizen. With too little, the city starves and shrinks.' },
  // db Defines CITY_GROWTH_EXPONENT, UNHAPPY_GROWTH_PENALTY -75.
  { id: 'growth', name: 'City growth', forms: ['city growth', 'growth of the city'],
    text: 'A city gains a citizen once it has saved enough food, and each one needs more than the last. While the civilization is unhappy, cities grow far more slowly.' },
  // code CvCity::doProduction, getProductionNeeded.
  { id: 'production', common: true, name: 'Production', forms: ['production'],
    text: 'A city’s work each turn. It goes into the unit, building, wonder or project the city is making, which is finished once its production cost is met.' },
  // code CvTreasury::DoGold, CvCity::GetPurchaseCost, CvPlayer::GetBuyPlotCost.
  { id: 'gold', common: true, name: 'Gold', forms: ['gold'], not: /gold (?:ore|resource|shape|and silver)|faith from gold\b/i,
    text: 'The money of the whole civilization. It buys units, buildings and tiles at once, pays for upkeep, and can be traded or given to city-states.' },
  // code CvPlayer::GetScienceTimes100.
  { id: 'science', common: true, name: 'Science', forms: ['science'],
    text: 'Pays for technologies. Cities make nearly all of it, and each turn’s science goes into the technology being researched.' },
  // code CvPlayer::GetTotalJONSCulturePerTurn, getNextPolicyCost; CvCity::DoJONSCultureLevelIncrease.
  { id: 'culture', common: true, name: 'Culture', forms: ['culture'], not: /culture overview/i,
    text: 'Does two things: the civilization saves it up for its next social policy, and each city’s own culture spreads its borders tile by tile. A rival with much culture also resists your tourism.' },
  // code CvPlayer::GetTotalFaithPerTurn; db Defines RELIGION_MIN_FAITH_FIRST_PANTHEON, _PROPHET; Belief_EraFaithUnitPurchase.
  { id: 'faith', name: 'Faith', forms: ['faith'],
    text: 'Saved up by the whole civilization. It brings a pantheon, then Great Prophets, and later buys Missionaries and whatever the religion’s beliefs allow.' },
  // db Defines BASE_TOURISM_PER_GREAT_WORK, CULTURE_LEVEL_INFLUENTIAL 100; code CvPlayerCulture::GetInfluenceLevel.
  { id: 'tourism', name: 'Tourism', forms: ['tourism'],
    text: 'Spreads your culture to every civilization you have met, mostly from Great Works. Once your total with a rival matches all the culture that rival ever made, you are influential there. That is how a cultural victory is won.' },
  // db Defines UNHAPPINESS_PER_CITY 3, UNHAPPINESS_PER_POPULATION 1; Resources.Happiness; code CvPlayer::GetHappiness.
  { id: 'happiness', name: 'Happiness', forms: ['happiness'],
    text: 'One number for the whole civilization. Luxury resources, buildings and social policies raise it; every city and every citizen lowers it. What is above 0 counts towards a golden age.' },
  // db Defines UNHAPPY_GROWTH_PENALTY, VERY_UNHAPPY_THRESHOLD -10, SUPER_UNHAPPY_THRESHOLD -20, VERY_UNHAPPY_*; code CvPlayer::IsEmpireVeryUnhappy.
  { id: 'unhappiness', name: 'Unhappiness', forms: ['unhappiness', 'unhappy'],
    text: 'What happiness falls short by. Below 0, cities hardly grow, and each point more costs some production, gold and strength in fights. Normally from −10 on, cities stop growing, no Settler can be trained and rebels may appear; from −20, a city may go over to a rival with an ideology its people like better.' },
  // db Defines GOLDEN_AGE_LENGTH 10, GOLDEN_AGE_CULTURE_MODIFIER 20, GOLDEN_AGE_BASE_THRESHOLD_HAPPINESS; Yields GoldenAgeYieldMod, GoldenAgeYield.
  { id: 'golden-age', name: 'Golden age', forms: ['golden age'],
    text: 'Normally 10 turns with 20% more production and culture, and 1 more gold on every tile that already gives some. It starts when enough happiness is saved up, or by a Great Artist or another effect. Golden age points add to what is saved.' },
  // code CvTreasury::GetBuildingGoldMaintenance, CalculateUnitCost; db Routes.GoldMaintenance.
  { id: 'upkeep', name: 'Upkeep', forms: ['upkeep', 'maintenance'],
    text: 'Gold paid every turn to keep something. Most buildings and roads have it, and so do nearly all units beyond a few free ones; Caravans and Cargo Ships never do.' },
  // code CvPlayer::GetNumUnitsSupplied, calculateUnitProductionMaintenanceMod.
  { id: 'supply', name: 'Unit supply', forms: ['supply limit', 'unit supply'],
    text: 'How many units a civilization can keep before its cities work more slowly. The difficulty level gives some, and each city and its citizens add more. It is not the same as upkeep in gold.' },
  // db GameSpeeds.TrainPercent; code CvPlayer::getProductionNeeded.
  { id: 'production-cost', name: 'Production cost', forms: ['production cost'],
    text: 'The production a city must put into something to finish it. The game speed changes it: normally 300% of it on Marathon, 67% on Quick.' },

  // ─── Cities and people ───
  // db Defines MAX_CITY_HIT_POINTS 200; code CvCityCitizens (three rings of tiles).
  { id: 'city', name: 'City', forms: ['city', 'cities'], plain: true,
    text: 'Where units and buildings are made. Its citizens work the tiles up to 3 steps away or serve as specialists. A Settler founds one.' },
  // code CvTreasury::GetCityConnectionRouteGoldTimes100, CvGame::DoTestConquestVictory.
  { id: 'capital', name: 'Capital', forms: ['capital'], not: /capital letters/i,
    text: 'A civilization’s main city, where its Palace stands; at first the one it founded first. Other cities linked to it by road earn gold. A domination victory needs every civilization’s original capital.' },
  // db Defines UNHAPPINESS_PER_POPULATION 1, FOOD_CONSUMPTION_PER_POPULATION 2; code CvCityCitizens.
  { id: 'citizen', name: 'Citizens', forms: ['citizen', 'population'],
    text: 'The people of a city; their number is the city’s size. Each one works a tile or serves as a specialist, eats food and normally costs 1 happiness.' },
  // code CvPlot::isBeingWorked, CvCityCitizens::IsCanWork.
  { id: 'worked-tile', name: 'Worked tile', forms: ['worked tile', 'works the tile', 'tiles it works', 'worked by a city'],
    text: 'A tile one of a city’s citizens works on. Only then does the city get its yields. A city can work tiles up to 3 steps away that lie inside your borders.' },
  // db Specialists (six kinds and the plain citizen), SpecialistYields.
  { id: 'specialist', name: 'Specialist', forms: ['specialist'],
    text: 'A citizen who works in a building instead of on a tile, such as a Scientist in a University. Specialists give yields and points towards a Great Person of their kind.' },
  // db Buildings.SpecialistCount (University 2).
  { id: 'specialist-slot', name: 'Specialist slot', forms: ['specialist slot'],
    text: 'A place in a building where one citizen can serve as a specialist. A University has two for Scientists.' },
  // code CvPlayer::createGreatGeneral, CvCityCitizens::DoSpawnGreatPerson.
  { id: 'great-person', name: 'Great Person', forms: ['great person', 'great people', 'great scientist', 'great engineer', 'great merchant', 'great writer', 'great artist', 'great musician'],
    text: 'A special unit that can be used up for something big, such as a Great Work, a rush of science or an improvement of its own. Specialists and wonders bring them, and each one makes the next take longer.' },
  // db Defines GREAT_PERSON_THRESHOLD_BASE 100, _INCREASE 100; code CvCityCitizens::GetSpecialistUpgradeThreshold.
  { id: 'great-person-points', name: 'Great Person points', forms: ['great person point', 'great people point'],
    text: 'What specialists and wonders earn each turn. A city counts them apart for each kind of Great Person, and enough of one kind brings that Great Person. The first normally needs 100.' },
  // db Defines GREAT_GENERAL_STRENGTH_MOD 15, GREAT_GENERAL_RANGE 2.
  { id: 'great-general', name: 'Great General and Great Admiral', forms: ['great general', 'great admiral'],
    text: 'Great People earned by fighting, on land and at sea. A General helps your land units within 2 tiles of it, an Admiral your ships: they normally fight 15% better. A General can also build a Citadel.' },
  // code CvUnit::trade, getTradeInfluence; db Defines MINOR_FRIENDSHIP_FROM_TRADE_MISSION 30, Units.BaseGold.
  { id: 'trade-mission', name: 'Trade mission', forms: ['trade mission'],
    text: 'What a Great Merchant is used up for in the land of a city-state. It brings gold, and normally 30 influence there.' },
  // db Defines BASE_CULTURE_PER_GREAT_WORK 2, BASE_TOURISM_PER_GREAT_WORK 2; Buildings.GreatWorkCount.
  { id: 'great-work', name: 'Great Work', forms: ['great work'],
    text: 'A piece of writing, art or music by a Great Person, or an artifact dug up by an Archaeologist. It needs a free slot in a building that holds its kind, and normally gives 2 culture and 2 tourism a turn there.' },
  // db Building_ThemingBonuses.
  { id: 'theming-bonus', name: 'Theming bonus', forms: ['theming bonus', 'theming bonuses'],
    text: 'Extra culture and tourism when the Great Works in one building fit together, such as art from different civilizations but the same era.' },
  // code CvCity::GetJONSCultureThreshold, CvPlayer::GetBuyPlotCost.
  { id: 'border-growth', name: 'Border growth', forms: ['border growth', 'borders grow'],
    text: 'A city’s culture claims one more tile each time it has saved enough. Tiles can also be bought with gold.' },
  // code CvUnit::PerformCultureBomb, CvPlayer::DoGreatPersonExpended; db Units.CultureBombRadius (no unit), Improvements.CultureBombRadius (Citadel).
  { id: 'culture-bomb', name: 'Culture bomb', forms: ['culture bomb'],
    text: 'Taking all the tiles around a place at once, those of other civilizations too. In the game a Great General does it by building a Citadel, and whoever loses tiles holds it against you.' },
  // db Defines PUPPET_SCIENCE_MODIFIER -25, PUPPET_CULTURE_MODIFIER -25; code CvCity::DoCreatePuppet.
  { id: 'puppet', name: 'Puppet city', forms: ['puppet city', 'puppet cities', 'puppet'],
    text: 'A captured city that runs itself. You cannot choose what it builds, and it gives less science and culture. You can take it over fully later, which is called annexing.' },
  // db Defines UNHAPPINESS_PER_OCCUPIED_POPULATION 1.34; Buildings.NoOccupiedUnhappiness (Courthouse).
  { id: 'occupied', name: 'Occupied city', forms: ['occupied city', 'occupied cities', 'occupied'], near: /cit(?:y|ies)/i,
    text: 'A city taken from another civilization and annexed. Its citizens cause more unhappiness until it has a Courthouse.' },
  // code CvCity::DoAnnex (no longer a puppet, chosen by hand, policy cost worked out again), CvMinorCivAI::DoBuyout; doc city-states.md.
  { id: 'annex', name: 'Annexing', forms: ['annex', 'annexed', 'annexes', 'annexing'],
    text: 'Taking a captured city over fully, so that you choose what it builds. It then causes more unhappiness until it has a Courthouse, and raises the cost of your social policies. Austria can also annex an allied city-state, by paying gold.' },
  // code CvCity::getProductionDifferenceTimes100, getJONSCulturePerTurn, canRangeStrike, DoResistanceTurn (one turn less each turn).
  { id: 'resistance', name: 'Resistance', forms: ['resistance', 'in resistance'], near: /cit(?:y|ies)|puppet/i,
    text: 'The first turns of a captured city under its new owner. Until they are over it makes nothing but food, buys nothing and cannot shoot.' },
  // code CvCity::DoTestResourceDemanded, getGrowthMods; db Defines CITY_RESOURCE_WLTKD_TURNS 20, WLTKD_GROWTH_MULTIPLIER 25.
  { id: 'king-day', name: 'We Love the King Day', forms: ['we love the king day'],
    text: 'A celebration in a city that has got the luxury resource it asked for. It normally lasts 20 turns, and the city grows 25% faster meanwhile.' },

  // ─── Making things ───
  // db Buildings, Building_GlobalYieldModifiers and other lists for the whole empire.
  { id: 'building', name: 'Building', forms: ['building'], plain: true,
    text: 'Something a city makes once and keeps, such as a Library. It works for that city, and some help the whole civilization.' },
  // db BuildingClasses.MaxGlobalInstances 1.
  { id: 'wonder', name: 'World wonder', forms: ['world wonder', 'wonder'], not: /\b(?:land|water|mountain) wonders?\b|now a natural wonder|wonders pack/i,
    text: 'A great building that only one city in the whole world can have, such as the Pyramids. If another civilization finishes it first, you cannot.' },
  // db BuildingClasses.MaxPlayerInstances 1; Building_PrereqBuildingClasses.
  { id: 'national-wonder', name: 'National wonder', forms: ['national wonder'],
    text: 'A building each civilization can have once, such as the National College. Most need a certain building in every one of its cities first.' },
  // db Projects.
  { id: 'project', name: 'Project', forms: ['project such as the manhattan project', 'manhattan project', 'apollo program'],
    text: 'Something a city makes for the whole civilization that is neither a building nor a unit. The Apollo Program opens the way to the spaceship, the Manhattan Project to nuclear weapons.' },
  // db BuildingClasses, Civilization_BuildingClassOverrides; code CvPlayer::getBuildingClassCount.
  { id: 'building-class', name: 'Kind of building', forms: ['building class', 'building classes', 'kind of building', 'kinds of building'],
    text: 'The family a building belongs to: the ordinary one and the unique ones civilizations have in its place. A rule about the Library counts every civilization’s own version of it too.' },
  // db UnitClasses, Civilization_UnitClassOverrides (Rome: the Legion for the Swordsman).
  { id: 'unit-class', name: 'Kind of unit', forms: ['unit class', 'unit classes', 'kind of unit', 'kinds of unit'],
    text: 'The family a unit belongs to: the ordinary one and the unique ones civilizations have in its place. Rome’s Legion is of the Swordsman’s kind, so a rule about Swordsmen counts it too.' },

  // ─── Units and fighting ───
  // db Units.
  { id: 'unit', name: 'Unit', forms: ['unit'], plain: true,
    text: 'Anything that moves on the map and takes orders: soldiers, ships, Workers, Settlers, Great People.' },
  // db Units.Combat (Warrior 8); code CvUnit::GetMaxAttackStrength, getCombatDamage.
  { id: 'combat-strength', name: 'Combat strength', forms: ['combat strength'],
    text: 'How well a unit fights hand to hand and defends itself. Both sides lose hit points in a fight, and the greater the gap in strength, the more the weaker side loses. The Warrior has 8.' },
  // db Units.RangedCombat, Range; code CvUnitCombat::GenerateRangedCombatInfo.
  { id: 'ranged-strength', name: 'Ranged strength', forms: ['ranged strength', 'ranged combat strength', 'ranged attack', 'ranged unit'],
    text: 'How hard a unit hits from a distance. A ranged attack costs the attacker no hit points, but it cannot take a city. A land unit that has it also defends with it when another unit shoots at it; hand to hand, and for a ship, combat strength counts.' },
  // db UnitCombatInfos UNITCOMBAT_MELEE, Units.CombatClass; code CvUnitCombat::GenerateMeleeCombatInfo, CvUnit::isNoCapture.
  { id: 'melee', name: 'Melee', forms: ['melee'],
    text: 'Fighting hand to hand with the tile next door, where both sides can lose hit points. Only a melee attack can capture a city. It is also the name of one combat type, that of Warriors and Swordsmen.' },
  // db UnitCombatInfos (14 rows), UnitPromotions_UnitCombats, UnitPromotions_UnitCombatMods.
  { id: 'combat-type', name: 'Combat type', forms: ['combat type'],
    text: 'The group a fighting unit belongs to, such as Melee, Archers, Mounted, Siege or Armour. It decides which promotions the unit can take and which bonuses count against it.' },
  // code CvUnit::canPromote, promote; db UnitPromotions, Unit_FreePromotions.
  { id: 'promotion', name: 'Promotion', forms: ['promotion'],
    text: 'A lasting ability of one unit, such as more strength in rough land. A unit picks one each time it goes up a level, and some units start with theirs.' },
  // db Defines EXPERIENCE_PER_LEVEL 10, BARBARIAN_MAX_XP_VALUE 30; code CvUnit::experienceNeeded.
  { id: 'experience', name: 'Experience', forms: ['experience'],
    text: 'What a unit learns by fighting, or from buildings such as the Barracks before it is trained. The first level normally needs 10, the next 30 in all, then 60. Barbarians teach nothing once a unit has 30.' },
  // code CvUnit::testPromotionReady, canPromote.
  { id: 'level-up', name: 'Level', forms: ['levels up', 'level up', 'level-up'], not: /next level up/i,
    text: 'A unit goes up a level when it has enough experience, and then chooses a promotion.' },
  // db Defines MAX_HIT_POINTS 100, MAX_CITY_HIT_POINTS 200; Buildings.ExtraCityHitPoints.
  { id: 'hit-points', name: 'Hit points', forms: ['hit point'],
    text: 'How much damage a unit or a city can take. A unit normally has 100 and is gone at 0. A city has 200, and its walls and other defences add more.' },
  // db Defines ENEMY_HEAL_RATE 10, NEUTRAL_HEAL_RATE 10, FRIENDLY_HEAL_RATE 20, CITY_HEAL_RATE 25; code CvUnit::healRate (a ship outside friendly territory: 0 without a promotion).
  { id: 'healing', name: 'Healing', forms: ['heal', 'healing'], not: /city healing|city strength, healing/i,
    text: 'A unit that does nothing for a turn gets back hit points: normally 25 in a city, 20 in friendly land and 10 elsewhere. A ship heals only in friendly waters.' },
  // code CvUnitMovement::MovementCost; db Terrains.Movement, Features.Movement, Routes.Movement.
  { id: 'moves', name: 'Moves', forms: ['movement point', 'moves per turn', 'movement'], not: /movement units?\b|movement styles?|movement animation/i,
    text: 'How far a unit goes in a turn. A flat, open tile takes one move; hills, forest and jungle take two, marsh three, and roads less than one. A unit with any of its movement left can still enter one more tile.' },
  // code CvUnitMovement::IsSlowedByZOC; db Defines ZONE_OF_CONTROL_ENABLED.
  { id: 'zone-of-control', name: 'Zone of control', forms: ['zone of control', 'zones of control'],
    text: 'The tiles next to an enemy fighting unit or city. Going from one such tile straight to another beside the same enemy uses up all the moves a unit has left.' },
  // db Technologies.AllowsEmbarking (Optics), EmbarkedAllWaterPassage (Astronomy); Eras.EmbarkedUnitDefense; code CvUnit::GetEmbarkedUnitDefense.
  { id: 'embark', name: 'Embarking', forms: ['embark', 'embarked', 'embarking', 'embarkation'],
    text: 'Land units crossing water by themselves. It needs Optics, and Astronomy for the deep ocean. On the water they defend with a strength set by the era, not their own.' },
  // db Defines FORTIFY_MODIFIER_PER_TURN 20, MAX_FORTIFY_TURNS 2.
  { id: 'fortify', name: 'Fortifying', forms: ['fortify', 'fortifies', 'fortified', 'fortifying'],
    text: 'A unit that stays put to defend. It normally gets 20% stronger in defence each turn, for two turns.' },
  // db Defines BONUS_PER_ADJACENT_FRIEND 10.
  { id: 'flanking', name: 'Flanking', forms: ['flanking bonus', 'flanking'],
    text: 'A bonus in melee fights: normally 10% for each other unit of yours next to the enemy.' },
  // code CvCity::updateStrengthValue.
  { id: 'garrison', name: 'Garrison', forms: ['garrison', 'garrisoned'],
    text: 'A fighting unit standing in a city. It makes the city harder to take, and some social policies reward it.' },
  // db Units.Capture (Settler: a Worker; a Great General: none); code CvUnit::getCaptureUnitType, setXY.
  { id: 'civilian', name: 'Civilian', forms: ['civilian'],
    text: 'A unit that cannot fight, such as a Settler, Worker or Great Person. An enemy that reaches it captures it, or destroys it if it is of a sort that cannot be captured. A captured Settler becomes a Worker.' },
  // code CvUnit::CanUpgradeRightNow, upgradePrice; db Unit_ClassUpgrades (Warrior to Swordsman), UnitPromotions.LostWithUpgrade.
  { id: 'upgrade', name: 'Upgrade', forms: ['upgrade', 'upgraded', 'upgrading'], not: UPGRADE_NOT,
    text: 'Paying gold to turn an old unit into its modern successor, such as a Warrior into a Swordsman. It needs the technology and any strategic resource of the new unit, and must be done in your own land. Its promotions stay, except those marked as lost.' },
  // db Units.ObsoleteTech, Buildings.ObsoleteTech; code CvPlayer::canTrain.
  { id: 'out-of-date', name: 'Going out of date', forms: ['goes out of date', 'go out of date', 'obsolete'], not: /translation/i,
    text: 'From a certain technology on, something is over. A unit of that kind can no longer be made; those that exist stay and can be upgraded. A building can no longer be built, and those that stand stop working, but for their defence. A strategy of computer players ends.' },
  // db Domains, Units.Domain.
  { id: 'domain', name: 'Land, sea and air units', forms: ['air unit', 'land unit', 'sea unit'],
    text: 'Every unit belongs to one of these. Land units walk and may embark, ships stay on water, and aircraft fly from a city or a Carrier and come back to it.' },
  // code CvUnit::GetBestInterceptor (at war, once a turn, an aircraft only on that order, range), currInterceptionProbability; db Units.AirInterceptRange (Anti-Aircraft Gun 2, Fighter 8).
  { id: 'interception', name: 'Interception', forms: ['intercept', 'intercepts', 'intercepted', 'intercepting', 'interception', 'interceptor'],
    text: 'Shooting at an enemy aircraft while it attacks. Fighters ordered to do so, Anti-Aircraft Guns and some ships can, each normally once a turn and only within its reach. A promotion gives the chance.' },
  // code CvUnit::canAirSweep, CvUnitCombat::GenerateAirSweepCombatInfo; db UnitPromotions PROMOTION_AIR_SWEEP.
  { id: 'air-sweep', name: 'Air sweep', forms: ['air sweep'],
    text: 'A fighter flying ahead to fight whoever could intercept there, so that the bombers after it get through. Normally guns on the ground do not hurt it.' },
  // code CvUnit::canRebase, canRebaseAt, rebase (its moves are used up); db Defines AIR_UNIT_REBASE_RANGE_MULTIPLIER 200.
  { id: 'rebase', name: 'Rebasing', forms: ['rebase', 'rebases', 'rebased', 'rebasing'],
    text: 'Moving an aircraft to another of your cities, or to a ship that carries aircraft, with room for it. It can go twice as far as it can attack, and does nothing else that turn.' },
  // code CvUnit::pillage; db Defines PILLAGE_HEAL_AMOUNT 25.
  { id: 'pillage', name: 'Pillaging', forms: ['pillage', 'pillaged', 'pillaging'],
    text: 'A unit wrecking an improvement or road on its tile. The tile loses what it gave until a Worker repairs it. Wrecking an improvement can bring some gold, and normally gives the unit 25 hit points back.' },
  // db Units.NukeDamageLevel, Projects (Manhattan Project), Defines NUKE_BLAST_RADIUS 2.
  { id: 'nuclear-weapon', name: 'Nuclear weapon', forms: ['nuclear weapon', 'nuclear blast', 'atomic bomb', 'nuclear missile'],
    text: 'The Atomic Bomb and the Nuclear Missile. They hurt every unit and city within 2 tiles, kill citizens and leave fallout. The Manhattan Project must be finished first.' },
  // code CvBarbarians.cpp.
  { id: 'barbarian', name: 'Barbarians', forms: ['barbarian'],
    text: 'Hostile units that belong to no civilization. They come out of barbarian camps, and are at war with everyone all game.' },
  // code CvBarbarians::DoCamps (unowned, unseen land), CvUnit::setXY; db HandicapInfos.BarbCampGold.
  { id: 'barbarian-camp', name: 'Barbarian camp', forms: ['barbarian camp', 'barbarian encampment'],
    text: 'A place in unclaimed land that keeps making barbarians. Walking a fighting unit into it destroys it and earns gold.' },
  // db Units.Found, Food (Settler 1); code CvCity::isFoodProduction, foodDifferenceTimes100.
  { id: 'settler', name: 'Settler', forms: ['settlers', 'the settler', 'a settler'], not: /prince|deity|chieftain/i,
    text: 'The unit that founds a city, and is used up by it. While a city trains one, its spare food goes into that work and the city does not grow.' },
  // db Unit_Builds of UNIT_WORKER.
  { id: 'worker', name: 'Worker', forms: ['worker'],
    text: 'The unit that builds improvements and roads on land, repairs them, and clears forest, jungle, marsh and fallout.' },

  // ─── A civilization ───
  // db Civilizations, MinorCivilizations.
  { id: 'civilization', name: 'Civilization', forms: ['civilization'], plain: true,
    text: 'What a player leads: a people with a leader, a unique ability and things no one else has. City-states are not civilizations.' },
  // db Traits (Rome: CapitalBuildingModifier 25); doc ability-and-improvement-lists.md.
  { id: 'unique-ability', name: 'Unique ability', forms: ['unique ability', 'unique abilities'],
    text: 'The bonus a civilization has all game, from its leader. Rome, for example, makes a building faster in its other cities once the capital has it.' },
  // db Civilization_UnitClassOverrides, Civilization_BuildingClassOverrides.
  { id: 'unique', name: 'Unique unit or building', forms: ['unique unit', 'unique building'],
    text: 'One that only one civilization can make. It stands in place of an ordinary one: Rome trains the Legion where others train the Swordsman.' },
  // doc civilization-starts.md.
  { id: 'start-bias', name: 'Start bias', forms: ['start bias', 'start biases'],
    text: 'The land a civilization likes to begin on, such as the coast, a river or desert. The map script tries to give it a starting place like that, but cannot promise it.' },
  // doc civilization-starts.md.
  { id: 'starting-place', name: 'Starting place', forms: ['starting place', 'starting spot', 'starting position'],
    text: 'The tile where a civilization begins the game. The map script picks it, and looks for good land and room between players.' },
  // code CvDiplomacyAI, CvFlavorManager; db Leaders, Leader_Flavors.
  { id: 'computer-player', name: 'Computer player', forms: ['computer player'], plain: true,
    text: 'A civilization the game plays itself. What it builds and how it treats others follows from its leader’s personality, its goals and some chance.' },
  // db Leader_Flavors, Flavors; code CvFlavorManager.
  { id: 'goals', name: 'Goals of a computer player', forms: ['each of their goals', 'leader’s own goals', 'leader’s goals'],
    text: 'Subjects a computer player cares about more or less, such as offence, growth, gold or wonders. What it makes and researches follows them, and each game shifts them a little.' },
  // db Leaders (Boldness and the rest); code CvDiplomacyAI::DoInitializePersonality.
  { id: 'personality', name: 'Leader’s personality', forms: ['personality', 'personalities'], near: /leader/i, not: /cult of personality/i,
    text: 'How a leader behaves as a computer player: how bold, forgiving, loyal or keen on wonders it is. Each is a number, and higher is more so. Each game shifts them a little at random.' },
  // db MajorCivApproachTypes, MinorCivApproachTypes; code CvDiplomacyAI::GetBestApproachTowardsMajorCiv.
  { id: 'stance', name: 'Stance', forms: ['stance'],
    text: 'How a computer player has decided to treat someone: war, hostile, deceptive, guarded, afraid, friendly or neutral. Towards city-states it chooses from a shorter list. It weighs them again as the game goes on.' },
  // code CvDiplomacyAI::GetMajorCivOpinionWeight (a higher weight is a worse opinion).
  { id: 'opinion', name: 'Opinion', forms: ['opinion'], near: /leader|computer/i, not: /public opinion/i,
    text: 'What a leader thinks of another, from unforgivable to ally. It adds up everything that has happened between them. In the game’s sums a higher score is worse: reasons to dislike count up, kindness counts down. It sways the leader’s stance.' },
  // db AIGrandStrategies; code CvGrandStrategyAI::DoTurn.
  { id: 'victory-plan', name: 'Victory plan', forms: ['victory plan'],
    text: 'The way of winning a computer player is working towards: conquest, culture, the World Congress or the spaceship. It is weighed again as the game goes on, and may change.' },

  // ─── The map ───
  // code CvPlot (getTerrainType, getFeatureType, getResourceType, getImprovementType, getRouteType).
  { id: 'tile', name: 'Tile', forms: ['tile'], plain: true,
    text: 'One of the six-sided spaces of the map. It has a terrain, and may have a feature, a resource, an improvement and a road.' },
  // doc terrain-and-specialists.md; db Terrains.
  { id: 'terrain', name: 'Terrain', forms: ['terrain'],
    text: 'What the ground of a tile is: grassland, plains, desert, tundra, snow, coast or ocean. Hills and mountains are the shape of that ground.' },
  // doc terrain-and-specialists.md; db Features (natural wonders are rows of it too).
  { id: 'feature', name: 'Feature', forms: ['feature'], near: /tile|terrain|forest|jungle|hill/i,
    text: 'What grows or lies on a tile’s terrain: forest, jungle, marsh, an oasis, flood plains, an atoll, ice or fallout. Workers can clear some of them.' },
  // db Terrain_HillsYieldChanges, Defines HILLS_EXTRA_MOVEMENT 1, HILLS_EXTRA_DEFENSE 25.
  { id: 'hills', name: 'Hills', forms: ['hills'],
    text: 'Raised ground. It gives production instead of the terrain’s own yields (on snow, nothing), takes two moves to enter, and makes units on it normally 25% stronger in defence.' },
  // code CvPlot::isFreshWater.
  { id: 'fresh-water', name: 'Fresh water', forms: ['fresh water'],
    text: 'A tile has it when it lies on a river, or next to a lake or an oasis. Farms there give more food earlier, and a few buildings need it.' },
  // db Feature_YieldChanges (2 food), Terrain_Yields (none for desert), Feature_TerrainBooleans.
  { id: 'flood-plains', name: 'Flood plains', forms: ['flood plain'],
    text: 'Fertile desert along a river. It gives 2 food where bare desert gives nothing.' },
  // db Improvements, Improvement_Yields.
  { id: 'improvement', name: 'Improvement', forms: ['improvement'],
    text: 'Something built on a tile to get more out of it, such as a Farm, Mine or Plantation. Workers build most of them; a few are made by Great People or belong to one civilization.' },
  // db Resources.ResourceClassType.
  { id: 'resource', name: 'Resource', forms: ['resource'],
    text: 'Something of worth on a tile, such as wheat, iron or silk. There are three sorts: bonus resources, strategic resources and luxury resources. The right improvement brings it into use.' },
  // db Resources.ResourceClassType, Resource_YieldChanges; code CvDeal::IsPossibleToTradeItem.
  { id: 'bonus-resource', name: 'Bonus resource', forms: ['bonus resource'],
    text: 'A resource that only makes its own tile better, such as wheat, cattle or fish. It cannot be traded.' },
  // db Resources, Defines STRATEGIC_RESOURCE_EXHAUSTED_PENALTY -50; code CvUnit::GetStrategicResourceCombatPenalty.
  { id: 'strategic-resource', name: 'Strategic resource', forms: ['strategic resource'],
    text: 'Horses, iron, coal, oil, aluminium and uranium. Some units and buildings each use some up for as long as they exist. If you then have too few, the units that need it fight worse.' },
  // db Resources.Happiness 4, Defines HAPPINESS_PER_EXTRA_LUXURY 0; code CvPlayer::GetHappinessFromLuxury.
  { id: 'luxury-resource', name: 'Luxury resource', forms: ['luxury resource', 'luxury', 'luxuries'],
    text: 'A resource people enjoy, such as wine or silk. The first of each kind normally gives 4 happiness to the whole civilization. More of the same kind add none, but can be traded.' },
  // db Features.NaturalWonder, Defines HAPPINESS_PER_NATURAL_WONDER 1; code CvPlayer::GetHappinessFromNaturalWonders.
  { id: 'natural-wonder', name: 'Natural wonder', forms: ['natural wonder'],
    text: 'A rare place on the map, such as Mount Fuji, that no one builds. Finding one normally gives 1 happiness for good, and a city can work most of them for their yields.' },
  // doc ruins-victories-congress.md; db GoodyHuts.
  { id: 'ancient-ruins', name: 'Ancient ruins', forms: ['ancient ruin'],
    text: 'Remains on the map that give a reward to the first unit that enters, such as gold, a technology or a map. Then they are gone.' },
  // db Technologies.TriggersArchaeologicalSites (Archaeology).
  { id: 'antiquity-site', name: 'Antiquity site', forms: ['antiquity site', 'archaeological dig', 'archaeologist'],
    text: 'A place with traces of the past, shown once Archaeology is known. An Archaeologist digs it up, and you then choose between an artifact, which is a Great Work, and a Landmark on the tile.' },
  // db Routes (GoldMaintenance 1 and 2).
  { id: 'route', name: 'Road and railroad', forms: ['railroad'],
    text: 'Built by Workers to make movement quicker and to link cities to the capital. Each tile costs upkeep, a railroad more than a road.' },
  // code CvTreasury::GetCityConnectionRouteGoldTimes100.
  { id: 'city-connection', name: 'City connection', forms: ['city connection', 'connected to the capital', 'connected to your capital'],
    text: 'A link from a city to the capital by road, railroad or harbour. It brings gold every turn, more for bigger cities.' },
  // doc art-sounds-map-scripts.md, resource-placement.md, civilization-starts.md.
  { id: 'map-script', name: 'Map script', forms: ['map script'],
    text: 'The program that draws a new map before a game starts, such as Continents or Pangaea. It also places resources, natural wonders, city-states and starting places.' },
  // db Worlds (six; DefaultPlayers, DefaultMinorCivs, MaxActiveReligions).
  { id: 'map-size', name: 'Map size', forms: ['map size'],
    text: 'Duel, Tiny, Small, Standard, Large or Huge. It sets how wide the map is and, normally, how many civilizations, city-states and religions there are.' },

  // ─── Progress ───
  // db Technologies, Technology_PrereqTechs.
  { id: 'technology', common: true, name: 'Technology', forms: ['technology', 'technologies'],
    text: 'One step on the technology tree, paid for with science. It opens units, buildings, improvements and more, and most need others first.' },
  // db Eras (eight); code CvTeam::setHasTech, SetCurrentEra.
  { id: 'era', name: 'Era', forms: ['era'],
    text: 'One of the eight ages from Ancient to Information. A civilization enters an era with the first technology of it that it learns.' },
  // db Policies, Defines BASE_POLICY_COST, POLICY_COST_EXPONENT; code CvPlayerPolicies::GetNextPolicyCost.
  { id: 'social-policy', name: 'Social policy', forms: ['social policy', 'social policies', 'policy', 'policies'],
    text: 'A lasting bonus for the civilization, bought with culture. Each one adopted, and each city you own, makes the next cost more.' },
  // db PolicyBranchTypes (FreePolicy, FreeFinishingPolicy), Policies.PolicyBranchType.
  { id: 'policy-branch', name: 'Policy branch', forms: ['policy branch', 'policy branches', 'branch', 'branches'], near: /polic|opener|finisher|adopt/i,
    text: 'A group of social policies, such as Tradition or Liberty. Opening it gives a first bonus, the opener, and adopting all of it gives a last one, the finisher.' },
  // code CvPlayerPolicies::IsTimeToChooseIdeology; db Buildings.XBuiltTriggersIdeologyChoice (Factory 3).
  { id: 'ideology', name: 'Ideology', forms: ['ideology', 'ideologies'],
    text: 'Freedom, Order or Autocracy. A civilization chooses one when it reaches the Modern era, or earlier with three Factories. Its policies are called tenets, and people may grow unhappy if they prefer a rival’s ideology.' },
  // db Policies.Level; code CvPlayerPolicies::CanAdoptPolicy, GetNumTenetsOfLevel.
  { id: 'tenet', name: 'Tenet', forms: ['tenet'],
    text: 'A policy of an ideology. Tenets come in three tiers, and a tier opens once enough of the one below are adopted.' },

  // ─── Religion ───
  // code CvGameReligions, CvPlayerReligions; db Worlds.MaxActiveReligions.
  { id: 'religion', name: 'Religion', forms: ['religion'],
    text: 'Founded by a Great Prophet in one of your cities, with beliefs you choose. It spreads from city to city. How many the world can hold depends on the map size.' },
  // db Defines RELIGION_MIN_FAITH_FIRST_PANTHEON 10, RELIGION_GAME_FAITH_DELTA_NEXT_PANTHEON 5.
  { id: 'pantheon', name: 'Pantheon', forms: ['pantheon'],
    text: 'The first step of a religion: one belief for your own cities, chosen once you have saved enough faith. The first pantheon in the world normally costs 10, and each later one costs more.' },
  // db Beliefs (Pantheon, Founder, Follower, Enhancer, Reformation).
  { id: 'belief', name: 'Belief', forms: ['belief'],
    text: 'A rule of a religion that gives a bonus. There are five sorts: pantheon, founder, follower, enhancer and reformation. A founder belief helps only the founder; a follower belief works in every city that follows the religion.' },
  // code CvGameReligions::IsEligibleForFounderBenefits.
  { id: 'founder', name: 'Founder of a religion', forms: ['founder', 'founder belief'], near: /religio|belief|holy|missionar/i,
    text: 'The civilization whose Great Prophet founded the religion. It gets the good of the founder belief for as long as it owns the holy city.' },
  // code CvCityReligions::GetReligiousMajority (half is enough).
  { id: 'follower', name: 'Follower', forms: ['follower'],
    text: 'A citizen who believes in a religion. A city follows the religion that at least half of its citizens believe in, and then its follower beliefs work there.' },
  // db Defines RELIGION_PER_TURN_FOUNDING_CITY_PRESSURE.
  { id: 'holy-city', name: 'Holy city', forms: ['holy city', 'holy cities'],
    text: 'The city where a religion was founded. Its own religion grows stronger there every turn.' },
  // db Defines RELIGION_ADJACENT_CITY_DISTANCE 10; code CvGameReligions::SpreadReligion.
  { id: 'religious-pressure', name: 'Religious pressure', forms: ['religious pressure', 'pressure'], near: /religio|missionar|belief/i,
    text: 'How religions spread by themselves. Each turn a city presses its religion on others normally up to 10 tiles away, and along trade routes. More pressure turns more citizens into followers.' },
  // db Units.SpreadReligion, ReligionSpreads (Missionary 2), FaithCost; code CvUnit::DoSpreadReligion.
  { id: 'missionary', name: 'Missionary', forms: ['missionary', 'missionaries'],
    text: 'A unit bought with faith that spreads its religion to a city, a few times before it is used up.' },
  // db Units.RemoveHeresy, ProhibitsSpread; code CvUnit::DoRemoveHeresy, CvCityReligions::IsDefendedAgainstSpread.
  { id: 'inquisitor', name: 'Inquisitor', forms: ['inquisitor'],
    text: 'A unit bought with faith. It is used up to remove other religions from one of your cities, or stands in or beside a city to keep other religions’ Missionaries and Great Prophets from working there.' },
  // db Units.FoundReligion, SpreadReligion, Unit_Builds (Holy Site); code CvGameReligions::DoPlayerTurn, CanEnhanceReligion.
  { id: 'great-prophet', name: 'Great Prophet', forms: ['great prophet'],
    text: 'A Great Person that comes from faith. It can found a religion, add beliefs to one, spread it strongly, or build a Holy Site.' },

  // ─── Other players ───
  // doc city-states.md; db MinorCivTraits (five).
  { id: 'city-state', name: 'City-state', forms: ['city-state'],
    text: 'A small state that never tries to win. There are five kinds: cultured, militaristic, maritime, mercantile and religious. Whoever has enough influence there gets gifts that fit its kind.' },
  // db Defines FRIENDSHIP_THRESHOLD_FRIENDS 30, _ALLIES 60, MINOR_FRIENDSHIP_DROP_PER_TURN -100 (hundredths).
  { id: 'influence', name: 'City-state influence', forms: ['city-state influence', 'influence'], near: /city-state|coup|quest|gunboat/i, not: /cultural influence/i,
    text: 'How much a city-state likes you, as a number. Gold, quests and other deeds raise it, and it normally drops a little every turn. From 30 you are its friend; from 60, whoever has the most is its ally.' },
  // code CvMinorCivAI::SetAlly, DoAllyBonuses; db Defines LEAGUE_MEMBER_VOTES_PER_CITY_STATE_ALLY.
  { id: 'ally', name: 'Ally of a city-state', forms: ['ally', 'allies', 'allied'], near: CITY_STATES,
    text: 'The one civilization a city-state likes most, with at least 60 influence. It gets more than a friend does, along with the city-state’s resources and votes in the World Congress. The city-state also joins its wars.' },
  // code CvMinorCivAI (MinorCivQuestTypes); db Defines MINOR_QUEST_FRIENDSHIP_*.
  { id: 'quest', name: 'Quest', forms: ['quest'],
    text: 'Something a city-state asks for, such as clearing a barbarian camp or building it a road. Doing it raises your influence there.' },
  // code CvMinorCivAI::CalculateBullyMetric, DoMajorBullyGold; db Defines MINOR_FRIENDSHIP_DROP_BULLY_*.
  { id: 'tribute', name: 'Demanding tribute', forms: ['tribute'],
    text: 'Forcing a city-state to hand over gold or a Worker. It works only if your army is among the strongest and near enough to frighten it, and it costs you influence there.' },
  // code CvMinorCivAI::CanMajorProtect (not at war, influence from 0), GetFriendshipAnchorWithMajor; db Defines MINOR_FRIENDSHIP_ANCHOR_MOD_PROTECTED 5.
  { id: 'pledge', name: 'Pledge to protect', forms: ['pledge to protect', 'pledged to protect', 'pledge'], near: CITY_STATES,
    text: 'A promise to stand by a city-state. While you keep it, your influence there normally settles 5 higher. A leader with such a promise minds when others attack that city-state or demand tribute from it.' },
  // code CvMinorCivAI::GetFriendshipAnchorWithMajor, IsWaryOfTeam; db Defines MINOR_FRIENDSHIP_ANCHOR_MOD_WARY_OF -20.
  { id: 'wary', name: 'Wary city-state', forms: ['wary'], near: CITY_STATES,
    text: 'One that fears you because you have attacked city-states. Your influence there normally settles 20 lower.' },
  // code CvDiplomacyAI; db Defines WARMONGER_THREAT_*, WARMONGER_THREAT_PER_TURN_DECAY -5.
  { id: 'warmonger', name: 'Warmonger', forms: ['warmonger', 'warmongering'],
    text: 'How others see a player who starts wars and takes cities. Leaders like such a player less. It fades slowly with time.' },
  // code CvPlayer::DoLiberatePlayer, CvMinorCivAI::DoLiberationByMajor (at least enough influence to be its ally).
  { id: 'liberate', name: 'Liberating a city', forms: ['liberate', 'liberated', 'liberating', 'liberation'],
    text: 'Giving a city you take back to whoever it was captured from. It can bring back a civilization or city-state that was wiped out, and such a city-state becomes your ally at once.' },
  // db Technologies.OpenBordersTradingAllowed; code CvPlayerCulture::GetTourismModifierWith.
  { id: 'open-borders', name: 'Open borders', forms: ['open borders'],
    text: 'A deal that lets another civilization’s units cross your land. It needs an embassy, and one of the two must know Civil Service. Your tourism also works better on a civilization whose borders are open to you.' },
  // code CvDeal::IsPossibleToTradeItem (TRADE_ITEM_ALLOW_EMBASSY); db Technologies.AllowEmbassyTradingAllowed (Writing).
  { id: 'embassy', name: 'Embassy', forms: ['embassy', 'embassies'],
    text: 'A deal that puts your people in another civilization’s capital. You must know Writing. Open borders, a defensive pact and a research agreement need one first.' },
  // code CvDiplomacyAI::IsDoFAccepted.
  { id: 'friendship', name: 'Declaration of friendship', forms: ['declaration of friendship', 'declarations of friendship'],
    text: 'Two leaders saying openly that they are friends. It improves what both think of each other and opens the way to research agreements. Attacking a friend is remembered for long.' },
  // db Defines OPINION_WEIGHT_DENOUNCED_*.
  { id: 'denounce', name: 'Denouncing', forms: ['denounce', 'denounced', 'denouncing', 'denouncer'],
    text: 'Openly speaking against another leader. It worsens the opinion each leader has of the other, and others take sides.' },
  // code CvDeal::IsPossibleToTradeItem, CvTeam::DoDeclareWar (cancelDefensivePacts); db Technologies.DefensivePactTradingAllowed.
  { id: 'defensive-pact', name: 'Defensive pact', forms: ['defensive pact'],
    text: 'A deal between two civilizations with embassies in each other’s capital: whoever attacks one is at war with both. One of them must know Chivalry. It ends if you start a war yourself.' },
  // code CvDeal::IsPossibleToTradeItem (friendship, embassies, the technology on either side); db Technologies.ResearchAgreementTradingAllowed.
  { id: 'research-agreement', name: 'Research agreement', forms: ['research agreement'],
    text: 'Two civilizations with embassies and a declaration of friendship each pay gold, and if they stay at peace until it ends, both get a burst of science. One of them must know Education.' },
  // code CvPlayerTrade.
  { id: 'trade-route', name: 'Trade route', forms: ['trade route', 'trade-route'],
    text: 'A Caravan or Cargo Ship going back and forth between two cities. To another civilization or a city-state it earns gold; between your own cities it carries food or production. Technologies raise how many you can have.' },
  // db Eras.SpiesGrantedForEveryone (Renaissance); code CvTeam::SetCurrentEra, CvEspionageClasses.cpp.
  { id: 'spy', name: 'Spy', forms: ['spy', 'spies', 'espionage'],
    text: 'An agent you send to a city from a list, not a unit on the map. Everyone gets the first when someone reaches the Renaissance. Spies steal technologies, guard your own cities, or win over city-states.' },
  // code CvPlayerEspionage::AttemptCoup.
  { id: 'coup', name: 'Coup', forms: ['coup'],
    text: 'A spy’s attempt to make a city-state change its ally to you at once. If it fails, the spy is lost.' },
  // code CvGameLeagues::DoTurn; db Technologies.AllowsWorldCongress (Printing Press).
  { id: 'world-congress', name: 'World Congress', forms: ['world congress', 'congress', 'united nations'],
    text: 'Where all civilizations vote on rules for the world. It starts once a civilization that knows Printing Press has met all the others, and later becomes the United Nations.' },
  // db Resolutions; doc ruins-victories-congress.md.
  { id: 'resolution', name: 'Resolution', forms: ['resolution'], not: /screen resolution|pixels/i,
    text: 'A rule the World Congress votes on, such as banning a luxury or holding a World’s Fair. If it passes, it counts for everyone.' },
  // db Defines LEAGUE_MEMBER_VOTES_*.
  { id: 'delegate', name: 'Delegate', forms: ['delegate'],
    text: 'One vote in the World Congress. Every civilization has some, and gets more for hosting it and for each city-state it is allied with.' },
  // code CvLeague::SetHostMember, CalculateStartingVotesForMember, AssignProposalPrivileges; db LeagueSpecialSessions.HostDelegates.
  { id: 'host', name: 'Host of the World Congress', forms: ['host', 'hosting', 'congress host'], near: /congress|session|delegate|united nations/i, not: /hosted fair/i,
    text: 'The civilization the World Congress meets at. It has extra delegates and may always make a proposal. The members vote on who is next.' },
  // code CvLeague::AssignProposalPrivileges, LeagueHelpers::PROPOSERS_PER_SESSION 2; db Defines LEAGUE_MEMBER_PROPOSALS_BASE 1.
  { id: 'proposal', name: 'Proposal', forms: ['proposal', 'propose', 'proposes', 'proposed', 'proposer', 'repeal', 'repealed'], near: /congress|resolution|session|delegate|luxury|ideolog/i,
    text: 'What the World Congress votes on next: a new resolution, or the repeal of one in force. Before each meeting the host and the member with the most delegates after it make one each.' },

  // ─── Winning and setting up ───
  // db Victories (five).
  { id: 'victory', name: 'Victory', forms: ['victory', 'victories'],
    text: 'The game has five: domination victory, science victory, cultural victory, diplomatic victory, and time, which is having the best score when the years run out. Each can be turned off when a game is set up.' },
  // code CvGame::DoTestConquestVictory.
  { id: 'domination-victory', name: 'Domination victory', forms: ['domination victory', 'conquest victory', 'domination'],
    text: 'Won by the side that holds the original capital of every civilization, its own included.' },
  // db Projects (VICTORY_SPACE_RACE), Project_VictoryThresholds.
  { id: 'science-victory', name: 'Science victory', forms: ['science victory', 'space race', 'spaceship part', 'spaceship'],
    text: 'Won by launching a spaceship. It needs the Apollo Program, and then its parts, which are built in cities and brought to the capital.' },
  // code CvPlayerCulture::GetNumCivsInfluentialOn.
  { id: 'cultural-victory', name: 'Cultural victory', forms: ['cultural victory', 'culture victory'],
    text: 'Won by being influential over every other civilization still in the game, which tourism brings about.' },
  // code CvGame::GetVotesNeededForDiploVictory; doc ruins-victories-congress.md.
  { id: 'diplomatic-victory', name: 'Diplomatic victory', forms: ['diplomatic victory', 'world leader'],
    text: 'Won by being elected World Leader in the United Nations. It takes many delegates, most of them from allied city-states.' },
  // code CvPlayer::GetScore.
  { id: 'score', name: 'Score', forms: ['best score', 'final score', 'game score'],
    text: 'One number for how well a civilization is doing. Cities, citizens, land, wonders, technologies, social policies, Great Works and religion add to it.' },
  // db GameSpeeds (four; TrainPercent, ResearchPercent).
  { id: 'game-speed', name: 'Game speed', forms: ['game speed', 'standard speed', 'marathon'],
    text: 'Quick, Standard, Epic or Marathon. It stretches or shrinks the cost of nearly everything: Standard is 100%, Marathon three times that for most things, production cost and technologies among them.' },
  // db HandicapInfos.
  { id: 'difficulty', name: 'Difficulty level', forms: ['difficulty level', 'difficulty'],
    text: 'Eight levels from Settler to Deity, with Prince as the fourth. Low ones help you, high ones help the computer players.' },
  // doc other-settings.md (CvPlayer.cpp 774, 19537-19743), religions-great-works-routes.md.
  { id: 'advanced-start', name: 'Advanced Start', forms: ['advanced start'],
    text: 'An old way to begin a game, by spending points on cities and units. No setup screen of Brave New World offers it, so settings about it change nothing in an ordinary game.' },
  // db as a whole (Resolutions, PolicyBranchTypes); src/core/schema/packages.ts.
  { id: 'brave-new-world', name: 'Brave New World', forms: ['brave new world'],
    text: 'The game’s second expansion, with trade routes, tourism, ideologies and the World Congress. 5CAM makes mods for the game with it.' },
  // doc encyclopedia-and-screens.md.
  { id: 'encyclopedia', name: 'Civilopedia', forms: ['civilopedia', 'encyclopedia'],
    text: 'The game’s own encyclopedia, opened from the top of the game’s screen. Most things a mod adds get a page there too, with the text you write.' },
  // doc pictures.md; db ArtDefine_StrategicView.
  { id: 'strategic-view', name: 'Strategic view', forms: ['strategic view'],
    text: 'The flat, board-game look of the map, which a player can switch to while playing. Things on the map need a small picture of their own for it.' },

  // ─── 5CAM's own words ───
  // src/core/vocabulary.ts WORDS.basedOn, keep and noBase; BlankMeaning in src/renderer/src/ui.tsx.
  { id: 'base-item', name: 'Based on', forms: ['it is based on', 'base unit', 'base building', 'base improvement', 'base promotion', 'base policy', 'base civilization'], pattern: '“based on”',
    text: 'Nearly everything new in 5CAM starts from something the game already has. It begins with all of that one’s settings, and you change only what should differ.' },
  { id: 'keep', name: '“Keep” in a box', forms: ['empty box'], near: /“keep|empty box keeps/i, pattern: '“keep(?: \\([^)”]*\\))?”',
    text: 'A box you leave empty. Your item then has the value of the one it is based on, which “Keep (8)” shows in brackets. Type a number only where yours should differ.' },
  { id: 'default', name: '“Default” in a box', forms: [], pattern: '“default”',
    text: 'A box you leave empty on something that is not based on another. The game then uses the value it has for anything that says nothing.' },
  // the columns whose hints say so, such as Technologies and Beliefs trade route yields.
  { id: 'hundredths', name: 'In hundredths', forms: ['in hundredths'],
    text: 'The game counts some numbers in hundredths, so that it can add less than one. 100 is 1, 50 is a half.' },
  // src/renderer/src/gameNames.ts.
  { id: 'game-name', name: 'Game name', forms: ['game name', 'game’s own name'],
    text: 'The name the game’s files use for something, such as UNIT_WARRIOR. You never need it. “Show game names” under Settings shows them.' },
  // src/core/methodCatalog.ts (its limitations), src/core/generate/gameplay.ts.
  { id: 'script-effect', name: 'Script', forms: ['mod with a script', 'runs as a script', 'script effect'],
    text: 'A small program in a mod that runs while the game is played. 5CAM writes one by itself for the few effects the game has no setting for, and marks the mod for single player only.' },
];

/** The entries by their id. */
export const GLOSSARY_BY_ID: ReadonlyMap<string, GlossaryEntry> = new Map(GLOSSARY.map((e) => [e.id, e]));
