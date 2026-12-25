/**
 * "The North Pole": a whole civilization the way the game's own are made: a leader with his lines and his ways, a
 * unique ability, a unique unit with a promotion of its own, a unique building, and every picture the game shows.
 */

import { picture } from './exampleArt';
import { example, type ExampleProject } from './exampleTools';
import { translated } from './exampleWords';
import { newBuilding, newCivilization, newPromotion, newUnit } from './factory';

/**
 * The capital, then the three places most his own, then places tied to Christmas or the far north turn about with more of
 * his towns. Santa Claussville is his address in a picture of 1866 (his article). The real ones:
 * Rovaniemi and Korvatunturi (Finland: Santa's town and his mountain), Drøbak (Norway: his post office), Christkindl
 * (Austria) and Himmelpfort (Germany: letters to him are answered in both), Seiffen (Germany: toymakers), Savukoski
 * (Finland: Korvatunturi lies in it), Veliky Ustyug (Russia: home of Ded Moroz), Uummannaq (Greenland: his castle),
 * Lauscha (Germany: glass baubles), Longyearbyen (Svalbard), Dimmuborgir (Iceland: home of the Yule Lads), Kautokeino
 * (Norway: a town of the Sámi and their reindeer). None is a city of the game's own civilizations or a city-state.
 */
const CITIES = [
  'North Pole', 'Santa Claussville', 'Rovaniemi', 'Korvatunturi', 'Drøbak', 'Tinselton', 'Christkindl', 'Mistletoe', 'Seiffen',
  'Gingerbread Hollow', 'Himmelpfort', 'Frostfell', 'Savukoski', 'Nutcracker Bay', 'Kautokeino', 'Yulefjord', 'Veliky Ustyug', 'Snowdrift',
  'Dimmuborgir', 'Sugarplum', 'Uummannaq', 'Holly Hill', 'Lauscha', 'Toboggan', 'Longyearbyen', 'Chestnut Hearth',
];
/** Iceland's Yule Lads, who peep, sniff and steal their way through the thirteen nights before Christmas. The spy screen cuts a longer name. */
const SPIES = ['Window-Spy', 'Door-Sniffer', 'Candle-Stealer', 'Spoon-Licker', 'Door-Slammer', 'Sausage-Thief', 'Pot-Scraper', 'Bowl-Licker', 'Meat-Hook', 'Stubby'];

/** Every goal the game's leaders weigh, 1 to 10: a builder and a friend of city-states, slow to anger.
 * At the ends of what the game's leaders have only where it is his nature: city-states, diplomacy, friendship, war. */
const FLAVORS: Record<string, number> = {
  OFFENSE: 4, DEFENSE: 7, CITY_DEFENSE: 7, MILITARY_TRAINING: 4, RECON: 7, RANGED: 5, MOBILE: 7, NAVAL: 4, NAVAL_RECON: 4, NAVAL_GROWTH: 5,
  NAVAL_TILE_IMPROVEMENT: 5, AIR: 5, EXPANSION: 5, GROWTH: 6, TILE_IMPROVEMENT: 6, INFRASTRUCTURE: 6, PRODUCTION: 7, GOLD: 5, SCIENCE: 5,
  CULTURE: 7, HAPPINESS: 7, GREAT_PEOPLE: 6, WONDER: 6, RELIGION: 6, DIPLOMACY: 9, SPACESHIP: 5, WATER_CONNECTION: 4, NUKE: 3, USE_NUKE: 4,
  ESPIONAGE: 7, ANTIAIR: 5, AIR_CARRIER: 5, ARCHAEOLOGY: 5, I_LAND_TRADE_ROUTE: 5, I_SEA_TRADE_ROUTE: 5, I_TRADE_ORIGIN: 5, I_TRADE_DESTINATION: 5, AIRLIFT: 5,
};
const MAJOR = { WAR: 2, HOSTILE: 4, DECEPTIVE: 3, GUARDED: 4, AFRAID: 4, FRIENDLY: 8, NEUTRAL: 5 };
const MINOR = { IGNORE: 3, FRIENDLY: 8, PROTECTIVE: 8, CONQUEST: 3, BULLY: 3 };

