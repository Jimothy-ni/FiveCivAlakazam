/**
 * Reasons a setting is left out that more than one table shares, kept in one place so every box that is hidden for the
 * same game limit says it in the same words. Pure data, no imports (tweaks.ts and the table fields both read it).
 */

/**
 * A building's meltdown chance. CvCity::doMeltdown (CvCity.cpp 13192) calls
 * CvUnitCombat::ApplyNuclearExplosionDamage(plot(), 1) with no attacker (CvUnitCombat.cpp 1893-1898); the city on that
 * tile is always among the hit, and its damage reads the attacker's owner unchecked (2044; also 1933 for units and 2011
 * when a city dies). Game test G440.
 */
export const MELTDOWN_WHY =
  'A meltdown crashes the game (game code bug): in the game’s code, the nuclear blast a meltdown sets off asks who fired it, and no one did. No building in the game uses it.';

/**
 * Advanced Start in Brave New World: every player starts with -1 points (CvPlayer.cpp
 * 774), no setup screen offers them, and only a script can grant them (Player:SetAdvancedStartPoints, CvLuaPlayer.cpp
 * 394-395), which no shipped script does.
 */
export const NO_ADVANCED_START =
  'a Brave New World game never gives Advanced Start points: the game’s code starts every player with none, no setup screen offers them, and only a script can grant them, which no script of the game does';
/** The same as a sentence of its own, for a box left out. */
export const ADVANCED_START_WHY = `A${NO_ADVANCED_START.slice(1)}.`;

/**
 * A technology's cost in the game's whole numbers (CvTechClasses.cpp 2023-2054, then 1427-1450 and 1954-1961): the cost
 * times five percentages (difficulty, map size, game speed, starting era, team), then × 10000, then × (100 + the map
 * size's percent for each city × cities) / 100, in 32 bits. Past 2,147,483,647 it comes out below 0: the technology is
 * learned at once and what is "left over" learns the next ones. The box limits keep one city safe at the worst ordinary
 * setting, Huge (130%) and Marathon (300%), and the rest is a warning over the whole mod (validate/numberRules.ts):
 * cost 50000 × 1.3 × 3 × 10000 = 1,950,000,000; map size 9500 (the dearest, Future Tech) × 5 × 3 × 10000 = 1,425,000,000;
 * 25% for each city: 37050 × 100 × (100 + 25 × 19) = 2,130,000,000 at 19 cities.
 */
export const RESEARCH_LIMIT_WHY = 'the game multiplies it by the map size, the game speed and the number of cities, and past the largest number it can hold a technology is learned at once';

/**
 * Columns a mod should not set, by table, with why: the box is hidden, and a value already stored (a hand edit, a
 * project from before the box was hidden) is said on validation (validate/shared.ts `checkColumnValue`): an `error` for
 * one that harms the game (other than 0, which is none), a `warning` for one that is harmless but does nothing.
 */
interface RefusedColumn { why: string; severity: 'error' | 'warning' }
const ADVANCED_START: RefusedColumn = { why: ADVANCED_START_WHY, severity: 'warning' };
export const REFUSED_COLUMNS: Readonly<Record<string, Readonly<Record<string, RefusedColumn>>>> = {
  Buildings: { NukeExplosionRand: { why: MELTDOWN_WHY, severity: 'error' } },
  // A stored Advanced Start price or points would pass silently.
  Technologies: { AdvancedStartCost: ADVANCED_START },
  Worlds: { AdvancedStartPointsMod: ADVANCED_START },
  HandicapInfos: { AdvancedStartPointsMod: ADVANCED_START, AIAdvancedStartPercent: ADVANCED_START },
};
