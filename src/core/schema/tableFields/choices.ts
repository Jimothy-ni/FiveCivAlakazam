/**
 * Choices for the Type columns the editors offer as pickers, from the game
 * catalogues. A table file swaps a code box (`tx(...)`) for a picker
 * (`pick(..., CHOICE)`) with one of these; a stored value not in the list
 * stays shown.
 */

import { britishSpelling, CIVILIAN_ATTACK_PRIORITIES, ERAS as ERA_TYPES, FLAVOR_NAMES, YIELD_TYPES } from '../civ5data';
import {
  DB_BUILDING_ART_TAGS,
  DB_IMPROVEMENT_ART_TAGS,
  DB_UNIT_ART_TAGS,
  DB_RESOURCE_ART_TAGS,
  DB_BUILDING_CLASSES,
  DB_CIVILIZATIONS,
  DB_GREAT_WORKS,
  DB_INVISIBLES,
  DB_LEAGUE_PROJECTS,
  DB_LEAGUE_REWARDS,
  DB_RESOLUTIONS,
  DB_ROUTES,
  DB_MOVE_RATES,
  DB_POLICY_BRANCHES,
  DB_PROJECTS,
  DB_PROMOTIONS,
  DB_SPECIAL_UNITS,
  DB_UNIT_AIS,
  DB_UNIT_CLASSES,
  DB_UNIT_COMBATS,
  DB_HANDICAPS,
} from '../civ5db.generated';
import { buildingOptionGroups, featureOptionGroups, DIG_OPTION_GROUP, improvementOptionGroups, resourceOptionGroups, specialistOptionGroups, terrainOptionGroups, unitOptionGroups, policyOptionGroups } from '../catalog';
import type { ColumnChoices } from './types';

const typed = (rows: { type: string; label: string }[]) => rows.map((r) => ({ value: r.type, label: britishSpelling(r.label) }));

export const TECHS: ColumnChoices = { techs: true };
/** The eras; this mod's own are offered too. (An artifact's are fewer: tableFields/greatWorks.ts.) */
export const ERAS: ColumnChoices = { options: typed(ERA_TYPES), own: ['era'] };
/** The game's policies by branch, then the branch openers and finishers (catalog.ts `policyOptionGroups`), then this mod's own. */
export const POLICIES: ColumnChoices = { groups: policyOptionGroups(), own: ['anyPolicy'] };
export const POLICY_BRANCHES: ColumnChoices = { options: typed(DB_POLICY_BRANCHES) };
export const PROMOTIONS: ColumnChoices = { options: typed(DB_PROMOTIONS), own: ['promotion'] };
/** The same for a box that gives the promotion: it offers to make a new one there. */
export const GIVEN_PROMOTIONS: ColumnChoices = { ...PROMOTIONS, make: 'promotion' };
/** The game's civilizations; this mod's own are offered too. */
export const CIVILIZATIONS: ColumnChoices = { options: typed(DB_CIVILIZATIONS), own: ['civilization'] };
/** The game's resources; this mod's own are offered too ("Name (this mod)"). */
export const RESOURCES: ColumnChoices = { groups: resourceOptionGroups(), own: ['resource'] };
/** The game's improvements; this mod's own are offered too ("Name (this mod)"). */
export const IMPROVEMENTS: ColumnChoices = { groups: improvementOptionGroups(), own: ['improvement'] };
/** The improvements one can be built over: those, and the Archaeological Dig a Landmark goes over. */
export const BUILT_OVER_IMPROVEMENTS: ColumnChoices = { groups: [...improvementOptionGroups(), DIG_OPTION_GROUP], own: ['improvement'] };
export const TERRAINS: ColumnChoices = { groups: terrainOptionGroups() };
export const DOMAINS: ColumnChoices = {
  options: [
    { value: 'DOMAIN_LAND', label: 'Land' },
    { value: 'DOMAIN_SEA', label: 'Sea' },
    { value: 'DOMAIN_AIR', label: 'Air' },
    { value: 'DOMAIN_HOVER', label: 'Hover (land and shallow water)' },
    { value: 'DOMAIN_IMMOBILE', label: 'Immobile' },
  ],
};

