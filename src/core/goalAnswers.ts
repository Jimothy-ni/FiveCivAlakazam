/**
 * Goals people bring to a mod that 5CAM or the game cannot do, or that are met somewhere the search would not show: what
 * is true, in plain words, and the closest thing there is. "Add to your mod" says it above its results. The reasons come
 * from the game-code research (docs/reference/game-code/) or from what 5CAM writes; the note beside each says which.
 */
import type { NewKind, TweakTarget } from './types';

/** What the button of an answer opens. */
export type AnswerOpens =
  | { create: NewKind | 'building.wonder' }
  | { change: TweakTarget }
  | { media: 'map' | 'model' | 'scene' }
  | { item: [TweakTarget, string] }
  | { rule: string }
  | { page: 'properties' | 'page:rules' | 'page:media' | 'page:add:change' };

export interface GoalAnswer {
  id: string;
  /**
   * What the goal is asked by: each phrase answers a search that holds all its words, in any order. `a|b` is either
   * word, `a_b` the two side by side, and `+new` a word for one more of a thing (new, own, another; or "add a …" when
   * that is all the search says, as "add a yield to a farm" asks for something else).
   */
  asked: string[];
  says: string;
  /** The closest thing 5CAM can do: a button. */
  closest?: { words: string; opens: AnswerOpens };
}

const NEW_WORDS = ['new', 'custom', 'own', 'another', 'additional'];
const MAKE_WORDS = ['add', 'create', 'make', 'extra'];
const SMALL_WORDS = ['a', 'an', 'the', 'my', 'of', 'to', 'in', 'some'];

const LAND = 'snow|tundra|desert|grassland|grass|plains|terrain|land|hill';
const BRANCH = 'branch|tradition|liberty|honor|honour|piety|patronage|aesthetics|commerce|exploration|rationalism';

