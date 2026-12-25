/**
 * The Resolutions table's friendly fields: what the World Congress votes on. A resolution of
 * this mod is always voted on Yea or Nay, the only form an ordinary resolution can pass in (CvEnactProposal::IsPassed,
 * CvVotingClasses.cpp 1110-1155); what its proposer picks (a civilization, a luxury, a religion or an ideology) follows
 * from its effects (schema/resolutions.ts). Its effects apply to every member, city-states too
 * (CvActiveResolution::DoEffects, 1222-1446). Every hint is from the game's code
 * (docs/reference/game-code/ruins-victories-congress.md, Part I); every example it gives is in CITED.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { f, n, pick } from './build';
import { LEAGUE_PROJECTS, TECHS } from './choices';
import { NEW_RESOLUTION_HIDDEN, RESOLUTION_HIDDEN } from '../victoryCongressWords';

/** The editor's tab ids, in order. */
const RESOLUTION_TABS = { basics: 'basics', effects: 'effects', chosen: 'chosen' } as const;

/** What the computer players do not weigh when they vote (CvLeagueAI::ScoreVoteChoiceYesNo, 8759-9460), in the words every place uses. */
const AI_BLIND_WORDS = 'Computer players do not weigh it when they decide how to vote.';
/** An effect the computer players weigh only by whether it is there, not its size or sign (ScoreVoteChoiceYesNo). */
const AI_HAS_WORDS = 'Computer players weigh only whether it is there, not how big it is or which way it goes.';
/** Unit upkeep: the computer weighs only whether it goes up or down. */
const AI_SIGN_WORDS = 'Computer players weigh only whether it goes up or down, not by how much.';
/** The words of every "in force" fold. */
const IN_FORCE_WORDS = 'Applies to every member, city-states included, until a repeal passes.';
/** World Leader and Choose Host take no effect: an effect kept in force would block their next vote (VC 1139-1143, 2486-2495). */
const NOT_ON_MEMBER_VOTES = {
  rows: ['RESOLUTION_DIPLOMATIC_VICTORY', 'RESOLUTION_CHANGE_LEAGUE_HOST'],
  why: 'Not offered on World Leader or Choose Host: an effect kept in force would keep the resolution in force after it passes, and the game then never holds that vote again.',
};