const LINES: [string, string][] = [
  ['RESPONSE_FIRST_GREETING', 'Ho, ho, ho! Come in, come in, and stamp the snow from your boots. I am called Santa Claus, and this is the North Pole. No need to tell me your name. I have it written down.'],
  ['RESPONSE_DEFEATED', 'So the workshop goes dark. You need not have broken down the door. It was never locked.'],
  ['RESPONSE_GREETING_POLITE_HELLO', 'Ah, there you are! The cocoa is still hot.'],
  ['RESPONSE_GREETING_NEUTRAL_HELLO', 'Good day to you. Mind the reindeer. They have only just been fed.'],
  ['RESPONSE_GREETING_HOSTILE_HELLO', 'You again. Your page of my list is full, and I have had to start a second.'],
  ['RESPONSE_HOSTILE_AGGRESSIVE_MILITARY_WARNING', 'I see your soldiers at my border. I see everyone, you know. Send them home before somebody is hurt.'],
  ['RESPONSE_EXPANSION_WARNING', 'The North looks empty to strangers, but it is not. I would ask you to build your towns farther from mine.'],
  ['RESPONSE_REQUEST', 'For once I am the one asking. Could you spare this, for Christmas?'],
  ['RESPONSE_LUXURY_TRADE', 'The workshop has been busy, and the sleigh will only carry so much. Take something of ours, and let me have something of yours.'],
  ['RESPONSE_OPEN_BORDERS_EXCHANGE', 'I cross most borders once a year as it is. Shall we make it official, for both of us?'],
];

