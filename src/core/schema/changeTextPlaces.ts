/**
 * Where the game shows the description a change can rewrite, by change area: the one hint of the "New description" box
 * said "in its tooltip and the Civilopedia" for kinds that have neither. An area not listed has words of its own for the
 * box (tweaks.ts `textWords`) or no such box. Each place is read in the game's interface files (Brave New World's copy,
 * else the base game's) or its code. No imports, so any schema file may read it first.
 */
export const DESCRIPTION_PLACES: Readonly<Record<string, string>> = {
  unit: 'in its tooltip and on its Civilopedia page', // ProductionPopup.lua, InfoTooltipInclude.lua, CivilopediaScreen.lua
  building: 'in its tooltip and on its Civilopedia page', // InfoTooltipInclude.lua 301
  technology: 'in its tooltip and on its Civilopedia page',
  policy: 'in its tooltip and on its Civilopedia page', // SocialPolicyPopup.lua 465, CivilopediaScreen.lua 3678
  // InfoTooltipInclude.lua 337, called only by UniqueBonuses.lua; CivilopediaScreen.lua 4852-4858 writes the Civilopedia text over it.
  improvement: 'where players choose a civilization. That is only for an improvement one civilization builds. Its Civilopedia page shows its Civilopedia text instead, when it has one',
  promotion: 'in its tooltip and on its Civilopedia page', // UnitPanel.lua 593, CivilopediaScreen.lua 2973
  project: 'in its tooltip and on its Civilopedia page', // InfoTooltipInclude.lua 369, CivilopediaScreen.lua 3561
  belief: 'on the religion screens and its Civilopedia page', // ReligionOverview.lua 324, CivilopediaScreen.lua 1345
  resource: 'on its Civilopedia page', // CivilopediaScreen.lua 4647
  feature: 'on its Civilopedia page', // CivilopediaScreen.lua 4474
  specialist: 'on its Civilopedia page', // CivilopediaScreen.lua 3736
  build: 'in the tooltip of its button', // UnitPanel.lua TipHandler
  trait: 'where players choose a civilization and while the game loads', // SelectCivilization.lua, LoadScreen.lua: Traits.Description
  gameSpeed: 'where players choose the game speed', // SelectGameSpeed.lua 70-72
  handicap: 'where players choose the difficulty', // SelectDifficulty.lua 57-59
  policyBranch: 'in its tooltip on the policy screen', // SocialPolicyPopup.lua 328
  process: 'in its tooltip in the production list', // ProductionPopup.lua 850, InfoTooltipInclude.lua 400
  resolution: 'on the World Congress screen', // CvVotingClasses.cpp 4128
  leagueProject: 'in the project’s own window', // LeagueProjectPopup.lua 102
  leagueReward: 'with the project it is a reward of', // CvVotingClasses.cpp 4706, LeagueProjectPopup.lua 203, CivilopediaScreen.lua 5083
};

/** What a place says after its first words (an exception), as a sentence of its own. */
const restOf = (place: string | undefined): string => {
  const rest = place?.slice(place.split(/[,.]/, 1)[0]!.length + 1).trim() ?? '';
  return rest && `${rest[0]!.toUpperCase()}${rest.slice(1)}${rest.endsWith('.') ? '' : '.'} `;
};

/** The hint of a change's "New description" box. */
export function descriptionHint(area: string): string {
  const place = DESCRIPTION_PLACES[area];
  // A place with an exception says it behind "More".
  return `${place ? `Shown ${place.split(/[,.]/, 1)[0]}` : 'The text the game shows for it'}. If you changed a number, say so here.\n${restOf(place)}The game’s own text does not follow your change of a number. For example: “Walls now give +8 defence.”`;
}
