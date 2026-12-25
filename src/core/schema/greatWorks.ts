/**
 * A Great Work in words: the kinds a new one may be, the kinds of dig site an artifact is
 * found at, which Great Person carries which kind, and what this mod's items do with a work. The one source the
 * editor, validation, the generator and "What this mod does" read. Every claim is from the game's code
 * (docs/reference/game-code/religions-great-works-routes.md, Parts 2 and 3); the base values the hints cite are in CITED
 * (tableFields/greatWorks.ts). Browser-safe, no React.
 */

import type { ModComponent, ModProject } from '../types';
import { isNew, isTweak } from '../types';
import { componentTypeName } from '../ids';
import { DB_GREAT_WORKS } from './civ5db.generated';
import { ERAS } from './civ5data';
import { isYes } from '../yes';

/** What a kind of Great Work is to the game: its class (`GreatWorkClassType`), its slot, and the shared picture its popup shows. */
interface GreatWorkKind {
  /** The class: GREAT_WORK_LITERATURE, … */
  type: string;
  /** In words, as the "What kind" choice says it. */
  label: string;
  /** What it is and where it goes, in words. */
  hint: string;
  /** One of it, in a sentence ("a writing", "a piece of music", "an artifact"). */
  one: string;
  /** The kind of slot it fills (GreatWorkClasses.SlotType): art and artifacts share one. */
  slot: string;
  /** The Great Person whose names carry the game's own works of the kind (none for an artifact). */
  carrier?: { unit: string; words: string } | undefined;
  /** The picture its popup shows with none of its own: the game's one background for every work of the kind (an artifact has no popup). */
  image?: string | undefined;
  /** The sound its popup plays, when every game work of the kind shares one (a painting's); else none. */
  audio?: string | undefined;
  /**
   * The columns of its row only this kind reads (an artifact's dig site and era, a writing's "found only by
   * archaeologists"): the one list the editor (which boxes it shows, what a change of kind takes out), validation (a
   * value its kind never reads) and the generator (what it writes) read.
   */
  reads: readonly string[];
  /** Its words (`Quote`) are shown when it is opened: a writing's and music's popup; an artifact opens none. */
  showsWords: boolean;
}

/**
 * The kinds of Great Work, in the order "What kind" shows them. The game has four classes, named in its code
 * (CvCultureClasses.cpp: swapping and themes know only these four; religions-great-works-routes.md Part 4), so no other kind can
 * be made. The popup shows the picture its row names, whatever its kind (GreatWorkPopup.lua 89-101): the imported one
 * (`assets.image`), which a painting must have; a writing or music without one shows the background the game gives all of its kind.
 */
export const GREAT_WORK_KINDS: readonly GreatWorkKind[] = [
  {
    type: 'GREAT_WORK_LITERATURE',
    slot: 'GREAT_WORK_SLOT_LITERATURE',
    label: 'Writing',
    one: 'a writing',
    hint: 'A book, poem or play. It fills a writing slot, such as the Amphitheater’s, and shows its words when opened.',
    carrier: { unit: 'UNIT_WRITER', words: 'Great Writer' },
    image: 'GreatWriter_Background.dds',
    reads: ['ArchaeologyOnly'],
    showsWords: true,
  },
  {
    type: 'GREAT_WORK_MUSIC',
    slot: 'GREAT_WORK_SLOT_MUSIC',
    label: 'Music',
    one: 'a piece of music',
    hint: 'A piece of music. It fills a music slot, such as the Opera House’s.',
    carrier: { unit: 'UNIT_MUSICIAN', words: 'Great Musician' },
    image: 'GreatMusician_Background.dds',
    reads: [],
    showsWords: true,
  },
  {
    type: 'GREAT_WORK_ARTIFACT',
    slot: 'GREAT_WORK_SLOT_ART_ARTIFACT',
    label: 'Artifact',
    one: 'an artifact',
    hint: 'Something archaeologists dig up at a dig site. It fills an art slot, such as the Museum’s, beside paintings.',
    reads: ['ArtifactClassType', 'EraType'],
    showsWords: false,
  },
  {
    type: 'GREAT_WORK_ART',
    slot: 'GREAT_WORK_SLOT_ART_ARTIFACT',
    label: 'Painting or sculpture',
    one: 'a painting or sculpture',
    hint: 'A picture you import. It fills an art slot, such as the Museum’s, and shows your picture when opened.',
    carrier: { unit: 'UNIT_ARTIST', words: 'Great Artist' },
    // Its own picture (`assets.image`, PAINTING_SIZE); the one sound every game painting plays.
    audio: 'AS2D_GREAT_ARTIST_ARTWORK',
    reads: [],
    showsWords: true,
  },
];

