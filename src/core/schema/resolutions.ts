/**
 * A World Congress resolution in words and rules: what its proposer picks, which follows
 * from its effects. One source for the generator (new and changed rows), the validation and the preview; what it does, said
 * from its numbers for its tooltip, is in ../modTexts.ts. What the game does with each part: docs/reference/game-code/ruins-victories-congress.md,
 * Part I (CvActiveResolution::DoEffects, CvVotingClasses.cpp 1222-1446; the picks it reads, 1233-1258).
 * Browser-safe, no React.
 */

import { DB_RESOLUTIONS } from './civ5db.generated';
import { columnWords } from './tableFields';

type ProposerDecision =
  | 'RESOLUTION_DECISION_NONE'
  | 'RESOLUTION_DECISION_OTHER_MAJOR_CIV_MEMBER'
  | 'RESOLUTION_DECISION_ANY_LUXURY_RESOURCE'
  | 'RESOLUTION_DECISION_RELIGION'
  | 'RESOLUTION_DECISION_IDEOLOGY';

/** The vote every resolution of this mod is put to: Yea or Nay, the only one an ordinary resolution passes on. */
export const YES_OR_NO = 'RESOLUTION_DECISION_YES_OR_NO';

/**
 * The effects that read the proposer's pick, and what the pick is: the embargo a civilization other than the
 * proposer's own (as the game's Embargo), a luxury for the ban and the copies, a religion, an ideology.
 */
export const EFFECT_PICK: Readonly<Record<string, ProposerDecision>> = {
  EmbargoPlayer: 'RESOLUTION_DECISION_OTHER_MAJOR_CIV_MEMBER',
  NoResourceHappiness: 'RESOLUTION_DECISION_ANY_LUXURY_RESOURCE',
  ResourceQuantity: 'RESOLUTION_DECISION_ANY_LUXURY_RESOURCE',
  VotesForFollowingReligion: 'RESOLUTION_DECISION_RELIGION',
  HolyCityTourism: 'RESOLUTION_DECISION_RELIGION',
  ReligionSpreadStrengthMod: 'RESOLUTION_DECISION_RELIGION',
  VotesForFollowingIdeology: 'RESOLUTION_DECISION_IDEOLOGY',
  OtherIdeologyRebellionMod: 'RESOLUTION_DECISION_IDEOLOGY',
};

/** What each pick is, in words ("a luxury"). */
export const PICK_WORDS: Readonly<Record<ProposerDecision, string>> = {
  RESOLUTION_DECISION_NONE: 'nothing',
  RESOLUTION_DECISION_OTHER_MAJOR_CIV_MEMBER: 'another civilization',
  RESOLUTION_DECISION_ANY_LUXURY_RESOURCE: 'a luxury',
  RESOLUTION_DECISION_RELIGION: 'a religion',
  RESOLUTION_DECISION_IDEOLOGY: 'an ideology',
};

/** Every effect column of a resolution, in the order the editor shows them (the table fields' groups). */
export const EFFECT_COLUMNS = [
  'OneTimeGold', 'OneTimeGoldPercent', 'RaiseCityStateInfluenceToNeutral',
  'UnitMaintenanceGoldPercent', 'MemberDiscoveredTechMod', 'CulturePerWonder', 'CulturePerNaturalWonder', 'GreatPersonTileImprovementCulture',
  'LandmarkCulture', 'ArtsyGreatPersonRateMod', 'ScienceyGreatPersonRateMod', 'GoldPerTurn', 'EmbargoCityStates', 'NoTrainingNuclearWeapons',
  'ResourceQuantity', 'VotesForFollowingReligion', 'HolyCityTourism', 'ReligionSpreadStrengthMod', 'VotesForFollowingIdeology', 'OtherIdeologyRebellionMod',
  'EmbargoPlayer', 'NoResourceHappiness', 'LeagueProjectEnabled',
] as const;

/**
 * The effects that keep a resolution in force once it passes (CvResolutionEffects::HasOngoingEffects,
 * CvVotingClasses.cpp 241-304): a resolution with one is kept and can be repealed; one with none applies once and is
 * dropped. A session vote held at once or again and again on one kept in force stops later votes (5300-5306, 5491-5505).
 */
export const ONGOING_COLUMNS = [
  'GoldPerTurn', 'ResourceQuantity', 'EmbargoCityStates', 'EmbargoPlayer', 'NoResourceHappiness', 'UnitMaintenanceGoldPercent', 'MemberDiscoveredTechMod',
  'CulturePerWonder', 'CulturePerNaturalWonder', 'NoTrainingNuclearWeapons', 'VotesForFollowingReligion', 'HolyCityTourism', 'ReligionSpreadStrengthMod',
  'VotesForFollowingIdeology', 'OtherIdeologyRebellionMod', 'ArtsyGreatPersonRateMod', 'ScienceyGreatPersonRateMod', 'GreatPersonTileImprovementCulture', 'LandmarkCulture',
] as const;

/** Whether a column's value is an effect that is on (a number other than 0, a Yes, a project named). */
export function effectOn(value: unknown): boolean {
  if (value === null || value === undefined || value === '' || value === false) return false;
  if (typeof value === 'number') return value !== 0;
  if (value === true) return true;
  const n = Number(value);
  return Number.isFinite(n) ? n !== 0 : true;
}

/**
 * What the proposer picks, from the effects a resolution ends with: the pick its effects read, NONE when none reads
 * one. `clash`: two effects that read different picks, which one resolution cannot ask for (validation's error).
 */
export function resolutionPick(value: (column: string) => unknown): { pick: ProposerDecision; by: string[]; clash?: [string, string] | undefined } {
  let pick: ProposerDecision = 'RESOLUTION_DECISION_NONE';
  const by: string[] = [];
  for (const [column, needs] of Object.entries(EFFECT_PICK)) {
    if (!effectOn(value(column))) continue;
    if (pick !== 'RESOLUTION_DECISION_NONE' && needs !== pick) return { pick, by, clash: [by[0]!, column] };
    pick = needs;
    by.push(column);
  }
  return { pick, by };
}

/** The game's own resolution's two decisions (undefined for one this mod makes). */
export function gameResolution(type: string | undefined): { voter: string; proposer: string } | undefined {
  return DB_RESOLUTIONS.find((r) => r.type === type);
}

const label = (column: string) => columnWords('Resolutions', column)?.spec.label ?? column;
/** The words of an effect column, for messages ("Unit upkeep (%)"). */
export const effectLabel = label;
