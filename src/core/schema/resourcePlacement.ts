/**
 * Where the game places resources and ancient ruins at random, in words (docs/reference/game-code/resource-placement.md).
 *
 * - The random map scripts (every map type of the game) place resources through AssignStartingPlots.lua, which names
 *   each of the game's own (519-597): never a resource a mod adds, and never by a resource's placement settings.
 * - A ready-made map (.Civ5Map) whose random-resources flag is set (FLAG_RANDOM_RECOURCES, CvWorldBuilderMap.h 720) has
 *   its resources placed at the game's start by World Builder's random placement: CvGame::InitMap (CvGame.cpp 428-458)
 *   runs CvWorldBuilderMapLoader::AddRandomItems (CvWorldBuilderMapLoader.cpp 2107-2153), which calls
 *   AddResourcesForWorldBuilderMap (WorldBuilderRandomItems.lua 256-280). That walks every resource, a mod's too, and
 *   places it by its settings through CvPlot::canHaveResource (CvPlot.cpp 1848-1945). The shipped maps with the flag
 *   (read from each file's header) are below; the Scramble for Africa scenario calls the same function
 *   (PostProcessAfrica.lua 893).
 */

/** The shipped ready-made maps whose resources are placed at random, as the game's map list names them. */
const RANDOM_RESOURCE_MAPS = [
  'Earth (every size)',
  'Americas',
  'Asia',
  'Mediterranean',
  'Mesopotamia',
  'and from the map packs Bering Strait, British Isles, Caribbean, Eastern United States and Japanese Mainland',
] as const;

/** The ready-made maps with random resources, in one phrase. */
export const RANDOM_RESOURCE_MAPS_WORDS = `the ready-made maps that place resources at random (${RANDOM_RESOURCE_MAPS.slice(0, -1).join(', ')}, ${RANDOM_RESOURCE_MAPS.at(-1)})`;

/**
 * The shipped ready-made maps that place ancient ruins at random when a game starts on them: with
 * FLAG_RANDOM_GOODIES (0x04), or FLAG_OLD_GOODIE_RULES (0x08) when the map is played as a map rather than a scenario
 * (CvWorldBuilderMapLoader.cpp 2121-2133, CvWorldBuilderMap.h 720-722). AddRandomItems then runs AddGoodies, which
 * WorldBuilderRandomItems.lua takes from MapGenerator.lua (include at 10; AddGoodies 671-705): the same rules as the random
 * map scripts. Read from each file's header: Earth_Duel (0x1b), the map pack's Random_Earth maps (0x19), the
 * first map pack's five maps (0x6); scenarios: South Pacific (0x4), Wonders of the Ancient World (0x6).
 */
const RANDOM_RUIN_MAPS = ['Earth (Duel size)', 'the Random Earth maps of the second map pack', 'and from the first map pack Bering Strait, British Isles, Caribbean, Eastern United States and Japanese Mainland'] as const;

/** The ready-made maps with random ruins, in one phrase. */
export const RANDOM_RUIN_MAPS_WORDS = `the ready-made maps that place ruins at random (${RANDOM_RUIN_MAPS.slice(0, -1).join(', ')}, ${RANDOM_RUIN_MAPS.at(-1)})`;

/** The words of the setting that puts a new resource on every map (core/resourceScatter.ts). */
export const SCATTER_LABEL = 'Scatter it over the map';

/** Where the game itself places resources at random. */
const BY_THE_GAME = `on ${RANDOM_RESOURCE_MAPS_WORDS}, in World Builder and in the Scramble for Africa scenario`;

/**
 * Who reads a placement box CvPlot::canHaveResource asks about (terrains, features, hills, rivers, latitude, area size),
 * which 5CAM's scatter script asks too. Said in full once, on the terrains, the first of them; the others end short.
 */
export const PLACEMENT_READ_BY = `Resources are placed at random by “${SCATTER_LABEL}” on a new resource, ${BY_THE_GAME}. The random map scripts skip the other settings on placement too.`;
export const PLACEMENT_SHORT = 'Used only where resources are placed at random.';

/** Who reads the boxes about how many are placed and how they spread: the game's own random placement alone. Said on their group. */
export const RANDOM_PLACEMENT_ONLY = `Read only where the game itself places resources at random: ${BY_THE_GAME}. The random map scripts and “${SCATTER_LABEL}” never read these.`;