/** The kinds a new Great Work may be: all four. */
export const OFFERED_GREAT_WORK_KINDS: readonly GreatWorkKind[] = GREAT_WORK_KINDS;

export const PAINTING = 'GREAT_WORK_ART';

/** The kinds whose page shows a picture of their own: all but the artifact, which opens none. */
export const PICTURED_KINDS: readonly string[] = GREAT_WORK_KINDS.filter((k) => k.showsWords).map((k) => k.type);

/** The size a painting is written at: one place for it, with the other pictures' (art/pictures.ts). */
export { paintingSize } from '../art/pictures';

/** Every column only some kinds read. */
export const KIND_ONLY_COLUMNS: readonly string[] = [...new Set(GREAT_WORK_KINDS.flatMap((k) => k.reads))];

/** Whether a Great Person may carry a work of this kind (a writing, a painting or music): never an artifact. */
export function carriedKind(type: unknown): boolean {
  const k = greatWorkKind(type);
  return !!k?.carrier;
}

export { isYes as isOn } from '../yes';

/** A kind by its class. */
export function greatWorkKind(type: unknown): GreatWorkKind | undefined {
  return GREAT_WORK_KINDS.find((k) => k.type === type);
}

export const WRITING = 'GREAT_WORK_LITERATURE';
export const MUSIC = 'GREAT_WORK_MUSIC';
export const ARTIFACT = 'GREAT_WORK_ARTIFACT';

/**
 * The kinds of dig site an artifact is found at (GreatWorkArtifactClasses), in words, with what leaves one on a tile:
 * a ranged attack on a unit (CvUnitCombat.cpp 2310-2330), melee between units (2333-2345), a cleared barbarian camp
 * (CvBarbarians.cpp 55-60), a razed city; and a site with no event of its own, which the game gives a kind at random,
 * ruins and camps twice as often as the rest (CvGame.cpp 11294-11302). ARTIFACT_WRITING is never offered: the game
 * never looks for a work of that kind; written finds are writings "found only by archaeologists" (religions-great-works-routes.md W5).
 */
export const DIG_SITE_KINDS: readonly { type: string; label: string; hint: string }[] = [
  { type: 'ARTIFACT_BATTLE_MELEE', label: 'A battle', hint: 'where two units fought hand to hand' },
  { type: 'ARTIFACT_BATTLE_RANGED', label: 'A battle with ranged attacks', hint: 'where a unit or a city shot at a unit' },
  { type: 'ARTIFACT_BARBARIAN_CAMP', label: 'A barbarian camp', hint: 'where a barbarian camp was cleared, or a site the game invents (as often as ruins)' },
  { type: 'ARTIFACT_ANCIENT_RUIN', label: 'Ancient ruins', hint: 'where someone found an ancient ruin, or a site the game invents (as often as barbarian camps)' },
  { type: 'ARTIFACT_RAZED_CITY', label: 'A razed city', hint: 'where a city was burned down' },
];

/**
 * The eras most games have dig sites of: the Ancient to the Industrial. A tile records a battle, a cleared camp or a
 * razed city only until archaeology is triggered (CvPlot::AddArchaeologicalRecord, CvPlot.cpp 10485 and 10501), which
 * the first team to learn a technology that "reveals dig sites" does (TriggersArchaeologicalSites; the game's is
 * Archaeology, an Industrial one: CvTeam.cpp 5978, CvGame::CheckGenerateArchaeology 783-806, which also runs when a
 * game starts with it, 4885). The sites the game invents then take an era before the highest any player is in
 * (CvGame.cpp 11330-11334). So a later era's sites exist only in a game started in a later era, or when this mod moves
 * "Places the dig sites" to a later technology (religions-great-works-routes.md, "More on religions and Great Works").
 */
export const ARTIFACT_ERAS: readonly { type: string; label: string }[] = ERAS.slice(0, ERAS.findIndex((e) => e.type === 'ERA_INDUSTRIAL') + 1);

/** The eras the game has artifacts of its own for, of every dig-site kind: the Ancient to the Renaissance (GreatWorks rows). */
export const GAME_ARTIFACT_ERAS: readonly string[] = ['ERA_ANCIENT', 'ERA_CLASSICAL', 'ERA_MEDIEVAL', 'ERA_RENAISSANCE'];

/** The words of an artifact with no era: one of the game's general finds, for an era with no artifact of its kind. */
export const NO_ERA_WORDS = 'No era: found for an era with no artifact of its kind (the Industrial and later)';

