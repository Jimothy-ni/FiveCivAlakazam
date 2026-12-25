/**
 * Columns the app sets itself, per game table: the row's identity, its text
 * keys and icons, and (for units and buildings) the class that ties it into
 * the game. The generators write these from a component's own fields; a column
 * edit of a new item (its `columns`) that set one would overwrite the identity
 * or point the row at text and art that do not exist.
 *
 * One list, used by validation (which refuses them) and by the editors (which
 * must not offer them). When a generator starts writing another column of a
 * table, add it here in the same change.
 */

import { gameColumnsOnly } from '../otherMods';

/** Written on every new row that has the column. */
const MANAGED_COMMON = ['ID', 'Type', 'Description', 'ShortDescription', 'Help', 'Strategy', 'Civilopedia', 'CivilopediaTag', 'IconAtlas', 'PortraitIndex'];

export const MANAGED_COLUMNS: Record<string, ReadonlySet<string>> = {
  // Its tooltip's extra line is a text of its own.
  Units: new Set([...MANAGED_COMMON, 'Class', 'UnitFlagAtlas', 'UnitFlagIconOffset', 'Requirements']),
  // generate/building.ts writes a wonder's own quote as a text key.
  // Its theming tip is a text of its own; the art a model comes with follows "Looks like (3D model)".
  Buildings: new Set([...MANAGED_COMMON, 'BuildingClass', 'Quote', 'WonderSplashAudio', 'ThemingBonusHelp']),
  // Its cost, era and square are its own boxes (columns of its `columns`, format 9).
  Technologies: new Set([...MANAGED_COMMON, 'Quote']),
  Improvements: new Set([...MANAGED_COMMON]),
  Resources: new Set([...MANAGED_COMMON]),
  // generate/era.ts gives the new era its own Abbreviation text key.
  Eras: new Set([...MANAGED_COMMON, 'Abbreviation']),
  // generate/clonedComponent.ts points PediaEntry at the promotion's own name.
  UnitPromotions: new Set([...MANAGED_COMMON, 'PediaEntry']),
  // generate/clonedComponent.ts gives an adopted policy its own icon too.
  Policies: new Set([...MANAGED_COMMON, 'IconAtlasAchieved']),
  Beliefs: new Set([...MANAGED_COMMON]),
  GameSpeeds: new Set([...MANAGED_COMMON]),
  HandicapInfos: new Set([...MANAGED_COMMON]),
  Projects: new Set([...MANAGED_COMMON]),
  // A new city focus (generate/clonedComponent.ts).
  Processes: new Set([...MANAGED_COMMON]),
  // generate/clonedComponent.ts: a victory's Hall of Fame line is a text of its own; a
  // resolution's two decisions are written from its effects; a name's words are its NameKey; a project's city focus is
  // its own copy; an award's messages are written for it (generate/victoryAward.ts).
  Victories: new Set([...MANAGED_COMMON, 'VictoryStatement']),
  Resolutions: new Set([...MANAGED_COMMON, 'VoterDecision', 'ProposerDecision']),
  LeagueSpecialSessions: new Set([...MANAGED_COMMON, 'SessionSplashImage']),
  LeagueNames: new Set([...MANAGED_COMMON, 'NameKey']),
  LeagueProjects: new Set([...MANAGED_COMMON, 'Process', 'ProjectSplashImage']),
  LeagueProjectRewards: new Set([...MANAGED_COMMON]),
  SmallAwards: new Set([...MANAGED_COMMON, 'Notification', 'TeamNotification']),
  // generate/clonedComponent.ts gives a city-state its own adjective ("Genevan") from its own field.
  MinorCivilizations: new Set([...MANAGED_COMMON, 'Adjective']),
  // generate/greatWork.ts writes a Great Work's words (Quote), its picture (a painting's own, else its kind's) and sound.
  GreatWorks: new Set([...MANAGED_COMMON, 'Quote', 'Image', 'Audio']),
  // generate/religion.ts writes a religion's small icon in text (the game's general religion symbol).
  Religions: new Set([...MANAGED_COMMON, 'IconString']),
  // generate/concept.ts writes an encyclopedia page's title and text, and its unread Topic (the title's key).
  Concepts: new Set(['ID', 'Type', 'Description', 'Summary', 'Topic']),
  // generate/aiLeaning.ts writes a leaning's advice as a text key of its own, who it is for and how often it is tested
  // (schema/aiLeanings.ts AI_LEANING_MANAGED). A change to a game strategy offers the last four as boxes of its own
  // (tweaks.ts tweakExtraGroups) and its advice as its text.
  AIEconomicStrategies: new Set(['ID', 'Type', 'AdvisorCounsel', 'NoMinorCivs', 'CheckTriggerTurnCount', 'MinimumNumTurnsExecuted', 'WeightThreshold']),
  // A unit type's name; an ancient ruin reward's name (its ChooseDescription, the Shoshone's
  // choice line) and message (its Description), both written by generate/clonedComponent.ts.
  UnitCombatInfos: new Set([...MANAGED_COMMON]),
  GoodyHuts: new Set([...MANAGED_COMMON, 'ChooseDescription']),
  // A new civilization's leader: its identity, texts, portrait and borrowed scene (generate/civilization.ts).
  Leaders: new Set([...MANAGED_COMMON, 'ArtDefineTag']),
  Civilizations: new Set([
    ...MANAGED_COMMON,
    'Adjective',
    'DefaultPlayerColor',
    'ArtDefineTag',
    'ArtStyleType',
    'ArtStyleSuffix',
    'ArtStylePrefix',
    'AlphaIconAtlas',
    'MapImage',
    'DawnOfManQuote',
    'DawnOfManImage',
    'DawnOfManAudio',
  ]),
};

/**
 * Extra columns an older project may hold that the app now writes itself
 * (format 5 accepted them as extra columns). They load with a warning instead
 * of blocking export, and are not written: the app's own value wins.
 */
export const LEGACY_MANAGED: Record<string, ReadonlySet<string>> = {
  Units: new Set(['Class']),
  Eras: new Set(['Abbreviation']),
  Technologies: new Set(['Quote']),
};

/**
 * A component's column edits (its `changes`) without the ones the app writes itself (see MANAGED_COLUMNS), and without
 * the columns another mod adds (otherMods.ts): those are written after the item, in a file of their own
 * (generate/otherMods.ts), so the item's own rows stand whatever that mod does.
 */
export function writableExtraColumns<T extends string | number | boolean | null>(table: string, extra: Record<string, T> | undefined): Record<string, T> {
  const managed = MANAGED_COLUMNS[table];
  return gameColumnsOnly(table, Object.fromEntries(Object.entries(extra ?? {}).filter(([col]) => !managed?.has(col))));
}