export const northPole: ExampleProject = {
  slug: 'north-pole',
  title: 'The North Pole, led by Santa Claus',
  summary: 'A whole civilization: a leader with his own lines, a unique ability, the Reindeer Sleigh, the Toy Workshop and all their pictures.',
  showcases: ['civilization', 'unit', 'building', 'promotion'],
  build: () =>
    example('north-pole', 'The North Pole', (p) => {
      p.properties.authors = 'Jimothy-ni';
      p.properties.typePrefix = 'XMAS';
      p.properties.teaser = 'Lead the North Pole as Santa Claus, with a reindeer sleigh, a toy workshop and coal for the naughty.';
      p.properties.description =
        'Adds the North Pole, a new civilization led by Santa Claus, for a game at Christmas. He starts near Tundra when the map allows it.[NEWLINE][NEWLINE]Naughty or Nice (unique ability): Influence with City-States degrades 25% slower and recovers from below zero 50% faster than normal, and your units may enter their territory freely. Coal resources, which appear later in the game, provide double quantity: somebody has to be on the naughty list.[NEWLINE][NEWLINE]Reindeer Sleigh (replaces the Knight): flies over Mountains, ignores terrain costs, +1 Sight, and does not require Horses. It takes 50 damage if it ends its turn on a Mountain. Until you research Optics it flies over Coast too; after that it embarks like other land units. The Cavalry it is upgraded to needs Horses and does not fly, so bring the sleigh down to land before you upgrade it. On the map it uses the Knight\'s model.[NEWLINE][NEWLINE]Toy Workshop (replaces the Workshop): +1 Happiness, and +1 Production from each worked Tundra and Snow tile, on top of what a Workshop gives.[NEWLINE][NEWLINE]Goes well with the Candy Canes mod, whose canes lie in the cold land where Santa starts, but does not need it. To play, turn it on in the game\'s Mods menu and start a new game from there. Made for fun and not tried in a game yet, so something in it may not work. Requires Brave New World. Santa\'s screen is a still picture and he does not speak aloud; the music is the game\'s own.[NEWLINE][NEWLINE]Its text in the game is in English, French, German, Spanish, Italian, Polish, Russian, Japanese, Korean and Traditional Chinese. Only the Mods list, the words painted on the map at game setup and on the loading picture, and the names on Santa\'s list stay in English. No native speaker has read the translations.[NEWLINE][NEWLINE]Made with FiveCivAlakazam. You do not need it to play.';

      const flying = newPromotion('Reindeer Flight');
      // Over Mountains and Coast as the Helicopter Gunship (PROMOTION_HOVERING_UNIT sets the same two). With Optics the game
      // gives every land unit the promotion to embark, a hovering one too, and it then embarks on Coast (CvTeam.cpp 2921).
      // The Cavalry it becomes must not fly. Its +1 Sight is the game's own Extra Sight, given beside this one: in one
      // promotion with hovering it stops the game (validate/itemRules.ts promotion.hoversAndSees).
      flying.columns = { CannotBeChosen: true, IgnoreTerrainCost: true, HoveringUnit: true, CanMoveImpassable: true, LostWithUpgrade: true };
      flying.texts = { Help: 'Flies over Mountains, but takes damage if ending its turn on one. Flies over Coast until Optics is researched, then embarks like other land units. Ignores terrain costs when moving.' };
      flying.assets = { icon: 'flying-icon' };

      const civ = newCivilization('The North Pole');
      // The game's European music, which every player has: orchestral and piano pieces, some of them wintry.
      civ.columns = { ArtStyleType: 'ARTSTYLE_EUROPEAN', ArtStyleSuffix: '_EURO', ArtStylePrefix: 'EUROPEAN', SoundtrackTag: 'ENGLAND' };
      civ.texts = {
        // The game's sentences put "the" before the long name: "the North Pole is stronger than us".
        Description: 'North Pole',
        Adjective: 'North Polar',
        DawnOfManQuote:
          'Season\'s greetings to you, Santa Claus, keeper of the list and friend of children everywhere. For as long as tales of winter have been told, your people have kept their forges and workbenches busy at the top of the world, where the sun sets in autumn and does not return until spring. On drifting ice they raised a workshop, they tamed the reindeer and taught them to fly, and in a single night each year they have carried gifts to every roof on Earth.[NEWLINE][NEWLINE]But the world grows wide, good Santa, and your list grows longer. New nations rise beyond the ice, some of them kind, and some of them not kind at all. Your people look to you now to harness the reindeer once more, and to see that no chimney in the world is forgotten. Will you reward the good and be patient with the wicked? Can you build a civilization whose workshop never goes dark, one that will stand the test of time?',
        Civilopedia:
          'The North Pole is the northernmost point on Earth, the place where the planet\'s axis of rotation meets its surface. There is no land there. The Pole lies in the Arctic Ocean, where drifting sea ice covers water more than four kilometers deep, and the sun rises and sets only once each year.[NEWLINE][NEWLINE]For centuries explorers tried to reach it by ship, by sled and by balloon. In 1893 Fridtjof Nansen let his ship Fram freeze into the ice and drift with it. When he saw that the drift would not carry her to the Pole, he left her and went on over the ice with one companion, and in 1895 he came closer than anyone before him. Frederick Cook and Robert Peary each claimed to have stood at the Pole, in 1908 and 1909, and both claims are still disputed. The first to see it beyond doubt were Roald Amundsen, Umberto Nobile and their crew, who flew over it in the airship Norge in May 1926. None of them reported a workshop.',
      };
      civ.assets = { icon: 'np-icon', alphaIcon: 'np-symbol', dawnOfMan: 'np-dawn', map: 'np-map' };
      civ.ext = {
        ...civ.ext,
        leader: {
          name: 'Santa Claus',
          columns: {
            VictoryCompetitiveness: 4, WonderCompetitiveness: 5, MinorCivCompetitiveness: 8, Boldness: 3, DiploBalance: 6, WarmongerHate: 7,
            DenounceWillingness: 8, DoFWillingness: 8, Loyalty: 8, Neediness: 4, Forgiveness: 4, Chattiness: 7, Meanness: 4,
          },
          texts: {
            Lived: 'c. 270 AD - present',
            Civilopedia:
              'Santa Claus is known in much of the world as the man who brings presents to children at Christmas. He has a long history. Saint Nicholas was a bishop of Myra, in what is now Turkey, in the fourth century. Stories of his secret gifts, and of the children he saved, made him their patron, and his feast in December became a day for giving. Dutch families kept it as Sinterklaas, and in the United States that name became Santa Claus.[NEWLINE][NEWLINE]The poem "A Visit from St. Nicholas," first printed in a newspaper in Troy, New York, on December 23, 1823, gave his sleigh a team of eight reindeer. In the decades that followed, the cartoonist Thomas Nast drew him for Harper\'s Weekly, and a picture of December 1866 gave his address: Santa Claussville, N.P., for North Pole. He has worked from there ever since.',
          },
          assets: { icon: 'santa-icon', scene: 'santa-scene' },
        },
        ability: {
          name: 'Naughty or Nice',
          columns: { CityStateFriendshipModifier: 50 },
          texts: { Description: '[ICON_INFLUENCE] Influence with City-States degrades 25% slower, and recovers from below zero 50% faster. Units may enter City-State territory freely. [ICON_RES_COAL] Coal resources provide double quantity.' },
          assets: {},
        },
        primaryColor: { r: 165, g: 13, b: 24 },
        // Ice blue: white on red is England's and Austria's.
        secondaryColor: { r: 170, g: 214, b: 240 },
        borrowArtFromCiv: 'CIVILIZATION_RUSSIA',
        borrowSceneFromLeader: '',
        // Casimir's theme, at peace and at war, is the Polish Christmas carol “Bóg się rodzi”.
        leaderMusic: 'LEADER_CASIMIR',
      };
      civ.lists = {
        Civilization_CityNames: { added: CITIES.map((CityName) => ({ CityName })) },
        Civilization_SpyNames: { added: SPIES.map((SpyName) => ({ SpyName })) },
        Civilization_Start_Region_Priority: { added: [{ RegionType: 'REGION_TUNDRA' }] },
        Civilization_Religions: { added: [{ ReligionType: 'RELIGION_CHRISTIANITY' }] },
        Trait_ResourceQuantityModifiers: { added: [{ ResourceType: 'RESOURCE_COAL', ResourceQuantityModifier: 100 }] },
        Leader_Flavors: { added: Object.entries(FLAVORS).map(([f, Flavor]) => ({ FlavorType: `FLAVOR_${f}`, Flavor })) },
        Leader_MajorCivApproachBiases: { added: Object.entries(MAJOR).map(([a, Bias]) => ({ MajorCivApproachType: `MAJOR_CIV_APPROACH_${a}`, Bias })) },
        Leader_MinorCivApproachBiases: { added: Object.entries(MINOR).map(([a, Bias]) => ({ MinorCivApproachType: `MINOR_CIV_APPROACH_${a}`, Bias })) },
        Diplomacy_Responses: { added: LINES.map(([ResponseType, Response]) => ({ ResponseType, Response })) },
      };

      const sleigh = newUnit('Reindeer Sleigh');
      sleigh.row = { new: 'UNIT_KNIGHT' };
      sleigh.ext = { availability: { mode: 'unique', civilizationComponentId: civ.id } };
      sleigh.texts = {
        Help: 'Fast Medieval Era Unit used to scout ahead and raid the enemy. Only the North Pole may build it. It flies over Mountains, but takes damage if ending its turn on one. It flies over Coast until Optics is researched, then embarks like other land units. This Unit ignores terrain costs when moving, has +1 Sight, and does not require the [ICON_RES_HORSE] Horses resource of the Knight it replaces.',
        Strategy:
          'The Reindeer Sleigh is as strong as the Knight it replaces, but Hills, Forest, Jungle and Marsh do not slow it down. It flies over Mountains, but takes damage if it ends its turn on one. Until you research Optics it flies over Coast too; after that it embarks like other land units. It loses Reindeer Flight when it is upgraded, so bring it down to land first. Use it to pass through country that slows other mounted Units, strike an exposed Archer or Catapult, and withdraw in the same turn. Because it needs no Horses, the North Pole can field as many as it can pay for, but each one needs Horses to be upgraded to Cavalry. Like the Knight, it is weak when attacking cities and vulnerable to Pikemen.',
        Civilopedia:
          'The Sámi of northern Europe, the Nenets of Siberia and other peoples of the far north have kept reindeer for many centuries, and have long harnessed them to sleds. The animals are well suited to the work. Their broad hooves spread their weight on snow, they feed on lichen that they dig from beneath it, and, unusually among deer, females grow antlers as well as males.[NEWLINE][NEWLINE]What appear to be pieces of harness, some two thousand years old, have been found in northern Siberia. Nenets herders recognized them as gear for teaching young reindeer to pull a sled. Nenets families still travel with their herds today, some of them for as much as a thousand kilometers in a year.',
      };
      sleigh.assets = { icon: 'sleigh-icon', flag: 'sleigh-flag' };
      sleigh.lists = {
        Unit_ResourceQuantityRequirements: { removed: [{ ResourceType: 'RESOURCE_HORSE' }] },
        Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_XMAS_REINDEER_FLIGHT' }, { PromotionType: 'PROMOTION_EXTRA_SIGHT_I' }] },
      };

      const workshop = newBuilding('Toy Workshop');
      workshop.row = { new: 'BUILDING_WORKSHOP' };
      workshop.ext = { availability: { mode: 'unique', civilizationComponentId: civ.id } };
      workshop.columns = { Happiness: 1 };
      workshop.texts = {
        Help: '+1 [ICON_PRODUCTION] Production from each worked Tundra and Snow tile. Allows [ICON_PRODUCTION] Production to be moved from this city along trade routes inside your civilization.',
        Strategy:
          'The Toy Workshop is the North Polar replacement for the Workshop. In addition to the abilities of the Workshop, it provides 1 [ICON_HAPPINESS_1] Happiness, and each Tundra or Snow tile worked by the city yields 1 additional [ICON_PRODUCTION] Production. Build it early in cities founded in cold land, where few other tiles are worth working.',
        Civilopedia:
          'Before factories, the toys of Germany\'s toymaking regions were made by hand, at home or in small shops. In the villages of the Ore Mountains, whole families carved, turned and painted wooden animals, dolls and soldiers, above all in the long winters. The work added to a poor living, and more people took up the trade as the mines declined. Merchants, many of them from Nuremberg, sold their work at home and abroad.[NEWLINE][NEWLINE]Toys are still made in those villages. Seiffen, where miners once dug for tin, is known today for its wooden toys and nutcrackers.',
      };
      workshop.assets = { icon: 'workshop-icon' };
      workshop.lists = {
        Building_TerrainYieldChanges: {
          added: ['TERRAIN_TUNDRA', 'TERRAIN_SNOW'].map((TerrainType) => ({ TerrainType, YieldType: 'YIELD_PRODUCTION', Yield: 1 })),
        },
        // The Workshop's 30 for Production, raised as the game raises the Longhouse's.
        Building_Flavors: { added: [{ FlavorType: 'FLAVOR_PRODUCTION', Flavor: 50 }, { FlavorType: 'FLAVOR_HAPPINESS', Flavor: 10 }] },
      };

      p.assets = [
        picture('np-icon', 512, 512), picture('np-symbol', 512, 512), picture('np-dawn', 1024, 768), picture('np-map', 360, 412),
        picture('santa-icon', 512, 512), picture('santa-scene', 1600, 900), picture('sleigh-icon', 512, 512), picture('sleigh-flag', 256, 256),
        picture('workshop-icon', 512, 512), picture('flying-icon', 512, 512),
      ];
      addWords(civ, sleigh, workshop, flying);
      p.components.push(civ, sleigh, workshop, flying);
    }),
};