/** The base yields every Great Work gives (Defines BASE_CULTURE_PER_GREAT_WORK and _TOURISM_), with this mod's global rules applied. */
function greatWorkYields(project: ModProject | undefined): { culture: number; tourism: number; changed: boolean } {
  let culture = 2;
  let tourism = 2;
  let changed = false;
  for (const c of project?.components ?? []) {
    if (!isTweak(c) || c.area !== 'defines') continue;
    const cu = Number(c.columns.BASE_CULTURE_PER_GREAT_WORK);
    const to = Number(c.columns.BASE_TOURISM_PER_GREAT_WORK);
    if (c.columns.BASE_CULTURE_PER_GREAT_WORK !== undefined && Number.isFinite(cu)) [culture, changed] = [cu, true];
    if (c.columns.BASE_TOURISM_PER_GREAT_WORK !== undefined && Number.isFinite(to)) [tourism, changed] = [to, true];
  }
  return { culture, tourism, changed };
}

/** "Like every Great Work, it gives …", with this mod's global rules applied. */
export function greatWorkYieldWords(project: ModProject | undefined): string {
  const y = greatWorkYields(project);
  return `Like every Great Work, it gives ${y.culture} culture and ${y.tourism} tourism in the city that holds it${y.changed ? ' (this mod’s game rules)' : ', by default'}, before policies and themes.`;
}

/** The game's own Great Works by Type, and which are found only by digging. */
const GAME_WORKS = new Map(DB_GREAT_WORKS.map((w) => [w.type, w]));

/** The class of one of the game's works (its kind's words are the class's: Art, Literature, Music, Artifact). */
function gameWorkClass(type: string): string | undefined {
  const w = GAME_WORKS.get(type);
  return w ? `GREAT_WORK_${w.kind.toUpperCase()}` : undefined;
}

/** What a Great Work is as it ends: its class, and whether it is found only by archaeologists (a work of this mod, or the game's). */
interface WorkFacts {
  workClass: string | undefined;
  archaeologyOnly: boolean;
  /** Its name in words. */
  name: string;
  /** This mod's own. */
  own: boolean;
}

/** A Great Work of this mod by its Type. */
function ownGreatWork(project: ModProject | undefined, type: string, prefix: string): ModComponent | undefined {
  return project?.components.find((c) => isNew(c, 'greatWork') && componentTypeName('greatWork', c, prefix) === type);
}


/** What a Great Work is, by its Type: this mod's (its own columns) or the game's. Undefined for one neither has. */
export function greatWorkFacts(project: ModProject | undefined, type: string, prefix: string): WorkFacts | undefined {
  // One of the game's (a work of this mod never shares a game work's name: validation refuses it), read without a
  // look through the project: a change to the Great Writer checks each of its 70 kept names.
  const game = GAME_WORKS.get(type);
  if (game) return { workClass: gameWorkClass(type), archaeologyOnly: game.archaeologyOnly, name: game.label, own: false };
  const own = ownGreatWork(project, type, prefix);
  if (own) {
    const cls = own.columns.GreatWorkClassType;
    return { workClass: typeof cls === 'string' && cls ? cls : undefined, archaeologyOnly: isYes(own.columns.ArchaeologyOnly), name: own.name.trim() || 'Unnamed', own: true };
  }
  return undefined;
}

/**
 * The Culture Overview (its "Your Great Works" tab, where a player moves works between buildings by hand) draws a fixed
 * number of slot pictures for nine of the game's buildings: by class, the building a civilization has of it (its own
 * unique one included), and the Royal Library by its Type (CultureOverview.lua 565-641; CultureOverview.xml). It fills
 * one per slot (894, 943): a building of these with more slots than pictures stops the tab with an error for every
 * city. World wonders with slots, the Hermitage and Oxford University are listed apart, as many as they have
 * (642-656); any other building with slots is not listed there at all.
 */
export const OVERVIEW_SLOTS_BY_CLASS: Readonly<Record<string, number>> = {
  BUILDINGCLASS_AMPHITHEATER: 1,
  BUILDINGCLASS_OPERA_HOUSE: 1,
  BUILDINGCLASS_MUSEUM: 2,
  BUILDINGCLASS_BROADCAST_TOWER: 1,
  BUILDINGCLASS_CATHEDRAL: 1,
  BUILDINGCLASS_PALACE: 1,
  BUILDINGCLASS_NATIONAL_EPIC: 1,
  BUILDINGCLASS_HEROIC_EPIC: 1,
};
export const OVERVIEW_SLOTS_BY_TYPE: Readonly<Record<string, number>> = { BUILDING_ROYAL_LIBRARY: 1 };
/** Listed apart, with every slot, besides the world wonders. */
export const OVERVIEW_LISTED_TYPES: readonly string[] = ['BUILDING_HERMITAGE', 'BUILDING_OXFORD_UNIVERSITY'];
