/**
 * Words of the victory and World Congress tables that modules which import each other at load
 * all read: the columns neither a new item nor a change offers, with the game's reason (the table fields and the change
 * areas, tweaks.ts), and a congress name's two blanks (the field labels and worldCongress.ts). No imports, so any may
 * read it first. Every reason is from the game's code (docs/reference/game-code/ruins-victories-congress.md).
 */

/**
 * The World Congress's two pictures a new item may import, by place and column; their sizes and
 * words are the picture kinds of art/pictures.ts (`sessionSplash`, `projectSplash`). A change to a game victory, session
 * or project imports at the same places (areas.ts CHANGE_ASSETS; a victory's at `victoryPicture`).
 */
export const CONGRESS_PICTURES = {
  leagueSession: { place: 'sessionSplash', column: 'SessionSplashImage', file: 'LeagueSession' },
  leagueProject: { place: 'projectSplash', column: 'ProjectSplashImage', file: 'LeagueProject' },
} as const;

/** The two blanks of a congress name, as typed, and the game's own: how many sessions in a row the host has held (+1) and the host's capital (CvLeague::GetName, CvVotingClasses.cpp 1919-1936). */
export const NAME_BLANKS = { number: { typed: '[number]', game: '{@1_Ordinal}' }, city: { typed: '[city]', game: '{@2_CityName}' } } as const;

interface HiddenColumn {
  column: string;
  reason: string;
}

/** A victory's columns the game never reads or never meets. */
export const VICTORY_HIDDEN: readonly HiddenColumn[] = [
  {
    column: 'ReligionInAllCities',
    reason:
      /* CvCity::SetPlayersReligion, CvCity.cpp 9065, is never called */ 'The game can never meet it: it asks that every city follows its owner’s religion, but the game never records that for any city, so a victory with it could never be won.',
  },
  { column: 'VictoryDelayTurns', reason: /* CvTeam::getVictoryDelay, CvTeam.cpp 4706-4727 */ 'The game starts no countdown with it, so it does nothing by itself.' },
  { column: 'Permanent', reason: /* CvInfos.cpp 2609-2663 */ 'The game reads it but never uses it.' },
  { column: 'NumCultureCities', reason: /* CvInfos.cpp 2609-2663 */ 'The game reads it but never uses it.' },
  { column: 'TotalCultureRatio', reason: /* CvInfos.cpp 2609-2663 */ 'The game reads it but never uses it.' },
  { column: 'CityCulture', reason: /* CvInfos.cpp 2609-2663 */ 'The game reads it but never uses it.' },
  { column: 'VictoryMovie', reason: /* CvVictoryInfo::getMovie has no caller */ 'A film the game reads but never plays.' },
  { column: 'Civilopedia', reason: /* CivilopediaScreen.lua included */ 'The game keeps this text but shows it on no screen.' },
];

/** A new victory's end-screen picture and sound, which the end screen never reads for it. */
export const NEW_VICTORY_ART_HIDDEN: readonly HiddenColumn[] = [
  {
    column: 'VictoryBackground',
    reason:
      /* EndGameMenu.lua 66-73; 186-199 */ 'The end screen shows a picture only for the game’s five victories, found by their names; for any other it shows the Time victory’s picture and sound, so a new victory’s own is never read. A change to one of the five can pick its picture.',
  },
  {
    column: 'Audio',
    reason: /* EndGameMenu.lua 193-200 */ 'The end screen plays a sound only for the game’s five victories, by their names; any other gets the Time victory’s. A change to one of the five can pick its sound.',
  },
];

/** A resolution's columns the app writes or no resolution of this mod can use. */
export const RESOLUTION_HIDDEN: readonly HiddenColumn[] = [
  {
    column: 'VoterDecision',
    reason:
      /* CvEnactProposal::IsPassed, CvVotingClasses.cpp 1110-1155 */ 'Written as Yea or Nay: the game passes an ordinary resolution only on that vote; a vote for a civilization passes only for the World Leader and Choose Host resolutions, so any other would never pass.',
  },
  {
    column: 'ProposerDecision',
    reason:
      /* each effect reads that pick, CvVotingClasses.cpp 1233-1258; it has no choices, 2853-2931 */ 'Written from its effects: an embargo asks the proposer for a civilization, a luxury ban or bonus for a luxury, the religion effects for a religion, the ideology effects for an ideology, the rest for nothing. A city is never offered by the game.',
  },
  { column: 'AutomaticProposal', reason: /* CvVotingClasses.cpp 10391 */ 'The game reads it but never uses it.' },
  {
    column: 'DiplomaticVictory',
    reason:
      /* IsPassed, 1110-1155; 2602-2621 */ 'Only the game’s World Leader resolution can elect a winner, for the Diplomatic victory. Change World Leader instead.',
  },
  {
    column: 'ChangeLeagueHost',
    reason: /* IsPassed, 1110-1155 */ 'Only the game’s Choose Host resolution changes the host: it needs a vote for a civilization, which only it and World Leader can pass. Change Choose Host instead.',
  },
];

/** A new resolution's column that only a vote for a civilization reads (a change to World Leader offers it). */
export const NEW_RESOLUTION_HIDDEN: readonly HiddenColumn[] = [
  {
    column: 'LeadersVoteBonusOnFail',
    reason:
      /* CvLeague, CvVotingClasses.cpp 5437-5462 */ 'Extra delegates for the two leaders when a vote for a civilization fails: a new resolution is voted on Yea or Nay, so it is never read. A change to World Leader offers it.',
  },
];

/** What researching a game-ending technology does, in the words every place uses (the technology's hint, the warnings). */
export const ENDS_GAME_WORDS =
  'when any team researches it, the team with the most victory points wins the first victory that is “Won by victory points” and the game ends, whatever that victory’s other conditions; teams tied for most are drawn at random, and if no team has a point the draw is among every team slot of the game, city-states, dead and empty slots included. With no such victory, as in the game itself, the game does not end: a winner is drawn at random every turn from then on with no victory to show, and the Time victory is no longer given on the last turn';

/** When a special session's own words are not shown (CvVotingClasses.cpp 5028-5057, 6901): founding shows the game's. */
export const SESSION_FOUNDING_WORDS = 'Not shown when the World Congress is founded in this era: the game has words of its own for that.';
