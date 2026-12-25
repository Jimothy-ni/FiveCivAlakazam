/**
 * The words of the columns of tables only a change to the game's own edits
 * (terrains, features, build actions, specialists, a game civilization's
 * colours): the one source of their label, hint, limits and scale, as TABLE_FIELDS is for the tables a new item has. Where each box sits
 * (its group, tab and fold) is the change area's (tweakExtraGroups and the
 * stat boxes, src/core/schema/tweaks.ts); a column it places with no words
 * here fails at load.
 *
 * Behaviour stated here is read from the game's code (docs/reference/game-code/
 * ability-and-improvement-lists.md and terrain-and-specialists.md); the values its hints cite are in the
 * CITED array of ../childTables/tweaks.ts (those of the words spread in from
 * ./fixedLists.ts and ./keyWords.ts are in those files' own).
 */

import type { ColumnWordSpecs } from './types';
import { n, f, pick } from './build';
import { GIVEN_PROMOTIONS, TECHS } from './choices';
import { MUSIC_CHOICES } from '../gameSounds2d';
import { FIXED_LIST_WORDS } from './fixedLists';
import { CURSORS } from '../uiActions';
import { keyColumnWords, orderPriorityWords } from './keyWords';
import { WORDS } from '../../vocabulary';
import { NO_ADVANCED_START } from '../gameLimits';
import { ECONOMIC_CHANGE_ONLY } from './aiStrategies';
import {
  KIND_BACKGROUND_PICTURES,
  KIND_ICON_PICTURES,
  KIND_TITLE_PICTURES,
  SLOT_EMPTY_PICTURES,
  SLOT_FILLED_PICTURES,
  STATUS_BAR_PICTURES,
  STATUS_ICON_PICTURES,
  STATUS_MARKERS,
} from '../leftOutTables';

/**
 * The words of a screen control's keys and button (docs/reference/game-code/encyclopedia-and-screens.md
 * Part 5; the keys' words are every key table's, ./keyWords.ts): the game finds an action by the key pressed, the held
 * keys and, of those that can be done, the highest priority, then the higher place among the buttons (CvGame.cpp
 * 10084-10118); the unit panel orders its buttons by their place and draws those shown (UnitPanel.lua 275).
 */
function actionWords(button: boolean, extra: { numbers?: ColumnWordSpecs['numbers']; flags?: ColumnWordSpecs['flags']; texts?: ColumnWordSpecs['texts'] } = {}): ColumnWordSpecs {
  const keys = keyColumnWords();
  return {
    numbers: [...keys.numbers, ...(button ? [orderPriorityWords(true)] : []), ...(extra.numbers ?? [])],
    flags: [...keys.flags, ...(button ? [f('Visible', 'Shown as a button', 'No: it works by its key only, with no button in the unit panel.')] : []), ...(extra.flags ?? [])],
    texts: [...keys.texts, ...(extra.texts ?? [])],
  };
}

const BUILD_KEY_WORDS = keyColumnWords();