export const GOAL_ANSWERS: readonly GoalAnswer[] = [
  // ─── After the mod is made ───
  // Export writes a folder and, by choice, a .zip (exportProfiles.ts); nothing uploads.
  { id: 'share', asked: ['steam', 'workshop', 'publish', 'share', 'upload', 'release', 'distribute', 'send friend', 'zip'],
    says: '5CAM makes the mod but does not upload it. Choose “Zip to share” under Export options, export, and send the .zip in your project’s build folder, or the folder you chose for it. They unpack it into their own Civilization V MODS folder. For the Steam Workshop, unpack it and upload the folder in it with the game’s own modding tools.',
    closest: { words: 'Write the mod’s summary and description', opens: { page: 'properties' } } },
  // Each item's "Other languages" fold (editorLayout.ts TRANSLATIONS_SLOT). 5CAM holds what is typed and translates nothing.
  { id: 'languages', asked: ['translation', 'translate', 'translated', 'language', 'localisation', 'localization', 'localise', 'localize'],
    says: 'Each part of your mod can carry its words in the game’s other languages. Open a part and look for “Other languages”, on the tab that holds its words. You write the translations: 5CAM does not translate for you.' },
  // Sidebar.tsx exportButtonLabel and exportNote.
  { id: 'play', asked: ['play mod', 'test mod', 'try mod', 'install', 'export'],
    says: 'Press “Export to Civilization V” in the side list. It writes the mod into the game’s MODS folder. Then start the game, open its Mods screen, tick your mod and choose Next: that turns it on. Set up your game from the screen that follows.' },
  // Mod properties, "Game modes it supports"; script effects are single player only (ruleWords.ts).
  { id: 'multiplayer', asked: ['multiplayer', 'online', 'hotseat', 'hot-seat', 'hot seat', 'play friend', 'coop', 'co-op'],
    says: 'Which kinds of game the mod is for is set in Mod properties, under “Game modes it supports”. A mod with an effect that runs as a script is marked for single player only: nobody has tried one in hot seat, and in multiplayer the players’ games could drift apart.',
    closest: { words: 'Open Mod properties', opens: { page: 'properties' } } },
  // Welcome.tsx "Look inside a mod you downloaded" only reads; Mod properties, "If this mod needs another mod".
  { id: 'edit-mod', asked: ['edit mod', 'import mod', 'open mod', 'combine mod', 'merge mod', 'modpack', 'mod pack', 'change mod', 'someone mod'],
    says: '5CAM cannot open a finished mod to edit it. It can show what is in one (“Look inside a mod you downloaded”, on the start screen), and your mod can need another mod or load after it, under “If this mod needs another mod” in Mod properties.',
    closest: { words: 'Open Mod properties', opens: { page: 'properties' } } },
  { id: 'other-games', asked: ['civ 6', 'civ vi', 'civ6', 'civilization 6', 'civilization vi', 'civ 7', 'civ7', 'civilization 7', 'civ 4', 'civ iv', 'civ4', 'beyond earth'],
    says: '5CAM makes mods for Civilization V with Brave New World only.' },

  // ─── What the app does not write ───
  { id: 'code', asked: ['dll', 'c++', 'lua', 'sql', 'xml', 'code', 'coding', 'programming', 'script'],
    says: '5CAM writes the mod’s files for you and takes no code of your own, except a map script. Many numbers behind the game are open to change as game rules, and a civilization’s unique ability has ready-made “Effects during play”.',
    closest: { words: 'Look through the game rules', opens: { page: 'page:rules' } } },
  { id: 'interface', asked: ['interface', 'ui', 'hud', '+new screen', '+new window', '+new button', '+new menu', 'main menu', 'popup', 'tooltip mod'],
    says: '5CAM makes no screens, windows or buttons of its own. It can add pages to the game’s Civilopedia and change the words and pictures of what the game’s screens already show.',
    closest: { words: 'Create a Civilopedia page', opens: { create: 'concept' } } },
  // Maps and media, "Map or map script" (packFiles.ts).
  { id: 'scenario', asked: ['scenario', 'campaign mode', '+new campaign', 'storyline', 'story mode', 'mission mode'],
    says: '5CAM does not make a scenario with events and goals told step by step. It can add a map you made in the game’s World Builder, for players to start a game on.',
    closest: { words: 'Add a map', opens: { media: 'map' } } },
  // CvMinorCivAI.h 49-72: the kinds of quest are fixed in the code; no table holds quests or events.
  { id: 'events', asked: ['random event', '+new event', 'event system', 'story event', '+new quest'],
    says: '5CAM cannot add events or quests that pop up during a game. The closest: a prize found in ancient ruins, or a proposal for the World Congress.',
    closest: { words: 'Create an ancient ruin reward', opens: { create: 'goodyHut' } } },
  // Mapscripts and worlds: a map file or script is a file of the maker's.
  { id: 'map', asked: ['+new map', 'map script', 'map editor', 'worldbuilder', 'draw map', 'earth map'],
    says: '5CAM does not draw maps. Make one in the game’s World Builder, or use a map script, and add the file here.',
    closest: { words: 'Add a map', opens: { media: 'map' } } },

  // ─── Looks ───
  { id: 'leader-animation', asked: ['leader animation', 'leader animated', 'animate leader', 'leaderhead', 'leader head', 'leader 3d', 'leader scene', 'leader video'],
    says: '5CAM does not make animations. A new civilization’s leader can have a still picture for diplomacy, use a game leader’s scene, or use an animated scene you made with other tools.',
    closest: { words: 'Add an animated leader you have', opens: { media: 'scene' } } },
  { id: 'model', asked: ['reskin', 'skin unit', '+new skin', '+new model', 'texture', 'blender', '+new animation', 'unit animation', '+new 3d'],
    says: '5CAM does not make 3D models or animations. A unit or building can look like any of the game’s, or use a model you made with other tools.',
    closest: { words: 'Add a 3D model you have', opens: { media: 'model' } } },
  // LoadScreen.lua shows Civilizations.DawnOfManImage (art/pictures.ts).
  { id: 'loading', asked: ['loading screen', 'load screen', 'loading picture'],
    says: 'The picture and speech of the loading screen belong to the civilization being played: its Dawn of Man picture and words.',
    closest: { words: 'Create a civilization', opens: { create: 'civilization' } } },
  { id: 'video', asked: ['video', 'movie', 'cutscene', 'cinematic', 'cut scene', 'film'],
    says: '5CAM does not add films. A new civilization’s loading screen can have a picture, a speech and a recording that reads it out.',
    closest: { words: 'Create a civilization', opens: { create: 'civilization' } } },

  // ─── New kinds of things the game or the app has no place for ───
  // terrain-and-specialists.md: a new row needs art of its own, and the map scripts place each feature with steps of their own.
  { id: 'new-natural-wonder', asked: ['+new natural wonder'],
    says: '5CAM cannot add a natural wonder: it needs 3D art of its own, which 5CAM does not make. The closest: give one of the game’s a new name, text and yields.',
    closest: { words: 'Change a natural wonder', opens: { change: 'feature' } } },
  { id: 'new-terrain', asked: ['+new terrain', '+new biome', '+new feature', '+new land cover', '+new forest'],
    says: '5CAM cannot add a terrain or a kind of land cover: a new one needs 3D art of its own, and the game’s map scripts would never place it. It can change what the game’s own terrains give, or add an improvement or resource for them.',
    closest: { words: 'Change a game terrain', opens: { change: 'terrain' } } },
  // CvGameCoreEnums.h 13-22: the six yields are a fixed list (NUM_YIELD_TYPES), and every store of yields is that long.
  { id: 'new-yield', asked: ['+new yield', '+new currency', 'seventh yield'],
    says: 'A mod cannot add a yield: the game counts exactly six (food, production, gold, science, culture and faith). The closest is a resource of your own, which civilizations collect, spend and trade.',
    closest: { words: 'Create a resource', opens: { create: 'resource' } } },
  // policy-branches.md Part 2: the policy screen has a fixed place for each branch.
  { id: 'new-branch', asked: ['+new branch', '+new ideology', '+new policy tree', '+new policy branch'],
    says: '5CAM cannot add a policy branch or an ideology: the game’s policy screen has a fixed place for each of its own, so players could never open a new one. New policies can go into the game’s branches.',
    closest: { words: 'Create a social policy', opens: { create: 'policy' } } },
  // religions-great-works-routes.md Part 8.
  { id: 'new-route', asked: ['+new road', '+new railroad', '+new railway'],
    says: '5CAM cannot add a road: the game draws only its road and railroad. Both can be changed.',
    closest: { words: 'Change the road or railroad', opens: { change: 'route' } } },
  { id: 'new-specialist', asked: ['+new specialist', '+new great person', '+new great people'],
    says: '5CAM does not add a kind of specialist, or a kind of Great Person that cities bring forth. A unit can be based on a Great Person, and the game’s specialists can be changed.',
    closest: { words: 'Change a specialist', opens: { change: 'specialist' } } },
  // tweaks.ts, the leader column's reason: a civilization has one leader.
  { id: 'new-leader', asked: ['+new leader', 'second_leader', 'two_leader'],
    says: 'A new leader comes with a new civilization: create one and name its leader. 5CAM does not give a game civilization a second leader; it can rename and change the one it has.',
    closest: { words: 'Create a civilization', opens: { create: 'civilization' } } },
  // The code tests victory plans, city roles and moves by name (tweaks.ts, the notes of those areas).
  { id: 'smarter-ai', asked: ['smarter ai', 'better ai', 'improve ai', 'smart ai', 'ai cheat', 'fix ai', 'ai behaviour', 'ai behavior', 'smarter computer', 'better computer'],
    says: 'How computer players think is fixed in the game’s code. A mod can change what they favour, each leader’s personality, and the bonuses a difficulty level gives them.',
    closest: { words: 'Create a leaning for computer players', opens: { create: 'aiLeaning' } } },
  // Systems of other games: no table or screen of Civilization V holds them.
  { id: 'new-system', asked: ['district', 'governor', 'corporation', 'vassal', 'colony', 'climate', 'weather', 'season', 'disaster', 'disease', 'plague', 'slavery', 'loyalty', 'day night', 'terraform', 'magic', 'spell', '+new system', '+new mechanic', 'game mechanic'],
    says: '5CAM cannot add a system the game does not have, such as districts, vassals, disasters or magic: that takes code of its own. Buildings, policies, beliefs and promotions can stand for one and give its bonuses.',
    closest: { words: 'Create a building', opens: { create: 'building' } } },
  { id: 'achievement', asked: ['achievement', 'trophy'],
    says: '5CAM cannot add Steam achievements. The closest inside a game: victory points for reaching a goal.',
    closest: { words: 'Create a victory points award', opens: { create: 'victoryAward' } } },
  // The app only changes or adds rows (removing a game row breaks what names it).
  { id: 'remove-item', asked: ['remove_unit', 'delete_unit', 'disable_unit', 'remove_building', 'delete_building', 'disable_building', 'remove_wonder', 'disable_wonder', 'remove_civ', 'delete_civ', 'disable_civ', 'remove_civilization', 'remove_technology', 'remove_tech', 'remove_resource', 'remove_policy', 'remove_religion', 'ban_unit', 'ban_civ', 'ban_wonder'],
    // CvPlayer::canTrain and canConstruct refuse a cost of -1; Civilizations.Playable and AIPlayable (tweaks.ts `playable`).
    says: '5CAM never deletes the game’s own items, since other parts of the game name them, but it can keep some out of play. A unit or building whose production cost is -1 cannot be built, and a civilization can be left out of every game.',
    closest: { words: 'Change a game item', opens: { page: 'page:add:change' } } },
  // CvDLLUtilDefines.h 22-26: 22 civilizations, 63 players in all; Worlds.DefaultPlayers (fixedLists.ts).
  { id: 'more-players', asked: ['more_player', 'more_civ', 'more_civilization', 'more_city_state', 'max_player', 'maximum_player', 'max_civ', '22_civ', '43_civ', 'bigger map', 'larger map', 'huge map', 'giant map', '+new map size'],
    says: 'A game holds at most 22 civilizations and 41 city-states, a limit fixed in its code. A map size can start with more of them, and can be made wider and taller for the map types that use its size.',
    closest: { words: 'Change a map size', opens: { change: 'worldSize' } } },
  { id: 'cheat', asked: ['cheat', 'trainer', 'god mode', 'console', 'debug menu'],
    says: '5CAM makes no cheat menu. An easier game can be a difficulty level of your own, with the bonuses you want.',
    closest: { words: 'Create a difficulty level', opens: { create: 'handicap' } } },

  // ─── What a search by its words would miss ───
  { id: 'made-up-unit', asked: ['hero', 'zombie', 'dragon', 'monster', 'pirate', 'fantasy unit'],
    says: 'Make it as a unit: give it a name, its strength and promotions, and choose which of the game’s units it looks like.',
    closest: { words: 'Create a unit', opens: { create: 'unit' } } },
  // CvPlot.cpp 740: PLOT_UNIT_LIMIT is what the code compares friendly units of one kind with.
  { id: 'stacking', asked: ['one unit per tile', '1 unit per tile', '1upt', 'stack', 'stacking', 'stacked'],
    says: 'How many of a player’s units may share a tile is a game rule: “Unit limit on a tile”.',
    closest: { words: 'Open this rule', opens: { rule: 'PLOT_UNIT_LIMIT' } } },
  { id: 'upgrades', asked: ['upgrade path', 'upgrade line', 'obsolete'],
    says: 'What a unit upgrades to, and the technology it goes out of date with, are set on the unit. A building can go out of date too.',
    closest: { words: 'Change a game unit', opens: { change: 'unit' } } },
  { id: 'start-place', asked: ['start location', 'starting location', 'start position', 'starting place', 'start place', 'spawn'],
    says: 'A civilization can ask to start by the sea, by a river, or on or away from some land. On a new civilization this is the “Starting place” tab.',
    closest: { words: 'Create a civilization', opens: { create: 'civilization' } } },
  { id: 'saved-games', asked: ['saved game', 'save game', 'savegame'],
    says: 'Whether a game saved with your mod needs it to load is set in Mod properties, under “Saved games”.',
    closest: { words: 'Open Mod properties', opens: { page: 'properties' } } },

  // CvPlayer.cpp 581, 6737: the limit on Workers starts at -1, none. Policy_FreeUnitClasses and Building_FreeUnits give units.
  { id: 'more-workers', asked: ['more_worker', 'extra_worker', 'free_worker', 'worker limit', 'limit worker', 'additional_worker'],
    says: 'The game sets no limit on Workers: a player trains as many as they like. To give some away, make a policy or a building that gives free units.',
    closest: { words: 'Create a social policy', opens: { create: 'policy' } } },
  // No code names Policies.UnitSightRangeChange; Policy_FreePromotions with UnitPromotions.VisibilityChange works.
  { id: 'more-sight', asked: ['unit sight', 'bigger sight', 'more sight', 'extra sight', 'see further', 'see farther', 'vision', 'view range'],
    says: 'How far a unit sees comes from the unit itself and its promotions. For every unit of a player, make a promotion that adds sight, then give it with a policy: “Promotion your units get”.',
    closest: { words: 'Create a promotion', opens: { create: 'promotion' } } },
  // CvTechClasses.cpp 90-91: a technology's trading price is stored and never used.
  { id: 'trade-technologies', asked: ['trade technology', 'trade tech', 'tech trading', 'technology trading', 'sell technology'],
    says: 'Brave New World has no trading of technologies. Players can sign research agreements, and a building or policy can make those pay more.',
    closest: { words: 'Create a building', opens: { create: 'building' } } },

  // ─── City-states (city-states.md) ───
  { id: 'city-state-kind', asked: ['+new kind city state', '+new type city state', 'city state trait'],
    says: 'The five kinds of city-state are fixed in the game’s code, which gives each its bonuses, so a mod cannot add a sixth. A new city-state is one of the five.',
    closest: { words: 'Create a city-state', opens: { create: 'cityState' } } },
  { id: 'city-state-personality', asked: ['city state personality', 'city state always', 'city state friendly|hostile|irrational|neutral'],
    says: 'The game picks each city-state’s personality at random as a game starts, and no setting decides it. How each personality behaves is in the game rules.',
    closest: { words: 'Look through the game rules', opens: { page: 'page:rules' } } },
  { id: 'city-state-gift', asked: ['city state unique unit', 'city state luxury', 'city state gift unit'],
    says: 'The game picks a city-state’s unique unit or special luxury at random each game, and no setting ties one to a city-state. You choose its kind, name, colours and city look.',
    closest: { words: 'Create a city-state', opens: { create: 'cityState' } } },

  // ─── What the game never does, whatever its tables say ───
  // terrain-and-specialists.md: CvPlot::isFreshWater reads rivers, lakes and features, never the terrain.
  { id: 'terrain-fresh-water', asked: [`${LAND} fresh`, `${LAND} freshwater`],
    says: 'The game finds fresh water only from rivers, lakes and land cover such as an oasis, never from the terrain. The closest: make a kind of land cover give fresh water.',
    closest: { words: 'Change a kind of land cover', opens: { change: 'feature' } } },
  { id: 'percent-faith', asked: ['faith percent', 'faith %', 'percentage faith', 'faith modifier', 'faith multiplier'],
    says: 'The game has no percent bonus for faith in every city. A set amount works: a building that gives faith, free in every city.',
    closest: { words: 'Create a building', opens: { create: 'building' } } },
  // CvPlot.cpp 1984 (canHaveImprovement); 7108-7126, Improvement_AdjacentMountainYieldChanges.
  { id: 'improve-mountain', asked: ['improvement mountain', 'improvement ice', 'build mountain', 'farm mountain', 'mine mountain', 'worker mountain'],
    says: 'The game never lets an improvement be built on a mountain. An improvement beside mountains can gain from them instead.',
    closest: { words: 'Create an improvement', opens: { create: 'improvement' } } },
  { id: 'city-on-mountain', asked: ['found|settle mountain|ocean|sea|water|ice', 'city_on_mountain|ocean|sea|water|ice'],
    says: 'The game never lets a city be founded on a mountain, on water or on ice. Which other land allows a city is set on each terrain.',
    closest: { words: 'Change a game terrain', opens: { change: 'terrain' } } },
  // projects.md: a finished project is only counted.
  { id: 'project-reward', asked: ['project gives|happiness|yield', 'project free building', 'unique project'],
    says: 'A finished project gives nothing by itself and belongs to no one civilization: it matters through what needs it. For something built once that gives yields or happiness, make a world wonder.',
    closest: { words: 'Create a world wonder', opens: { create: 'building.wonder' } } },
  { id: 'buy-project', asked: ['buy project', 'purchase project', 'hurry project', 'rush project'],
    says: 'A project cannot be bought with gold unless your mod allows it: set the game rule “Projects cannot be bought (1: cannot)” to 0. A Great Engineer can never hurry one. You can also make a project cheaper to produce.',
    closest: { words: 'Open this rule', opens: { rule: 'PROJECT_PURCHASING_DISABLED' } } },
  // policy-branches.md Part 1.
  { id: 'ideology-era', asked: ['ideology|ideologies era|eras|earlier|sooner|renaissance|medieval|industrial|classical|ancient'],
    says: 'When ideologies open is fixed in the game’s code: from the Modern era, or once a player has enough Factories. How many Factories it takes can be changed: “Buildings that bring the ideology choice”, on the Factory.',
    closest: { words: 'Change the game’s Factory', opens: { item: ['building', 'BUILDING_FACTORY'] } } },
  { id: 'ai-branch', asked: [`ai|computer never|stop|avoid|forbid ${BRANCH}`],
    says: 'No setting forbids a policy branch to computer players. A leader’s personality changes which policies it wants most.',
    closest: { words: 'Change a game leader', opens: { change: 'leader' } } },
];