type Item = ReturnType<typeof newUnit> | ReturnType<typeof newBuilding> | ReturnType<typeof newPromotion>;

/** Every text in the game's other languages. */
function addWords(civ: ReturnType<typeof newCivilization>, sleigh: Item, workshop: Item, flight: Item) {
  const { leader, ability } = civ.ext;
  civ.translations = [
    ...translated(['TXT_KEY_CIVILIZATION_{ITEM}_SHORT_DESC'], civ.name, (w) => w.northPole.civilization),
    // The capital has the long name.
    ...translated(['TXT_KEY_CIVILIZATION_{ITEM}_DESC', 'TXT_KEY_CITY_NAME_{ITEM}_0'], civ.texts.Description!, (w) => w.northPole.longName),
    ...translated(['TXT_KEY_CIVILIZATION_{ITEM}_ADJECTIVE'], civ.texts.Adjective!, (w) => w.northPole.adjective),
    ...translated(['TXT_KEY_CIV5_5CAM_{ITEM}_HEADING_1', 'TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_{LEADER}_HEADING_1'], 'History', (w) => w.northPole.history),
    ...translated(['TXT_KEY_CIV5_5CAM_{ITEM}_TEXT_1'], civ.texts.Civilopedia!, (w) => w.northPole.article),
    ...translated(['TXT_KEY_CIVILIZATION_{ITEM}_DOM'], civ.texts.DawnOfManQuote!, (w) => w.northPole.dawnOfMan),
    ...translated(['TXT_KEY_LEADER_{LEADER}', 'TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_{LEADER}_NAME'], leader.name, (w) => w.northPole.leader),
    ...translated(['TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_{LEADER}_SUBTITLE'], `Leader of ${civ.name}`, (w) => w.northPole.leaderTitle),
    ...translated(['TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_{LEADER}_LIVED'], leader.texts.Lived!, (w) => w.northPole.leaderLived),
    ...translated(['TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_{LEADER}_TEXT_1'], leader.texts.Civilopedia!, (w) => w.northPole.leaderArticle),
    ...LINES.flatMap(([, line], i) => translated([`TXT_KEY_LEADER_{LEADER}_RESPONSE__${i + 1}`], line, (w) => w.northPole.lines[i])),
    ...translated(['TXT_KEY_TRAIT_{ABILITY}_SHORT'], ability.name, (w) => w.northPole.ability),
    ...translated(['TXT_KEY_TRAIT_{ABILITY}'], ability.texts.Description!, (w) => w.northPole.abilityHelp),
    ...CITIES.slice(1).flatMap((city, i) => translated([`TXT_KEY_CITY_NAME_{ITEM}_${i + 1}`], city, (w) => w.northPole.cities[i])),
    ...SPIES.flatMap((spy, i) => translated([`TXT_KEY_SPY_NAME_{ITEM}_${i}`], spy, (w) => w.northPole.spies[i])),
  ];
  sleigh.translations = [
    ...translated(['TXT_KEY_UNIT_{ITEM}'], sleigh.name, (w) => w.northPole.sleigh),
    ...translated(['TXT_KEY_UNIT_{ITEM}_HELP'], sleigh.texts.Help!, (w) => w.northPole.sleighHelp),
    ...translated(['TXT_KEY_UNIT_{ITEM}_STRATEGY'], sleigh.texts.Strategy!, (w) => w.northPole.sleighStrategy),
    ...translated(['TXT_KEY_UNIT_{ITEM}_PEDIA'], sleigh.texts.Civilopedia!, (w) => w.northPole.sleighArticle),
  ];
  workshop.translations = [
    ...translated(['TXT_KEY_BUILDING_{ITEM}'], workshop.name, (w) => w.northPole.workshop),
    ...translated(['TXT_KEY_BUILDING_{ITEM}_HELP'], workshop.texts.Help!, (w) => w.northPole.workshopHelp),
    ...translated(['TXT_KEY_BUILDING_{ITEM}_STRATEGY'], workshop.texts.Strategy!, (w) => w.northPole.workshopStrategy),
    ...translated(['TXT_KEY_BUILDING_{ITEM}_PEDIA'], workshop.texts.Civilopedia!, (w) => w.northPole.workshopArticle),
  ];
  flight.translations = [
    ...translated(['TXT_KEY_PROMOTION_{ITEM}'], flight.name, (w) => w.northPole.flight),
    ...translated(['TXT_KEY_PROMOTION_{ITEM}_HELP'], flight.texts.Help!, (w) => w.northPole.flightHelp),
  ];
}