// The lists that turn code boxes into pickers.
/** The game's unit types; this mod's own are offered too ("Name (this mod)"). */
export const UNIT_COMBATS: ColumnChoices = { options: typed(DB_UNIT_COMBATS), own: ['unitCombat'] };
/** The game's difficulty levels (AI Default is the one computer players play at); this mod's own are offered too. */
export const HANDICAPS: ColumnChoices = { options: typed(DB_HANDICAPS), own: ['handicap'] };
export const UNIT_AIS: ColumnChoices = { options: typed(DB_UNIT_AIS) };
/** Unit classes; this project's units are offered too ("Name (this mod)"). */
export const UNIT_CLASSES: ColumnChoices = { options: typed(DB_UNIT_CLASSES), projectUnits: true };
/** The same for a box that gives a free unit: it offers to make a new one there. */
export const GIVEN_UNIT_CLASSES: ColumnChoices = { ...UNIT_CLASSES, make: 'unit' };
export const SPECIAL_UNITS: ColumnChoices = { options: typed(DB_SPECIAL_UNITS) };
export const PROJECTS: ColumnChoices = { options: typed(DB_PROJECTS), projectProjects: true };
/** The victories (Victories), in words: a project's "only in games where this victory is on". */
export const VICTORIES: ColumnChoices = {
  options: [
    { value: 'VICTORY_SPACE_RACE', label: 'Science victory (the spaceship)' },
    { value: 'VICTORY_DOMINATION', label: 'Domination victory' },
    { value: 'VICTORY_CULTURAL', label: 'Cultural victory' },
    { value: 'VICTORY_DIPLOMATIC', label: 'Diplomatic victory' },
    { value: 'VICTORY_TIME', label: 'Time victory (best score when the game ends)' },
  ],
  // This mod's own victories too.
  own: ['victory'],
};
/**
 * The pictures and speeches of the game's five victories, which a change to one of them may
 * swap (the end screen reads them by the victory's name, EndGameMenu.lua 66-73, 193-200).
 */
export const VICTORY_PICTURES: ColumnChoices = {
  options: [
    { value: 'Victory_Score.dds', label: 'Time victory’s picture' },
    { value: 'Victory_Scientific.dds', label: 'Science victory’s picture (the spaceship)' },
    { value: 'Victory_Military.dds', label: 'Domination victory’s picture' },
    { value: 'Victory_Cultural.dds', label: 'Cultural victory’s picture' },
    { value: 'Victory_Diplomatic.dds', label: 'Diplomatic victory’s picture' },
  ],
};
export const VICTORY_SOUNDS: ColumnChoices = {
  options: [
    { value: 'AS2D_VICTORY_SPEECH_ALTERNATE_CONQUEST_VICTORY', label: 'Time victory’s speech' },
    { value: 'AS2D_VICTORY_SPEECH_SCIENCE_VICTORY', label: 'Science victory’s speech' },
    { value: 'AS2D_VICTORY_SPEECH_CONQUEST_VICTORY', label: 'Domination victory’s speech' },
    { value: 'AS2D_VICTORY_SPEECH_CULTURE_VICTORY', label: 'Cultural victory’s speech' },
    { value: 'AS2D_VICTORY_SPEECH_DIPLOMATIC_VICTORY', label: 'Diplomatic victory’s speech' },
  ],
};
/**
 * The resolutions a special session may put to the vote at once or again and again: one whose proposer picks
 * nothing (the game proposes it with no choice, CvVotingClasses.cpp 2265-2269 and 5300-5306), this mod's own too.
 */