export const CHANGE_ONLY_WORDS: Readonly<Record<string, ColumnWordSpecs>> = {
  // A game economic strategy's timing and who runs it, which a leaning of this mod's own does not
  // offer (5CAM writes them for it: tableFields/aiStrategies.ts).
  AIEconomicStrategies: ECONOMIC_CHANGE_ONLY,
  // The screen controls a change gives new keys and buttons (encyclopedia-and-screens.md Part 5).
  Commands: actionWords(true, {
    flags: [
      f('ConfirmCommand', 'Asks before doing it', /* CvGame.cpp 3119 */ 'Yes: the game asks the player to confirm first, as it does for deleting a unit.'),
      f('All', 'With Alt, for every unit of its kind', /* CvDllNetMessageHandler.cpp 246 */ 'Yes: Alt and a click on its button do it for every unit of the same kind.\nCancel works this way. With its key it works only if the key itself is set to need Alt.'),
    ],
  }),
  InterfaceModes: actionWords(true, {
    texts: [{ column: 'CursorType', label: 'Mouse pointer while choosing', hint: 'The pointer shown while the player chooses a tile for the order. The attack order shows the bombing pointer.', choices: { options: [...CURSORS] }, requiredWhy: 'the game changes the pointer to it as the order is chosen' }],
  }),
  Controls: actionWords(false),
  // The unit panel's action and automation buttons, with the same keys and button words
  // (an action's sound too; CvUnitMission.cpp 236).
  Missions: actionWords(true, { flags: [f('Sound', 'Plays the unit’s sound when chosen', 'Whether the unit makes its action sound when you choose it. Fortify: Yes.')] }),
  // Whether the game asks first (CvInfos.cpp 1157-1163; CvGame.cpp 3119-3123; ConfirmCommandPopup.lua).
  Automates: actionWords(true, {
    flags: [f('ConfirmCommand', 'Asks before starting', 'Yes: the game asks “Are you sure?” before the unit starts it, as for deleting a unit. None of the game’s asks.')],
  }),
  // The row a rule the game sets after loading points at (its choices: the rule's table, by the
  // box hook postDefine.key).
  PostDefines: {
    texts: [
      {
        column: 'Key',
        label: 'Points at',
        hint: 'What the game uses for this rule: one of its own, or one this mod adds.\nYou choose among the things of the one kind the rule names. The game reads it once every mod has loaded. If another mod loaded after this one points the same rule elsewhere, its choice wins.',
      },
    ],
  },
  // docs/reference/game-code/terrain-and-specialists.md T1-T7.
  Terrains: {
    numbers: [
      n('Movement', 'Moves to enter', 'Moves to enter a tile of it with no forest or other feature; a feature uses its own. Every land in the game: 1.', 0),
      n('Defense', 'Defence for a unit standing on it (%)', 'Only on flat tiles with no feature: a hill gives 25 instead, and a feature its own. Every land in the game has 0.'),
      {
        ...n('BuildModifier', 'Slower building on it (%)', 'Every build on it takes this much longer: 50 is half as long again, -50 half the time. Every land in the game has 0.', -99),
        limitWhy: 'at -100 or below every build on it takes no time at all, which the game was not made for',
      },
      n(
        'InfluenceCost',
        'Border growth cost',
        'Higher: borders take it later, and it costs more gold. Grassland 1, desert 2, ocean 3.\nEach tile counts at least 1 and at most 3 with all its costs added. Plains 1, tundra and snow 2.'
      ),
      n('SeeFrom', 'Sight height from it', 'How high a unit on it sees from, before hills (+1), mountains (+2) and water (+1). Land 1, sea 0: both end at 1.'),
      n(
        'SeeThrough',
        'Sight height through it',
        'Higher blocks sight and ranged attacks behind it. Land 1, sea 0.\nThat is before hills (+1), mountains (+2), water (+1) and features. Raising it on common land blocks sight everywhere.'
      ),
    ],
    flags: [
      f('Impassable', 'Units cannot enter it', 'Yes: such a tile also gives no yields, and no city can be founded on it.\nOnly on tiles with no feature: a feature decides instead. No land or sea in the game has it; ice and natural wonders block the way as features.'),
      f('Found', 'A city can be founded on it', 'Grassland, plains, desert, tundra and snow allow it. The sea never does.'),
      f('FoundCoast', 'A city can be founded on it by the coast', 'Allows a city on a tile of it next to the sea, even without the box above.'),
      f('FoundFreshWater', 'A city can be founded on it by fresh water', 'Allows a city on a tile of it next to a river, lake or oasis, even without the boxes above.'),
    ],
  },
  // terrain-and-specialists.md F3-F19.
  Features: {
    numbers: [
      n('Movement', 'Moves to enter', 'Used instead of the land’s own moves; a hill still adds 1. The Forest has 2.\nCrossing a river still takes all of a unit’s moves.', 0),
      n(
        'Defense',
        'Defence bonus for a unit standing on it (%)',
        'Used instead of the land’s, and not on a hill (a forest on a hill gives the hill’s 25, not 50).\nA negative number hurts every unit on it. For example, the Forest gives 25, the Marsh -15.'
      ),
      n(
        'InBorderHappiness',
        'Happiness for each tile of it you own',
        'For every tile of it inside your borders. Only above 0 counts. Fountain of Youth: 10.\nOn a common feature such as the Forest, that is every forest tile. It cannot cause unhappiness.'
      ),
      n('SeeThrough', 'Blocks sight', 'Added to how much it blocks sight and ranged attacks. Forest and jungle 1, as a hill; most natural wonders 2.'),
      n(
        'InfluenceCost',
        'Border growth cost',
        'Higher: borders take the tile later, and it costs more gold. Forest 1, oasis -1.\nIt is added to the land’s, and each tile counts 1 to 3 in all. Not read on a mountain, as Mt. Fuji and most natural wonders are; the game takes natural wonders early by a rule of its own.'
      ),
      n('TurnDamage', 'Damage each turn', 'Damage to a unit that ends its turn on it; it can kill. Computer players do not avoid it. None in the game has any.', 0),
      n(
        'FirstFinderGold',
        'Gold for finding it first',
        'Only for a natural wonder; less on easy levels. El Dorado: 500.\nThe first civilization to see it gets this on Prince and harder, half on Settler. It is shared among a team.',
        0
      ),
      n(
        'StartingLocationWeight',
        'How good a place to settle it is next to',
        'Negative keeps computer players’ settlers away. Jungle and marsh -10.\nIt counts for each tile of it next to the site. The random maps choose starting places without it.'
      ),
      { ...n('AdvancedStartRemoveCost', `Advanced Start: extra points to clear it ${WORDS.noEffectTag}`, 'Only in a game with Advanced Start points. No feature in the game has it.', 0), noEffect: NO_ADVANCED_START },
    ],
    texts: [
      pick(
        'AdjacentUnitFreePromotion',
        'Promotion for units that pass next to it',
        'Only for a natural wonder, and only for units the promotion lists. The Fountain of Youth gives faster healing.',
        GIVEN_PROMOTIONS,
        'None'
      ),
    ],
    flags: [
      f('Impassable', 'Units cannot enter it', 'Decides for the tile instead of the land. Ice and the natural wonders have it. A natural wonder can still be worked.'),
      f(
        'YieldNotAdditive',
        "Its yields replace the land’s",
        'Yes: the tile gives only its yields, as the forest does. Without any, it gives nothing.\nThe forest makes 1 Food 1 Production on any land.'
      ),
      f('Rough', 'Rough ground', 'Yes: promotions for rough ground apply on it, as in forest and jungle; No: those for open ground.'),
      f('NoImprovement', 'No improvement can be built on it', 'Yes: Workers must clear it before they can build anything, as with fallout.\nThe oasis has it too. Clearing it takes a job of its own; a Farm that would clear it as it goes is refused.'),
      f('NoCity', 'No city can be founded on it', 'No feature in the game has it.'),
      f('AddsFreshWater', 'Gives fresh water to the tiles next to it', 'As the oasis.\nThe tile itself counts too, unless it is sea, a mountain or impassable.'),
      f('NukeImmune', 'Stays when nuked', 'Yes: a nuke does not turn it into fallout. No feature in the game has it.'),
      f(
        'NaturalWonder',
        'It is a natural wonder',
        'Yes: finding it gives happiness, and it can be worked while impassable.\nThe game also shows a message, and abilities and beliefs about natural wonders count it. On a common feature every tile counts, so each forest found would give happiness. No on a natural wonder makes it yield nothing and stops its finder gold. Where a new map places a natural wonder is under “Natural wonder placement on a new map”; a feature that is not one of the game’s 17 has no such rules, so Yes on it would muddle the rules of the natural wonders after it on a new map.'
      ),
      f('NoCoast', 'Not by the coast', 'On new maps only, and not for natural wonders. The oasis has it.\nNothing moves it after the map is made. Not read for the atoll or fallout either: the map places them by rules of their own.'),
      f('NoRiver', 'Not by a river', 'On new maps only, and not for natural wonders. The oasis has it.\nNothing moves it after the map is made. Not read for the atoll or fallout either: the map places them by rules of their own.'),
      f('NoAdjacent', 'Not next to another of its kind', 'On new maps only, and not for natural wonders. The oasis has it.\nNothing moves it after the map is made. Not read for the atoll or fallout either: the map places them by rules of their own.'),
      f('RequiresFlatlands', 'Not on hills', 'On new maps only, and not for natural wonders. The oasis and marsh have it.\nFlood plains have it too. Nothing moves it after the map is made. Not read for the atoll or fallout either: the map places them by rules of their own.'),
      f('RequiresRiver', 'Only by a river', 'On new maps only, and not for natural wonders. Flood plains have it.\nNothing moves it after the map is made. Not read for the atoll or fallout either: the map places them by rules of their own.'),
    ],
  },
  // CvPlot::getBuildTime, CvPlayer::getBuildCost, CvBuildInfo; CvUnit::build, CvUnit::canBuild.
  Builds: {
    numbers: [
      {
        ...n(
          'Time',
          'Work needed (Worker turns)',
          'The Farm’s 7 takes 6 turns. Leave it empty for a build a Great Person does.\nA Worker does 1 a turn, and its first turn counts twice. Game speed, the starting era and worker speed bonuses (such as the Pyramids) change it. A Great Person works 100 times slower. Clearing actions have none of their own: their work is under “What happens to land cover” on Where and when.',
          0
        ),
        scale: 100,
      },
      n('Cost', 'Gold to build', 'Gold paid to start it. No build in the game costs gold, so what a player sees: not tried in a game yet.', 0),
      n(
        'CostIncreasePerImprovement',
        'More gold for each improvement built before',
        'For every improvement or road you have ever finished.\nRailroads count too, and so do ones since pillaged or replaced. No build in the game uses it.',
        0
      ),
      // Keyboard shortcuts: its keys and its place among the buttons, as every key table's.
      ...BUILD_KEY_WORDS.numbers,
      orderPriorityWords(false),
    ],
    // A new improvement's technology is its build action's: the improvement editor shows these words too.
    texts: [pick('PrereqTech', 'Unlocked by technology', 'Workers can do it once this is researched. For example, the Farm needs Agriculture.', TECHS, 'None: from the start'), ...BUILD_KEY_WORDS.texts],
    flags: [
      ...BUILD_KEY_WORDS.flags,
      f('Kill', 'Uses up the unit', 'Yes: the unit is spent, as a Work Boat that makes Fishing Boats.\nA Great Person building an Academy is used up too.'),
      // TechButtonInclude.lua 136; CivilopediaScreen.lua 2350.
      f('ShowInTechTree', 'Shown on its technology in the tree', 'Yes: a small button for it sits on its technology in the technology tree. Almost every build of the game says Yes.'),
      f('ShowInPedia', 'Listed on its technology’s Civilopedia page', 'Yes: the page of the technology that unlocks it names it.\nIt is listed there among the worker actions that technology allows.'),
      f(
        'CanBeEmbarked',
        'Can be done by a unit carried over water',
        'Only for something built on water. Yes: a Worker carried over water can do it. No build in the game allows it.'
      ),
    ],
  },
  // terrain-and-specialists.md S1-S4.
  Specialists: {
    numbers: [
      n(
        'GreatPeopleRateChange',
        'Great Person points per turn',
        'For each one, every turn. Does nothing without “Great Person it leads to”. The Merchant: 3.\nThe Citizen has no Great Person, for example.'
      ),
      n('CulturePerTurn', 'Culture per turn', 'Culture each one makes every turn; for the Citizen, each unemployed citizen. The Writer makes 3.'),
      n('Experience', 'Experience for units trained in its city', 'For each one working in a city, units trained there start with this much more. No specialist in the game gives any.', 0),
    ],
    texts: [
      {
        column: 'GreatPeopleUnitClass',
        label: 'Great Person it leads to',
        hint: 'Choose a Great Person; any other unit would be made instead. The Scientist: Great Scientist.\nWithout one, its Great Person points do nothing.',
      },
    ],
  },
  // The road and railroad (docs/reference/game-code/religions-great-works-routes.md, Part 8: CvUnitMovement,
  // CvPlot::setRouteType, CvTreasury::GetImprovementGoldMaintenance, CvPlayer::getAdvancedStartRouteCost). Movement and
  // FlatMovement are costs in sixtieths of a move, shown as tiles (60 ÷ the cost).
  Routes: {
    numbers: [
      {
        column: 'Movement',
        label: 'Tiles per move',
        hint: 'The road: 2, the railroad: 3. Only 60 divided by a whole number exists; another is saved as the nearest.\nIt counts when a unit steps from one tile with it to the next. The road has 3 once Machinery is known (under “Technologies that make it faster”); the railroad also has a speed limit. It does not help across a river until the team knows Engineering, nor in an enemy’s land; between a road and a railroad the slower counts; and a tile never costs more than its land, so 1 changes nothing on open ground. The Iroquois’ forests and jungles in their own land move as this road, without Machinery’s speed-up. The numbers that exist are 30, 20, 15, 12, 10, 7.5, 6.67, 6, 5 and less (25 is saved as 30).',
        inverse: 60,
        inverseOf: 'cost per tile',
        fraction: true,
        min: 1,
        max: 30,
        limitWhy: 'the game rounds a tile’s cost to a whole number, so the next speed after 30 is 60 tiles per move, where a tile costs almost nothing',
      },
      {
        column: 'FlatMovement',
        label: 'Tiles a turn for every unit, at least',
        hint: 'However few moves a unit has, it crosses at least this many tiles a turn. The railroad: 10.\nA faster unit may go further by its tiles per move: on the railroad a Worker (2 moves) goes 10 tiles a turn and a unit with 5 moves goes 15 (3 tiles per move). The road has 2, which its tiles per move always match or beat. Technologies do not change it. Saved as the nearest number the game can keep, as tiles per move are.',
        inverse: 60,
        inverseOf: 'cost per tile for each move',
        fraction: true,
        min: 1,
        max: 30,
        limitWhy: 'the game rounds a tile’s cost to a whole number, and 30 tiles is the most it can keep safely',
      },
      n(
        'GoldMaintenance',
        'Gold upkeep per tile',
        'Gold each turn, for each tile inside your borders. The road: 1, the railroad: 2.\nOne you build on land no one owns is yours to pay, and one inside another civilization’s land is paid by that civilization. A city’s own tile is free, and so are hills for the Inca. Policies and the difficulty level raise or lower the total.',
        0
      ),
      {
        ...n(
          'AdvancedStartCost',
          `Advanced Start: points for each tile ${WORDS.noEffectTag}`,
          'Only for a scenario that gives Advanced Start points. The road: 12, the railroad: 18.\nIt is dearer on slower game speeds; -1: it cannot be bought that way. No setup screen of Brave New World offers Advanced Start.',
          -1
        ),
        noEffect: NO_ADVANCED_START,
      },
    ],
  },
  // docs/reference/game-code/encyclopedia-and-screens.md, Part 5; Ranking.lua 28-49.
  HistoricRankings: {
    numbers: [
      n(
        'LeaderScore',
        'Score needed',
        'Keep it below the rank above, or this rank is never given. Rank 1 needs 2500.\nWhen a game ends, the ranking lists the 21 ranks from the top and gives you the first whose score you have reached. The last needs 0, so everyone gets a rank; a new rank could only come after it and would never be given, so ranks are changed here, not added.',
        0
      ),
    ],
  },
  // A game civilization's colours, as one of the game's civilizations' pairs (a new civilization makes its own).
  Civilizations: {
    texts: [
      {
        column: 'DefaultPlayerColor',
        label: 'Colours',
        hint: 'Its two colours, for borders, flags and its icon, as another civilization of the game has them.\nTwo civilizations with the same colours look alike in a game that has both.',
      },
      {
        column: 'SoundtrackTag',
        label: 'Music during play',
        hint: 'What plays at peace and at war for whoever plays as it.\nThe leader’s music in diplomacy stays as it is.',
        // A set another mod brings may be named too: validate/civilizationMusic.ts says what is known of it.
        choices: { options: [...MUSIC_CHOICES], ownRule: true, emptyKeeps: 'its own music' },
        requiredWhy: 'empty plays the civilization’s own music, not none; choose None for no music',
      },
    ],
  },
  // The yields, map sizes, game options and the timer of timed turns (./fixedLists.ts).
  ...FIXED_LIST_WORDS,
  // Left-out tables (../leftOutTables.ts; other-settings.md "Left-out tables"): pictures of the game's own,
  // each picked among the files the game's rows use. A picture of one's own is imported beside each (areas.ts).
  GreatWorkSlots: {
    texts: [
      { ...pick('FilledIcon', 'Picture of a filled slot', 'One of the game’s slot pictures. For your own, import it below.\nIt shows on the city screen and in the Culture Overview.', SLOT_FILLED_PICTURES), requiredWhy: 'its screen would have an empty place where the picture goes' },
      { ...pick('EmptyIcon', 'Picture of an empty slot', 'One of the game’s slot pictures. For your own, import it below.\nIt shows on the city screen, in the Culture Overview and on the building’s Civilopedia page.', SLOT_EMPTY_PICTURES), requiredWhy: 'its screen would have an empty place where the picture goes' },
    ],
  },
  MinorCivTraits: {
    texts: [
      { ...pick('TraitIcon', 'Symbol', 'One of the game’s symbols. For your own, import it below.\nIt shows on the city banner, in the diplomacy list and on the screens of every city-state of this kind. The banner colours it with the city-state’s colour.', KIND_ICON_PICTURES), requiredWhy: 'its screen would have an empty place where the picture goes' },
      { ...pick('TraitTitleIcon', 'Heading picture', 'One of the game’s pictures. For your own, import it below.\nIt stands at the top of the city-state screen and of the screen when you first meet one of this kind.', KIND_TITLE_PICTURES), requiredWhy: 'its screen would have an empty place where the picture goes' },
      { ...pick('BackgroundImage', 'Background', 'The faded picture behind those two screens: one of the game’s pictures.\nTo use a background of your own, import it below.', KIND_BACKGROUND_PICTURES), requiredWhy: 'its screen would have an empty place where the picture goes' },
    ],
  },
  MinorCivTraits_Status: {
    numbers: [
      {
        ...n(
          'StatusMeterIconAtlasIndex',
          'Marker on the bar',
          'The marker that slides along the influence bar: one of the game’s five. Neutral has the grey one.\nAt exactly no influence, the grey one shows, whatever is set here.',
          0
        ),
        max: STATUS_MARKERS.length - 1,
        limitWhy: 'the game’s marker pictures hold only these five, in one row',
        named: STATUS_MARKERS,
      },
    ],
    texts: [
      { ...pick('StatusIcon', 'Backdrop', 'The disc behind the symbol. One of the game’s; for your own, import it below.\nIt shows on the city-state’s banner and screens at this level.', STATUS_ICON_PICTURES), requiredWhy: 'its screen would have an empty place where the picture goes' },
      { ...pick('PositiveStatusMeter', 'Bar to the right', 'For influence above none. One of the game’s bars; for your own, import it below.\nYou pick its colour. The bar grows to the right as your influence rises.', STATUS_BAR_PICTURES), requiredWhy: 'the bar would have no colour' },
      { ...pick('NegativeStatusMeter', 'Bar to the left', 'For influence below none. One of the game’s bars; for your own, import it below.\nYou pick its colour. The bar grows to the left as your influence falls.', STATUS_BAR_PICTURES), requiredWhy: 'the bar would have no colour' },
    ],
  },
};
