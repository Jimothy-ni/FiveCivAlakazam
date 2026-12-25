/**
 * What each area is for, in the words of a player's goal: the one grouping the Add chooser's two lists ("Everything
 * you can create", "Everything you can change") and its search share, so a kind sits under the same heading in both.
 * The computer players' thinking and the game's screens, keys and animations go under "Advanced", folded.
 *
 * Every area a person can create or change has a purpose; the record's type names
 * every one, so a new area cannot be left out.
 */
import type { Area } from '../types';

export const PURPOSES = [
  'Cities and buildings',
  'Civilizations and units',
  'Land and exploration',
  'Research and culture',
  'Religion',
  'Game setup and victory',
  'World Congress',
  'Advanced',
] as const;
export type Purpose = (typeof PURPOSES)[number];

/** The global rules and the rules the game sets after loading have a page of their own (Game rules), not a purpose. */
type PurposeArea = Exclude<Area, 'defines' | 'postDefine'>;

export const AREA_PURPOSE: Readonly<Record<PurposeArea, Purpose>> = {
  building: 'Cities and buildings',
  process: 'Cities and buildings',
  project: 'Cities and buildings',
  specialist: 'Cities and buildings',
  yield: 'Cities and buildings',

  civilization: 'Civilizations and units',
  trait: 'Civilizations and units',
  leader: 'Civilizations and units',
  unit: 'Civilizations and units',
  unitCombat: 'Civilizations and units',
  promotion: 'Civilizations and units',
  cityState: 'Civilizations and units',
  unitAction: 'Civilizations and units',
  automation: 'Civilizations and units',
  specialUnit: 'Civilizations and units',
  // The five kinds of city-state and the six influence levels (pictures and words).
  cityStateKind: 'Civilizations and units',
  cityStateStatus: 'Civilizations and units',

  improvement: 'Land and exploration',
  build: 'Land and exploration',
  resource: 'Land and exploration',
  terrain: 'Land and exploration',
  feature: 'Land and exploration',
  naturalWonder: 'Land and exploration',
  route: 'Land and exploration',
  goodyHut: 'Land and exploration',
  lakeRiver: 'Land and exploration',

  technology: 'Research and culture',
  era: 'Research and culture',
  policy: 'Research and culture',
  policyBranch: 'Research and culture',
  greatWork: 'Research and culture',
  // A Great Work slot's pictures and tooltips.
  greatWorkSlot: 'Research and culture',
  concept: 'Research and culture',

  religion: 'Religion',
  belief: 'Religion',

  gameSpeed: 'Game setup and victory',
  handicap: 'Game setup and victory',
  worldSize: 'Game setup and victory',
  gameOption: 'Game setup and victory',
  victory: 'Game setup and victory',
  victoryAward: 'Game setup and victory',
  historicRanking: 'Game setup and victory',
  month: 'Game setup and victory',
  turnTimer: 'Game setup and victory',

  resolution: 'World Congress',
  leagueSession: 'World Congress',
  leagueName: 'World Congress',
  leagueProject: 'World Congress',
  leagueReward: 'World Congress',

  aiLeaning: 'Advanced',
  // A goal of this mod's own that its leaders and items can be given a value of.
  flavor: 'Advanced',
  // Rows of a list another mod makes.
  otherModList: 'Advanced',
  economicStrategy: 'Advanced',
  militaryStrategy: 'Advanced',
  cityStrategy: 'Advanced',
  grandStrategy: 'Advanced',
  citySpecialization: 'Advanced',
  tacticalMove: 'Advanced',
  formation: 'Advanced',
  movementRate: 'Advanced',
  command: 'Advanced',
  interfaceMode: 'Advanced',
  control: 'Advanced',
  replayGraph: 'Advanced',
};
