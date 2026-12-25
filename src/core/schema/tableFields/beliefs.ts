/**
 * The Beliefs table's friendly fields: every column not in `featured`, placed in a group.
 * Five tabs (Basics, What it gives, Faith purchases, Spreading the religion, War). The
 * belief editor sets the kind of belief with one choice
 * (src/renderer/src/editors/cloned/belief.tsx); the "Kind of belief" group is what a
 * tweak of a game belief shows. Every example a hint gives is in CITED.
 */

import { RARELY_USED, TAB_NAMES, WORDS } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { n, f, pick } from './build';
import { ERAS, RESOURCES, TECHS } from './choices';

/** The editor's tab ids, in order. */
export const BELIEF_TABS = { basics: 'basics', gives: 'gives', faith: 'faith', spread: 'spread', war: 'war' } as const;

/** The five Yes/No columns of which a belief sets exactly one, in the order the religion screens use. */
export const BELIEF_KIND_COLUMNS = ['Pantheon', 'Founder', 'Follower', 'Enhancer', 'Reformation'] as const;

export const BELIEFS_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'ShortDescription', 'Description'],
  tabs: [
    { id: BELIEF_TABS.basics, label: TAB_NAMES.basics },
    { id: BELIEF_TABS.gives, label: TAB_NAMES.gives },
    { id: BELIEF_TABS.faith, label: 'Faith purchases' },
    { id: BELIEF_TABS.spread, label: 'Spreading the religion' },
    { id: BELIEF_TABS.war, label: 'War' },
  ],
  groups: [
    {
      id: 'type',
      label: 'Kind of belief',
      tab: BELIEF_TABS.basics,
      fold: 'closed',
      intro: 'Which religion screen offers it. A belief is exactly one kind.',
      flags: [
        f('Pantheon', 'Pantheon', 'Picked with early faith, before a religion.'),
        f('Founder', 'Founder', 'Offered when a religion is founded.\nWho gets each effect depends on the effect, not on this. What pays the founder also needs the founder to hold the Holy City.'),
        f('Follower', 'Follower', 'Offered when a religion is founded or enhanced.\nWho gets each effect depends on the effect, not on this.'),
        f('Enhancer', 'Enhancer', 'Added when the religion is enhanced.'),
        f('Reformation', 'Reformation', 'Needs the Reformation policy.'),
      ],
    },
    {
      id: 'conditions',
      label: 'Conditions',
      tab: BELIEF_TABS.basics,
      fold: 'open',
      intro: 'Each of these holds back only the effects its hint names. The belief’s other effects always work.',
      numbers: [
        // CvBeliefClasses.cpp 1050, 1251; CvCity.cpp 6278, 8585.
        n('MinPopulation', 'Only in cities with at least this many citizens', 'Limits only the happiness and the yields given to every city that follows it.\nThey are “Happiness in each city that follows it” and the list “Yields in every city that follows it”. Goddess of Love: 6.', 0),
        // CvBeliefClasses.cpp 1356, 1376.
        n('MinFollowers', 'Only in cities with at least this many followers', 'Holds back only the yields and the happiness from buildings. Choral Music: 5.', 0),
        // CvBeliefClasses.cpp 1029-1030; CvReligionClasses.cpp 1850 (the second religion).
        n('MaxDistance', 'Faith from kills: only this near your cities (tiles)', 'How near a city of yours that follows it the kill must be. 0 is no limit. God of War: 4.\nWhere a city keeps only the pantheon belief of its second religion, 0 means on the city’s own tile.', 0),
      ],
      texts: [
        // CvBeliefClasses.cpp 1086; CvCity.cpp 5107-5127.
        pick('ObsoleteEra', 'Wonder production: only for eras before', 'Wonder production needs this, and counts for wonders of technologies before this era. Monument to the Gods: Medieval.', ERAS, 'None: the wonder production never counts'),
      ],
      flags: [
        // CvBeliefClasses.cpp 1106, 1126, 1231.
        f('RequiresPeace', 'Only while at peace', 'At war it stops only city growth, happiness for the empire and culture for the empire. Swords into Plowshares: Yes.'),
      ],
      flagsHeading: 'Peace',
    },
    {
      id: 'happiness',
      label: 'Happiness and growth',
      tab: BELIEF_TABS.gives,
      fold: 'open',
      numbers: [
        // CvCity.cpp 8556-8677 (cut to the citizens), 8681-8702: a building's UnmoddedHappiness comes on top.
        n('HappinessPerCity', 'Happiness in each city that follows it', 'For the city’s owner. It counts only up to the number of citizens in the city.\nIt does not matter who founded the religion. Such happiness from all sources counts together for that limit. Goddess of Love: 1.'),
        { column: 'HappinessPerFollowingCity', label: 'Happiness per city following the religion', hint: 'Fractions allowed. Ceremonial Burial: 0.5.', fraction: true },
        n('HappinessPerXPeacefulForeignFollowers', '+1 happiness per this many peaceful foreign followers', 'Peace Loving: 8.'),
        n('RiverHappiness', 'Happiness from cities on rivers', 'Sacred Waters: 1.'),
        n('CityGrowthModifier', 'City growth (%)', 'Fertility Rites: 10.'),
        n('WonderProductionModifier', 'Wonder production (%)', 'Does nothing without “Wonder production: only for eras before” on Basics.\nA wonder that needs no technology gets nothing. Monument to the Gods: 15.'),
      ],
    },
    {
      id: 'goldScience',
      label: 'Gold, science and culture',
      tab: BELIEF_TABS.gives,
      numbers: [
        n('GoldPerFollowingCity', 'Gold per city following the religion', 'Church Property: 2.'),
        n('GoldPerXFollowers', '+1 gold per this many followers', 'Tithe: 4.'),
        n('GoldPerFirstCityConversion', 'Gold when a city first converts', 'Initiation Rites: 100.'),
        n('SciencePerOtherReligionFollower', 'Science per follower of another religion when you spread', 'Paid each time your Missionary or Great Prophet spreads it in a city of another religion.\nIt counts in a city whose main religion is another. Interfaith Dialogue: 10.'),
        n('FaithBuildingTourism', 'Tourism from faith buildings', 'Sacred Sites: 2.'),
        n('PlotCultureCostModifier', 'Culture needed for new tiles (%)', 'For the cities that follow the religion. Religious Settlements: -15.'),
        n('GreatPersonExpendedFaith', 'Faith when a Great Person is used', 'Reliquary: 50.'),
      ],
    },
    {
      id: 'rareGives',
      label: RARELY_USED,
      tab: BELIEF_TABS.gives,
      numbers: [
        n('PlayerHappiness', 'Happiness for the empire', 'No belief of the game uses this.'),
        n('PlayerCultureModifier', 'Culture for the empire (%)', 'No belief of the game uses this.'),
      ],
      texts: [
        // CvBeliefClasses.cpp 982 stores it; no line of the game asks for it.
        { ...pick('ResourceRevealed', `Shows a resource ${WORDS.noEffectTag}`, 'The game stores this and never uses it: no resource is shown. No belief of the game uses this.', RESOURCES, 'None'), noEffect: 'the game stores it and never uses it, so no resource is shown' },
      ],
    },
    {
      id: 'faithBuy',
      label: 'Buying with faith',
      tab: BELIEF_TABS.faith,
      flags: [
        f('FaithPurchaseAllGreatPeople', 'Every kind of Great Person can be bought with faith', 'From the Industrial era. To the Glory of God sets this.'),
      ],
    },
    {
      id: 'spread',
      label: 'How it spreads',
      tab: BELIEF_TABS.spread,
      fold: 'open',
      numbers: [
        n('SpreadDistanceModifier', 'Spreads further (%)', 'Itinerant Preachers: 30.'),
        n('SpreadStrengthModifier', 'Spreads stronger (%)', 'Religious Texts: 25.'),
        n('FriendlyCityStateSpreadModifier', 'Spreads stronger to friendly city-states (%)', 'Religious Unity: 100.'),
        n('OtherReligionPressureErosion', 'Missionaries wear down other religions (%)', 'Other religions in the city lose this percent of the pressure your Missionary adds.\nThe religion’s own spreading to nearby cities wears nothing down. Evangelism: 100.'),
        n('SpyPressure', 'Pressure from spies', 'Underground Sect: 5.'),
      ],
      texts: [
        pick('SpreadModifierDoublingTech', '“Spreads stronger” counts twice after', 'Once the founder knows this technology.\nIt needs a number in “Spreads stronger”. Religious Texts: Printing Press, so its 25% becomes 50%.', TECHS, 'None: never twice'),
      ],
    },
    {
      id: 'people',
      label: 'Missionaries, Prophets and Inquisitors',
      tab: BELIEF_TABS.spread,
      numbers: [
        n('MissionaryStrengthModifier', 'Missionaries stronger (%)', 'Missionary Zeal: 25.'),
        n('MissionaryCostModifier', 'Missionary and Inquisitor price (%)', 'Negative means cheaper, in cities that follow the religion. Holy Order: -30.\nIt is their faith price, whoever owns the city.'),
        n('ProphetStrengthModifier', 'Great Prophets stronger (%)', 'Messiah: 25.'),
        n('ProphetCostModifier', 'Great Prophet cost (%)', 'Messiah: -25.'),
        n('InquisitorPressureRetention', 'Pressure kept when an Inquisitor acts (%)', 'Unity of the Prophets: 50.'),
      ],
    },
    {
      id: 'cityStates',
      label: 'City-states',
      tab: BELIEF_TABS.spread,
      numbers: [
        // CvReligionClasses.cpp 2392-2408; CvMinorCivAI.cpp 5486-5488, 5256-5300.
        n('CityStateMinimumInfluence', 'Influence settles higher with city-states that follow it', 'For the founder: influence drifts back to this much more than usual. Papal Primacy: 15.\nThe city-state’s capital must follow the religion. Its influence can still be pushed lower, and then climbs back.'),
        n('CityStateInfluenceModifier', 'Influence from gifts of gold (%)', 'Missions, gifts of units and quests are not changed. Charitable Missions: 30.'),
      ],
    },
    {
      id: 'rareSpread',
      label: RARELY_USED,
      tab: BELIEF_TABS.spread,
      numbers: [
        { ...n('CityStateFriendshipModifier', `Influence from city-state friendship (%) ${WORDS.noEffectTag}`, 'The game stores this number and never uses it.\nWhat works: “Influence from gifts of gold (%)” above, or a unique ability’s “City-state influence (%)”. No belief of the game uses this.'), noEffect: 'the game stores it and never uses it' }, // CvBeliefClasses.cpp 964; the game asks only the ability of that name, CvMinorCivAI.cpp 5262
      ],
    },
    {
      id: 'war',
      label: 'War',
      tab: BELIEF_TABS.war,
      fold: 'open',
      numbers: [
        n('CombatModifierEnemyCities', 'Combat near enemy cities that follow it (%)', 'Just War: 20.'),
        n('CombatModifierFriendlyCities', 'Combat near your cities that follow it (%)', 'Defender of the Faith: 20.'),
        n('CityRangeStrikeModifier', 'City attack (%)', 'Goddess of Protection: 30.'),
        n('FriendlyHealChange', 'Extra healing at your cities (hit points)', 'Each turn, for units in or next to one of your cities that follows the religion. Faith Healers: 30.'),
        n('FaithFromKills', 'Faith from kills (%)', 'Percent of the killed unit’s strength. God of War: 50.'),
      ],
      flags: [
        f('ConvertsBarbarians', 'Missionaries convert barbarians', 'A barbarian next to one of the founder’s Missionaries joins the founder, always. Heathen Conversion sets this.'),
      ],
    },
    {
      id: 'rareWar',
      label: RARELY_USED,
      tab: BELIEF_TABS.war,
      numbers: [
        { ...n('FaithFromDyingUnits', `Faith when your units die ${WORDS.noEffectTag}`, 'The game stores this number and never uses it. No belief of the game uses this.'), noEffect: 'the game stores it and never uses it' }, // CvBeliefClasses.cpp 957
        { ...n('LandBarbarianConversionPercent', `Chance to convert a barbarian (%) ${WORDS.noEffectTag}`, 'The game stores this number and never uses it: no barbarian is converted by it.\nWhat works: “Missionaries convert barbarians” above. No belief of the game uses this.'), noEffect: 'the game stores it and never uses it. “Missionaries convert barbarians” is the one that works' }, // CvBeliefClasses.cpp 965; the game asks only the ability of that name, CvTraitClasses.cpp 3019
      ],
    },
  ],
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Beliefs', type: 'BELIEF_GODDESS_LOVE', column: 'MinPopulation', value: 6 },
  { table: 'Beliefs', type: 'BELIEF_CHORAL_MUSIC', column: 'MinFollowers', value: 5 },
  { table: 'Beliefs', type: 'BELIEF_GOD_WAR', column: 'MaxDistance', value: 4 },
  { table: 'Beliefs', type: 'BELIEF_MONUMENT_GODS', column: 'ObsoleteEra', value: 'ERA_MEDIEVAL' },
  { table: 'Beliefs', type: 'BELIEF_SWORD_PLOWSHARES', column: 'RequiresPeace', value: 1 },
  { table: 'Beliefs', type: 'BELIEF_GODDESS_LOVE', column: 'HappinessPerCity', value: 1 },
  { table: 'Beliefs', type: 'BELIEF_CEREMONIAL_BURIAL', column: 'HappinessPerFollowingCity', value: 0.5 },
  { table: 'Beliefs', type: 'BELIEF_PEACE_LOVING', column: 'HappinessPerXPeacefulForeignFollowers', value: 8 },
  { table: 'Beliefs', type: 'BELIEF_SACRED_WATERS', column: 'RiverHappiness', value: 1 },
  { table: 'Beliefs', type: 'BELIEF_FERTILITY_RITES', column: 'CityGrowthModifier', value: 10 },
  { table: 'Beliefs', type: 'BELIEF_MONUMENT_GODS', column: 'WonderProductionModifier', value: 15 },
  { table: 'Beliefs', type: 'BELIEF_CHURCH_PROPERTY', column: 'GoldPerFollowingCity', value: 2 },
  { table: 'Beliefs', type: 'BELIEF_TITHE', column: 'GoldPerXFollowers', value: 4 },
  { table: 'Beliefs', type: 'BELIEF_INITIATION_RITES', column: 'GoldPerFirstCityConversion', value: 100 },
  { table: 'Beliefs', type: 'BELIEF_INTERFAITH_DIALOGUE', column: 'SciencePerOtherReligionFollower', value: 10 },
  { table: 'Beliefs', type: 'BELIEF_SACRED_SITES', column: 'FaithBuildingTourism', value: 2 },
  { table: 'Beliefs', type: 'BELIEF_RELIGIOUS_SETTLEMENTS', column: 'PlotCultureCostModifier', value: -15 },
  { table: 'Beliefs', type: 'BELIEF_RELIQUARY', column: 'GreatPersonExpendedFaith', value: 50 },
  { table: 'Beliefs', type: 'BELIEF_TO_GLORY_OF_GOD', column: 'FaithPurchaseAllGreatPeople', value: 1 },
  { table: 'Beliefs', type: 'BELIEF_ITINERANT_PREACHERS', column: 'SpreadDistanceModifier', value: 30 },
  { table: 'Beliefs', type: 'BELIEF_RELIGIOUS_TEXTS', column: 'SpreadStrengthModifier', value: 25 },
  { table: 'Beliefs', type: 'BELIEF_RELIGIOUS_TEXTS', column: 'SpreadModifierDoublingTech', value: 'TECH_PRINTING_PRESS' },
  { table: 'Beliefs', type: 'BELIEF_RELIGIOUS_UNITY', column: 'FriendlyCityStateSpreadModifier', value: 100 },
  { table: 'Beliefs', type: 'BELIEF_EVANGELISM', column: 'OtherReligionPressureErosion', value: 100 },
  { table: 'Beliefs', type: 'BELIEF_UNDERGROUND_SECT', column: 'SpyPressure', value: 5 },
  { table: 'Beliefs', type: 'BELIEF_MISSIONARY_ZEAL', column: 'MissionaryStrengthModifier', value: 25 },
  { table: 'Beliefs', type: 'BELIEF_HOLY_ORDER', column: 'MissionaryCostModifier', value: -30 },
  { table: 'Beliefs', type: 'BELIEF_MESSIAH', column: 'ProphetStrengthModifier', value: 25 },
  { table: 'Beliefs', type: 'BELIEF_MESSIAH', column: 'ProphetCostModifier', value: -25 },
  { table: 'Beliefs', type: 'BELIEF_UNITY_OF_PROPHETS', column: 'InquisitorPressureRetention', value: 50 },
  { table: 'Beliefs', type: 'BELIEF_PAPAL_PRIMACY', column: 'CityStateMinimumInfluence', value: 15 },
  { table: 'Beliefs', type: 'BELIEF_CHARITABLE_MISSIONS', column: 'CityStateInfluenceModifier', value: 30 },
  { table: 'Beliefs', type: 'BELIEF_JUST_WAR', column: 'CombatModifierEnemyCities', value: 20 },
  { table: 'Beliefs', type: 'BELIEF_DEFENDER_FAITH', column: 'CombatModifierFriendlyCities', value: 20 },
  { table: 'Beliefs', type: 'BELIEF_GODDESS_STRATEGY', column: 'CityRangeStrikeModifier', value: 30 },
  { table: 'Beliefs', type: 'BELIEF_FAITH_HEALERS', column: 'FriendlyHealChange', value: 30 },
  { table: 'Beliefs', type: 'BELIEF_GOD_WAR', column: 'FaithFromKills', value: 50 },
  { table: 'Beliefs', type: 'BELIEF_HEATHEN_CONVERSION', column: 'ConvertsBarbarians', value: 1 },
];