export const RESOLUTIONS_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description', 'Help'],
  hidden: [...RESOLUTION_HIDDEN, ...NEW_RESOLUTION_HIDDEN],
  tabs: [
    { id: RESOLUTION_TABS.basics, label: TAB_NAMES.basics },
    { id: RESOLUTION_TABS.effects, label: 'What it does' },
    { id: RESOLUTION_TABS.chosen, label: 'On what the proposer picks' },
  ],
  groups: [
    {
      id: 'proposing',
      label: 'Proposing it',
      tab: RESOLUTION_TABS.basics,
      fold: 'open',
      numbers: [
        {
          ...n(
            'QuorumPercent',
            'Votes that must be cast (%)',
            'It passes only if this share of all delegates voted. 0: no minimum.\nA repeal of it needs the same. Every resolution of the game has 0.',
            0
          ),
          max: 100,
        },
      ],
      texts: [
        pick(
          'TechPrereqAnyMember',
          'Can be proposed once any member knows',
          'It cannot be proposed until some member of the Congress has this technology. International Games: Radio.',
          TECHS,
          'None: from the start of the Congress'
        ),
      ],
      flags: [
        f(
          'UniqueType',
          'Only one at a time, whatever was picked',
          'Only one of it can be in force or proposed at a time.\nWithout it, one can be in force for each thing a proposer can pick (one ban for each luxury), and their effects add up. World Religion has it.'
        ),
        f(
          'NoProposalByPlayer',
          'Only put to the vote by a special session',
          'Yes: no player can propose it. Choose Host has it.\nIt comes up as a special session’s vote held at once, or as the vote it holds again and again (a special session’s settings).'
        ),
      ],
    },
    {
      id: 'once',
      label: 'Once, when it passes',
      tab: RESOLUTION_TABS.effects,
      fold: 'open',
      notForRows: NOT_ON_MEMBER_VOTES,
      intro:
        'A resolution can do only what is on this tab and the next.\nTwo common wishes: for more happiness, start a World Congress project whose reward gives happiness, or give every member copies of a luxury. For gold from trade routes, the closest is gold each turn to every member. The effects here are given once, to every member, city-states included, and cannot be repealed.',
      numbers: [
        n('OneTimeGold', 'Gold to every member', `Negative takes gold away.\n${AI_BLIND_WORDS} No resolution of the game uses it.`),
        n('OneTimeGoldPercent', 'Change to every member’s gold (%)', `Each member gains this share of its gold; negative: loses it.\n${AI_BLIND_WORDS} No resolution of the game uses it.`),
      ],
      flags: [
        f(
          'RaiseCityStateInfluenceToNeutral',
          'Raise influence with city-states to neutral',
          `For every civilization below neutral with a member city-state.\n${AI_BLIND_WORDS} No resolution of the game uses it.`
        ),
      ],
    },
    // While it is in force: applies to every member, city-states included, until a repeal passes. One fold per kind of
    // effect, each opening when it holds a value (layout as data: the groups and their folds).
    {
      id: 'gold',
      label: 'In force: gold and upkeep',
      tab: RESOLUTION_TABS.effects,
      fold: 'whenSet',
      notForRows: NOT_ON_MEMBER_VOTES,
      intro: IN_FORCE_WORDS,
      numbers: [
        n('UnitMaintenanceGoldPercent', 'Unit upkeep (%)', `25: every member pays a quarter more for its units; negative: less. Standing Army Tax: 25.\n${AI_SIGN_WORDS}`),
        n('GoldPerTurn', 'Gold each turn to every member', `Negative takes gold each turn.\n${AI_BLIND_WORDS} No resolution of the game uses it.`),
      ],
    },
    {
      id: 'science',
      label: 'In force: science',
      tab: RESOLUTION_TABS.effects,
      fold: 'whenSet',
      notForRows: NOT_ON_MEMBER_VOTES,
      intro: IN_FORCE_WORDS,
      numbers: [n('MemberDiscoveredTechMod', 'Faster research of technologies another member knows (%)', `Only while science is on. Scholars In Residence: 20.\n${AI_HAS_WORDS}`)],
    },
    {
      id: 'culture',
      label: 'In force: culture',
      tab: RESOLUTION_TABS.effects,
      fold: 'whenSet',
      notForRows: NOT_ON_MEMBER_VOTES,
      intro: IN_FORCE_WORDS,
      numbers: [
        n('CulturePerWonder', 'Culture for each world wonder in a city', `${AI_HAS_WORDS} Cultural Heritage Sites: 3.`),
        n('CulturePerNaturalWonder', 'Culture on each worked natural wonder tile', 'Natural Heritage Sites: 5.'),
        n('GreatPersonTileImprovementCulture', 'Culture on each Great Person improvement', `For each Academy, Manufactory, Holy Site and so on, not Landmarks. Historical Landmarks: 2.\nLandmarks do not count because Archaeologists build them. ${AI_HAS_WORDS}`),
        n('LandmarkCulture', 'Culture on each Landmark', 'Landmarks get only this, not the number above. Historical Landmarks: 4.'),
      ],
    },
    {
      id: 'greatPeople',
      label: 'In force: Great People',
      tab: RESOLUTION_TABS.effects,
      fold: 'whenSet',
      notForRows: NOT_ON_MEMBER_VOTES,
      intro: IN_FORCE_WORDS,
      numbers: [
        n('ArtsyGreatPersonRateMod', 'Great Writers, Artists and Musicians born faster (%)', `Negative: slower. Arts Funding: 33.\n${AI_SIGN_WORDS}`),
        n('ScienceyGreatPersonRateMod', 'Great Scientists, Engineers and Merchants born faster (%)', 'Negative: slower. Arts Funding: -33.'),
      ],
    },
    {
      id: 'bans',
      label: 'In force: bans',
      tab: RESOLUTION_TABS.effects,
      fold: 'whenSet',
      notForRows: NOT_ON_MEMBER_VOTES,
      intro: IN_FORCE_WORDS,
      flags: [
        f('EmbargoCityStates', 'No trade routes with city-states', 'Every trade route with a city-state ends, and none can be made.\nIt cannot be proposed in a game with no city-states.'),
        f('NoTrainingNuclearWeapons', 'No one can build nuclear weapons', 'Weapons already built stay. Nuclear Non-Proliferation has it.'),
      ],
    },
    {
      id: 'chosen',
      label: 'On what the proposer picks',
      tab: RESOLUTION_TABS.chosen,
      fold: 'open',
      notForRows: NOT_ON_MEMBER_VOTES,
      intro:
        'Each of these works on what the proposer picks when proposing it: a civilization, a luxury, a religion or an ideology.\nOne resolution can ask for only one kind of pick, so effects of two kinds cannot be mixed. In force until a repeal passes.',
      numbers: [
        n('ResourceQuantity', 'Copies of the picked luxury to every member', `As long as it is in force.\n${AI_BLIND_WORDS} No resolution of the game uses it.`, 0),
        n('VotesForFollowingReligion', 'Delegates for following the picked religion', 'Extra delegates for a civilization most of whose cities follow it. World Religion: 2.'),
        n('HolyCityTourism', 'Tourism of the picked religion’s holy city (%)', 'World Religion: 50.'),
        n('ReligionSpreadStrengthMod', 'The picked religion spreads stronger (%)', 'Off in games with religion turned off. World Religion: 25.'),
        n('VotesForFollowingIdeology', 'Delegates for following the picked ideology', 'World Ideology: 2.'),
        n(
          'OtherIdeologyRebellionMod',
          'Public opinion pressure towards the picked ideology',
          'Higher: civilizations of another ideology feel more pressure to change. World Ideology: 2.\nIt counts only for Freedom, Order and Autocracy.'
        ),
      ],
      flags: [
        f('EmbargoPlayer', 'No trade routes with the picked civilization', 'Every trade route between it and any other civilization ends, and none can be made. Embargo has it.'),
        f('NoResourceHappiness', 'The picked luxury gives no happiness', 'Off in games with happiness turned off. Ban Luxury has it.'),
      ],
    },
    {
      id: 'project',
      label: 'Starts a World Congress project',
      tab: RESOLUTION_TABS.effects,
      fold: 'whenSet',
      notForRows: NOT_ON_MEMBER_VOTES,
      texts: [
        pick(
          'LeagueProjectEnabled',
          'Starts this project',
          'Once it passes, every civilization can put production into the project in its cities.\nIt cannot be proposed again while the project runs or once it is finished. Starting it happens once: a resolution with no other effect in force is not kept, so it cannot be repealed; one with other effects is kept and can be repealed, which does not stop the project. World’s Fair starts the World’s Fair.',
          LEAGUE_PROJECTS,
          'None'
        ),
      ],
    },
  ],
  // The World Leader's extra delegates: a change to the game's World Leader (or Choose Host) shows it (tweaks.ts); a new
  // resolution, always voted on Yea or Nay, never reads it (CvLeague::DoVoteOnProposals 5437-5462).
  words: {
    numbers: [
      n(
        'LeadersVoteBonusOnFail',
        'Extra delegates for the two leaders when it fails',
        'For the two civilizations with the most votes, for the rest of the game. World Leader: 2.\nEach of the two gets this many. The vote is one for a civilization that fails to choose one.',
        0
      ),
    ],
  },
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Resolutions', type: 'RESOLUTION_WORLD_GAMES', column: 'TechPrereqAnyMember', value: 'TECH_RADIO' },
  { table: 'Resolutions', type: 'RESOLUTION_WORLD_RELIGION', column: 'UniqueType', value: 1 },
  { table: 'Resolutions', type: 'RESOLUTION_CHANGE_LEAGUE_HOST', column: 'NoProposalByPlayer', value: 1 },
  { table: 'Resolutions', type: 'RESOLUTION_STANDING_ARMY_TAX', column: 'UnitMaintenanceGoldPercent', value: 25 },
  { table: 'Resolutions', type: 'RESOLUTION_MEMBER_DISCOVERED_TECH_DISCOUNT', column: 'MemberDiscoveredTechMod', value: 20 },
  { table: 'Resolutions', type: 'RESOLUTION_CULTURAL_HERITAGE_SITES', column: 'CulturePerWonder', value: 3 },
  { table: 'Resolutions', type: 'RESOLUTION_NATURAL_HERITAGE_SITES', column: 'CulturePerNaturalWonder', value: 5 },
  { table: 'Resolutions', type: 'RESOLUTION_HISTORICAL_LANDMARKS', column: 'GreatPersonTileImprovementCulture', value: 2 },
  { table: 'Resolutions', type: 'RESOLUTION_HISTORICAL_LANDMARKS', column: 'LandmarkCulture', value: 4 },
  { table: 'Resolutions', type: 'RESOLUTION_ARTS_FUNDING', column: 'ArtsyGreatPersonRateMod', value: 33 },
  { table: 'Resolutions', type: 'RESOLUTION_ARTS_FUNDING', column: 'ScienceyGreatPersonRateMod', value: -33 },
  { table: 'Resolutions', type: 'RESOLUTION_NUCLEAR_NON_PROLIFERATION', column: 'NoTrainingNuclearWeapons', value: 1 },
  { table: 'Resolutions', type: 'RESOLUTION_WORLD_RELIGION', column: 'VotesForFollowingReligion', value: 2 },
  { table: 'Resolutions', type: 'RESOLUTION_WORLD_RELIGION', column: 'HolyCityTourism', value: 50 },
  { table: 'Resolutions', type: 'RESOLUTION_WORLD_RELIGION', column: 'ReligionSpreadStrengthMod', value: 25 },
  { table: 'Resolutions', type: 'RESOLUTION_WORLD_IDEOLOGY', column: 'VotesForFollowingIdeology', value: 2 },
  { table: 'Resolutions', type: 'RESOLUTION_WORLD_IDEOLOGY', column: 'OtherIdeologyRebellionMod', value: 2 },
  { table: 'Resolutions', type: 'RESOLUTION_PLAYER_EMBARGO', column: 'EmbargoPlayer', value: 1 },
  { table: 'Resolutions', type: 'RESOLUTION_BAN_LUXURY_HAPPINESS', column: 'NoResourceHappiness', value: 1 },
  { table: 'Resolutions', type: 'RESOLUTION_WORLD_FAIR', column: 'LeagueProjectEnabled', value: 'LEAGUE_PROJECT_WORLD_FAIR' },
  { table: 'Resolutions', type: 'RESOLUTION_DIPLOMATIC_VICTORY', column: 'LeadersVoteBonusOnFail', value: 2 },
  { table: 'Resolutions', type: 'RESOLUTION_STANDING_ARMY_TAX', column: 'QuorumPercent', value: 0 },
];