export const SESSION_RESOLUTIONS: ColumnChoices = {
  options: DB_RESOLUTIONS.filter((r) => r.proposer === 'RESOLUTION_DECISION_NONE').map((r) => ({ value: r.type, label: r.label })),
  own: ['sessionResolution'],
};
/** World Congress projects, this mod's own too. */
export const LEAGUE_PROJECTS: ColumnChoices = { options: typed(DB_LEAGUE_PROJECTS.map((p) => ({ type: p.type, label: p.label }))), own: ['leagueProject'] };
/** World Congress project rewards, this mod's own too. */
export const LEAGUE_REWARDS: ColumnChoices = { options: typed(DB_LEAGUE_REWARDS), own: ['leagueReward'] };
/** Great Works, grouped by kind (Art, Literature, Music, Artifact); this mod's own are offered too. */
export const GREAT_WORKS: ColumnChoices = {
  own: ['greatWork'],
  groups: [...new Set(DB_GREAT_WORKS.map((g) => g.kind))].map((kind) => ({
    label: kind,
    options: DB_GREAT_WORKS.filter((g) => g.kind === kind).map((g) => ({ value: g.type, label: g.label })),
  })),
};
export const INVISIBLES: ColumnChoices = { options: typed(DB_INVISIBLES) };
export const MOVE_RATES: ColumnChoices = { options: typed(DB_MOVE_RATES) };
/** Building classes; this project's buildings are offered too ("Name (this mod)"). */
export const BUILDING_CLASSES: ColumnChoices = { options: typed(DB_BUILDING_CLASSES), projectBuildings: true };
export const CIVILIAN_PRIORITIES: ColumnChoices = { options: typed(CIVILIAN_ATTACK_PRIORITIES) };
/** Base building 3D models, named after the buildings that use each. */
export const BUILDING_ART: ColumnChoices = { options: typed(DB_BUILDING_ART_TAGS) };
/** The game units' 3D models (Units.UnitArtInfo), each with the units that use it; a model of the mod's own is typed. */
export const UNIT_ART: ColumnChoices = { options: typed(DB_UNIT_ART_TAGS), typed: 'Or type a model’s name' };
/** The game improvements' 3D models (Improvements.ArtDefineTag), each with the improvements that use it. */
export const IMPROVEMENT_ART: ColumnChoices = { options: typed(DB_IMPROVEMENT_ART_TAGS) };
/** The game resources' map models (Resources.ArtDefineTag), each with the resources that use it. */
export const RESOURCE_ART: ColumnChoices = { options: typed(DB_RESOURCE_ART_TAGS) };
/**
 * The corner of a wonder picture that stays in view as the finished-wonder popup shrinks it (`Buildings.WonderSplashAnchor`,
 * read by WonderPopup.lua 41-44 as the image's anchor, "T,R" when empty). The game's buildings use R,T (134), L,B (4)
 * and L,T (2) (Buildings.csv); bottom right is the fourth corner the same anchor takes.
 */
export const WONDER_SPLASH_ANCHORS: ColumnChoices = {
  ownRule: true,
  options: [
    { value: 'R,T', label: 'Top right (most of the game’s wonders)' },
    { value: 'L,T', label: 'Top left' },
    { value: 'L,B', label: 'Bottom left' },
    { value: 'R,B', label: 'Bottom right' },
  ],
};

// The lists child-table rows pick from (src/core/schema/childTables).
export const YIELDS: ColumnChoices = { options: typed(YIELD_TYPES) };
/** The game's goals (flavors); this mod's own are offered too, by their Type. */
export const FLAVORS: ColumnChoices = { options: typed(FLAVOR_NAMES), own: ['flavor'] };
/** The game's road and railroad: a mod cannot make another, as the game draws no third (religions-great-works-routes.md Part 8). */
export const ROUTES: ColumnChoices = { options: typed(DB_ROUTES) };
export const FEATURES: ColumnChoices = { groups: featureOptionGroups() };
export const SPECIALISTS: ColumnChoices = { groups: specialistOptionGroups() };
export const UNITS: ColumnChoices = { groups: unitOptionGroups() };
/** The game's buildings and wonders; this mod's own are offered too ("Name (this mod)"), by their Type. */
export const BUILDINGS: ColumnChoices = { groups: buildingOptionGroups(), own: ['building'] };