const wordsOf = (text: string): string[] =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/city-state/g, 'city state').split(/[^a-z0-9+%|_]+/).filter((w) => w && !SMALL_WORDS.includes(w));
/** The same word, one or many of it. */
const same = (a: string, b: string) => a === b || a === `${b}s` || b === `${a}s` || a === `${b}es` || (b.endsWith('y') && a === `${b.slice(0, -1)}ies`);

const ASKED = GOAL_ANSWERS.map((answer) => ({ answer, phrases: answer.asked.map(wordsOf) }));

/**
 * The answers to a search, most exactly asked first. A search still being typed is answered when it
 * is one word lacking three letters or fewer ("publi").
 */
export function goalAnswers(query: string): GoalAnswer[] {
  const words = wordsOf(query);
  if (words.length === 0) return [];
  const at = (want: string, i: number): boolean => i < words.length && want.split('|').some((x) => same(words[i]!, x));
  const has = (want: string, phrase: string[]): boolean => {
    if (want === '+new') return words.some((w) => NEW_WORDS.includes(w)) || (MAKE_WORDS.includes(words[0]!) && words.length === phrase.length);
    const side = want.split('_');
    return words.some((_, i) => side.every((x, k) => at(x, i + k)));
  };
  const typing = words.length === 1 && words[0]!.length >= 5 ? words[0]! : undefined;
  return ASKED
    .map(({ answer, phrases }) => ({
      answer,
      // The longest phrase the search holds.
      held: Math.max(0, ...phrases.map((p) => (p.every((w) => has(w, p)) || (typing !== undefined && p.length === 1 && p[0]!.startsWith(typing) && p[0]!.length - typing.length <= 3) ? p.join('_').split('_').length : 0))),
    }))
    .filter((x) => x.held > 0)
    .sort((a, b) => b.held - a.held)
    .slice(0, 2)
    .map((x) => x.answer);
}
