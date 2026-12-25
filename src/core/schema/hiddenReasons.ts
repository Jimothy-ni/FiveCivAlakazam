/**
 * Reasons a column is hidden that more than one schema file gives (a new item's table fields and a change area), kept
 * in a module with no imports: tableFields files load through fieldLabels and tweaks, so a reason imported from one of
 * those modules would be read before it is set.
 */

/**
 * Why a promotion's help when it cannot be taken is not offered, new or changed (as a build's
 * DisabledHelp is treated in tweaks.ts).
 */
export const PROMOTION_DISABLED_HELP_REASON =
  /* UnitPanel.lua 231, Game.CanHandleAction; for a promotion the game’s code asks only CvUnit::canPromote and ignores “could take it later”, CvUnit.cpp 1917-1921, CvGame.cpp 2929-2931; UnitPanel.lua 1523-1531; game test G448 */ 'Probably never shown: a promotion’s button appears only when the unit can take it now. Say what it needs in its help text instead.';
