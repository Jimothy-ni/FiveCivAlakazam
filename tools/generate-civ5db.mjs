#!/usr/bin/env node
/**
 * Generates src/core/schema/civ5db.generated.ts (and baseRows.generated.ts, see
 * "Base rows" below, and src/core/gameTables.generated.ts, every table's columns) from the all-DLC database
 * export in docs/reference/civ5db/.
 *
 * The point of this step is CROSS-REFERENCING: single tables only hold type
 * strings, but the program wants joined facts —
 *   - a unit's era (Units.PrereqTech -> Technologies.Era),
 *   - whether a unit/building is some civ's unique replacement and of what
 *     (Civilization_*ClassOverrides + *Classes.Default*),
 *   - whether a building is a world/national wonder (BuildingClasses limits),
 *   - which expansion/DLC an item ships with (PackageTypes.tsv, read from the
 *     game's files by extract-civ5-packages.mjs),
 *   - a civ's actual default colors (Civilizations.DefaultPlayerColor ->
 *     PlayerColors -> Colors RGB).
 *
 * Run with:  node tools/generate-civ5db.mjs          (rewrites the output)
 *            node tools/generate-civ5db.mjs --check  (fails if out of date)
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { baseKeyColumns, baseRowName, skippedBaseColumn } from './base-rows-skip.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_ROWS_TOTAL_BUDGET, checkBaseRowsBudget } from './base-rows-budget.mjs';
import { GAME_TEXT_KEYS_FILE, checkGameTextKeysBudget } from './game-text-keys.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dbDir = join(root, 'docs', 'reference', 'civ5db');
const outPath = join(root, 'src', 'core', 'schema', 'civ5db.generated.ts');

/* ------------------------------------------------------------------ */
/* CSV                                                                 */

import { parseCsv } from '../src/core/vendor/modules/csv.ts';

/** A file's rows. Strict: a quote damaged or never closed would take the rest of the table into one cell without a word. */
const readCsv = (file) => parseCsv(readFileSync(join(dbDir, file), 'utf8').replace(/^\uFEFF/, ''), ',', { strict: true });

/** Reads a table CSV into an array of header-keyed records. */
function readTable(name) {
  const [header, ...rows] = readCsv(`${name}.csv`);
  return rows
    .filter((r) => r.length > 1 || (r.length === 1 && r[0] !== ''))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

const num = (s) => (s === '' ? 0 : Number(s));

/* ------------------------------------------------------------------ */
/* Labels                                                              */

/**
 * In-game display names live in the separate localization database (not part
 * of this export), so labels are derived from the type names: split on
 * underscores, title-case, roman-numeral trailing ranks. The fixup tables
 * below cover the types whose display names that rule cannot reach (fused
 * words like CAMELARCHER, renamed items like WWI_TANK = "Landship"): the
 * English name the game shows, letter for letter, with words added only where
 * two items share one name.
 */
const ROMAN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V' };
/** A trailing rank already written as a Roman numeral (CARGO_II, EXTRA_SIGHT_IV). */
const ROMAN_WORD = /^(I|II|III|IV|V|VI|VII|VIII|IX|X)$/;
const ACRONYMS = new Set(['SS', 'XCOM', 'CN', 'SAM']);
const LOWERCASE_WORDS = new Set(['OF', 'THE', 'AND', 'TO', 'IN', 'FROM', 'VS']);

function humanize(type, prefix) {
  const words = type.slice(prefix.length).split('_').filter(Boolean);
  return words
    .map((w, i) => {
      if (i === words.length - 1 && ROMAN[w]) return ROMAN[w];
      if (i === words.length - 1 && i > 0 && ROMAN_WORD.test(w)) return w;
      if (ACRONYMS.has(w)) return w;
      if (i > 0 && LOWERCASE_WORDS.has(w)) return w.toLowerCase();
      return w.charAt(0) + w.slice(1).toLowerCase();
    })
    .join(' ')
    // In-game spelling hyphenates the "anti" compounds: Anti-Tank Gun, Anti-Air.
    .replace(/^Anti /, 'Anti-');
}

/**
 * Nationality adjectives used as the first token of unique-item type names.
 * The display name drops them ("UNIT_ZULU_IMPI" is just "Impi"); tokens that
 * are part of the real name (KRIS, BERBER) are deliberately absent.
 */
const CIV_ADJECTIVE_TOKENS = new Set([
  'AMERICAN', 'ARABIAN', 'ASSYRIAN', 'AUSTRIAN', 'AZTEC', 'BABYLONIAN', 'BRAZILIAN', 'BYZANTINE',
  'CARTHAGINIAN', 'CELT', 'CHINESE', 'DANISH', 'DUTCH', 'EGYPTIAN', 'ENGLISH', 'ETHIOPIAN', 'FRENCH',
  'GERMAN', 'GREEK', 'HUN', 'INCAN', 'INDIAN', 'INDONESIAN', 'IROQUOIAN', 'JAPANESE', 'KOREAN', 'MAYAN',
  'MONGOL', 'MONGOLIAN', 'MOROCCAN', 'OTTOMAN', 'PERSIAN', 'POLISH', 'POLYNESIAN', 'PORTUGUESE', 'ROMAN',
  'RUSSIAN', 'SHOSHONE', 'SIAMESE', 'SONGHAI', 'SPANISH', 'SWEDISH', 'VENETIAN', 'ZULU',
]);

const UNIT_LABEL_FIXUPS = {
  UNIT_WWI_BOMBER: 'Great War Bomber',
  UNIT_WWI_TANK: 'Landship',
  UNIT_GATLINGGUN: 'Gatling Gun',
  UNIT_MECH: 'Giant Death Robot',
  UNIT_WORKBOAT: 'Work Boat',
  UNIT_ARABIAN_CAMELARCHER: 'Camel Archer',
  UNIT_EGYPTIAN_WARCHARIOT: 'War Chariot',
  UNIT_INDIAN_WARELEPHANT: 'War Elephant',
  UNIT_SIAMESE_WARELEPHANT: "Naresuan's Elephant",
  UNIT_SONGHAI_MUSLIMCAVALRY: 'Mandekalu Cavalry',
  UNIT_IROQUOIAN_MOHAWKWARRIOR: 'Mohawk Warrior',
  UNIT_AMERICAN_B17: 'B17',
  UNIT_FRENCH_FOREIGNLEGION: 'Foreign Legion',
  UNIT_ENGLISH_SHIPOFTHELINE: 'Ship of the Line',
  UNIT_GREEK_COMPANIONCAVALRY: 'Companion Cavalry',
  UNIT_CHINESE_CHUKONU: 'Chu-Ko-Nu',
  UNIT_KOREAN_HWACHA: "Hwach'a",
  UNIT_VENETIAN_MERCHANT: 'Merchant of Venice',
  UNIT_VENETIAN_GALLEASS: 'Great Galleass',
  UNIT_CARTHAGINIAN_FOREST_ELEPHANT: 'African Forest Elephant',
  // Not a German unique in the all-DLC database (BNW gave Germany the Hanse
  // instead), so the adjective-stripping rule doesn't fire for it.
  UNIT_GERMAN_LANDSKNECHT: 'Landsknecht',
  UNIT_DANISH_SKI_INFANTRY: 'Norwegian Ski Infantry',
  // Great People: the type names drop the "Great" the game shows.
  UNIT_ARTIST: 'Great Artist',
  UNIT_ENGINEER: 'Great Engineer',
  UNIT_MERCHANT: 'Great Merchant',
  UNIT_MUSICIAN: 'Great Musician',
  UNIT_PROPHET: 'Great Prophet',
  UNIT_SCIENTIST: 'Great Scientist',
  UNIT_WRITER: 'Great Writer',
};

const BUILDING_LABEL_FIXUPS = {
  BUILDING_CONSTABLE: 'Constabulary',
  BUILDING_LABORATORY: 'Research Lab',
  BUILDING_STATUE_ZEUS: 'Statue of Zeus',
  BUILDING_TEMPLE_ARTEMIS: 'Temple of Artemis',
  BUILDING_MAUSOLEUM_HALICARNASSUS: 'Mausoleum of Halicarnassus',
  BUILDING_HANGING_GARDEN: 'Hanging Gardens',
  BUILDING_LEANING_TOWER: 'Leaning Tower of Pisa',
  BUILDING_SATRAPS_COURT: "Satrap's Court",
  BUILDING_PYRAMID: 'Pyramids',
  BUILDING_MACHU_PICHU: 'Machu Picchu',
  BUILDING_HUBBLE: 'Hubble Space Telescope',
  BUILDING_WRITERS_GUILD: "Writers' Guild",
  BUILDING_ARTISTS_GUILD: "Artists' Guild",
  BUILDING_MUSICIANS_GUILD: "Musicians' Guild",
  BUILDING_MOSQUE_OF_DJENNE: 'Great Mosque of Djenne',
  // Renamed by Brave New World; the type names kept the old names.
  BUILDING_THEATRE: 'Zoo',
  BUILDING_NATIONAL_TREASURY: 'East India Company',
  BUILDING_TOURIST_CENTER: 'National Visitor Center',
  BUILDING_PRORA_RESORT: 'Prora',
  BUILDING_WATERMILL: 'Water Mill',
  BUILDING_GLOBE_THEATER: 'Globe Theatre',
  BUILDING_INTELLIGENCE_AGENCY: 'National Intelligence Agency',
};

const PROMOTION_LABEL_FIXUPS = {
  // What some units start with, by its chance; the level-up promotions are PROMOTION_INTERCEPTION_1 to _3 (Interception I to III).
  PROMOTION_INTERCEPTION_I: 'Interception (20)',
  PROMOTION_INTERCEPTION_II: 'Interception (40)',
  PROMOTION_INTERCEPTION_III: 'Interception (50)',
  PROMOTION_INTERCEPTION_IV: 'Interception (100)',
  PROMOTION_INSTA_HEAL: 'Heal Instantly',
  PROMOTION_STATUE_ZEUS: 'Statue of Zeus',
  PROMOTION_INVULNERABIILITY: 'Invulnerability', // the type name is misspelt in the database
  // By the name the game shows, where the words of the Type say little (PROMOTION_ADJACENT_BONUS is Discipline).
  PROMOTION_ADJACENT_BONUS: 'Discipline',
  PROMOTION_ANTI_GUNPOWDER: 'Spear Throw',
  PROMOTION_CAN_MOVE_IMPASSABLE: 'May Enter Ice Tiles',
  PROMOTION_DEFEND_NEAR_CAPITAL: 'Near Capital Bonus',
  PROMOTION_DOUBLE_PLUNDER: 'City Plunder',
  PROMOTION_EMBARKED_SIGHT: 'Extra Sight While Embarked',
  PROMOTION_EXTENDED_PARADROP: 'Skyranger',
  PROMOTION_FAST_ADMIRAL: 'Mobile Admiral',
  PROMOTION_FAST_GENERAL: 'Mobile General',
  PROMOTION_FASTER_HEAL: 'Heals at Double Rate',
  PROMOTION_FLANK_ATTACK_BONUS: 'Enhanced Flank Attack',
  PROMOTION_FLAT_MOVEMENT_COST: 'All Tiles Cost 1 Move',
  PROMOTION_FOLIAGE_IMPASSABLE: 'Cannot Enter Forest or Jungle',
  PROMOTION_FREE_PILLAGE_MOVES: 'No Movement Cost to Pillage',
  PROMOTION_GAIN_EXPERIENCE: 'Quick Study',
  PROMOTION_GENERAL_STACKING: 'Great General Combat Bonus',
  PROMOTION_GOLDEN_AGE_POINTS: 'Golden Age from Victories',
  PROMOTION_GOODY_HUT_PICKER: 'Native Tongue',
  PROMOTION_HEAL_IF_DESTROY_ENEMY: 'Heal 50 Damage If Kills a Unit',
  PROMOTION_HOMELAND_GUARDIAN_BOOGALOO: 'Pride of the Ancestors',
  PROMOTION_IGNORE_TERRAIN_COST: 'Ignores Terrain Cost',
  PROMOTION_INVISIBLE_SUBMARINE: 'Is Invisible (Submarine)',
  PROMOTION_MEDIC_GENERAL: 'Enhanced Medic',
  PROMOTION_MOON_STRIKER: 'Full Moon Striker',
  PROMOTION_MOVEMENT_TO_GENERAL: 'Transfer Movement to General',
  PROMOTION_MUST_SET_UP: 'Must Set Up to Ranged Attack',
  PROMOTION_NO_CAPTURE: 'Unable to Capture Cities',
  PROMOTION_NO_DEFENSIVE_BONUSES: 'No Defensive Terrain Bonuses',
  PROMOTION_OCEAN_IMPASSABLE: 'Cannot Enter Deep Ocean',
  PROMOTION_OCEAN_IMPASSABLE_UNTIL_ASTRONOMY: 'Cannot Enter Deep Ocean Until Astronomy',
  PROMOTION_OCEAN_MOVEMENT: 'Naval Movement',
  PROMOTION_ONLY_ATTACKS_CITIES: 'City Attack Only',
  PROMOTION_ONLY_DEFENSIVE: 'May Not Melee Attack',
  PROMOTION_PARTIAL_HEAL_IF_DESTROY_ENEMY: 'Heals 25 Damage If Kills a Unit',
  PROMOTION_ROUGH_TERRAIN_ENDS_TURN: 'Rough Terrain Penalty',
  PROMOTION_SECOND_ATTACK: 'May Attack Twice',
  PROMOTION_SEE_INVISIBLE_SUBMARINE: 'Can See Submarines',
  PROMOTION_SELL_EXOTIC_GOODS: 'Exotic Cargo',
  PROMOTION_SIGHT_PENALTY: 'Limited Visibility',
  PROMOTION_SPAWN_GENERALS_I: 'Great Generals I',
  PROMOTION_SPAWN_GENERALS_II: 'Great Generals II',
  PROMOTION_STEAM_POWERED: 'Double movement in Coast',
  PROMOTION_STRONGER_VS_DAMAGED: 'Damaged Enemy Bonus (33)',
  PROMOTION_ALLWATER_EMBARKATION: 'Embarkation with Ocean Movement',
  PROMOTION_ANTI_AIR: 'Bonus vs Aircraft/Helicopters (150)',
  PROMOTION_ANTI_AIR_II: 'Bonus vs Bombers/Helicopters (150)',
  PROMOTION_ANTI_FIGHTER: 'Bonus vs Fighters (33)',
  PROMOTION_ANTI_HELICOPTER: 'Bonus vs Helicopters',
  PROMOTION_ANTI_MOUNTED_I: 'Bonus vs Mounted (50)',
  PROMOTION_ANTI_MOUNTED_II: 'Bonus vs Mounted (100)',
  PROMOTION_ANTI_SUBMARINE_I: 'Attack vs Submarines (33)',
  PROMOTION_ANTI_SUBMARINE_II: 'Attack vs Submarines (100)',
  PROMOTION_ANTI_TANK: 'Bonus vs Tanks (100)',
  PROMOTION_ATTACK_BONUS: 'Combat Bonus When Attacking (25)',
  PROMOTION_CARGO_I: 'Can Carry 1 Cargo',
  PROMOTION_CARGO_II: 'Can Carry 2 Cargo',
  PROMOTION_CARGO_III: 'Can Carry 3 Cargo',
  PROMOTION_CARGO_IV: 'Can Carry 4 Cargo',
  PROMOTION_CITY_ASSAULT: 'Bonus vs Cities (300)',
  PROMOTION_CITY_PENALTY: 'Penalty Attacking Cities (33)',
  PROMOTION_CITY_SIEGE: 'Bonus vs Cities (200)',
  PROMOTION_CITY_SIEGE_II: 'Bonus vs Cities (250)',
  PROMOTION_DEFENSE_PENALTY: 'Penalty on Defense (33)',
  PROMOTION_DEFENSIVE_EMBARKATION: 'Embarkation with Defense',
  PROMOTION_EVASION_I: 'Evasion (50)',
  PROMOTION_EVASION_II: 'Evasion (100)',
  PROMOTION_EXTRA_MOVES_I: '1 Extra Movement',
  PROMOTION_EXTRA_SIGHT_I: 'Extra Sight (1)',
  PROMOTION_EXTRA_SIGHT_II: 'Extra Sight (2)',
  PROMOTION_EXTRA_SIGHT_III: 'Extra Sight (3)',
  PROMOTION_EXTRA_SIGHT_IV: 'Extra Sight (4)',
  PROMOTION_FIRE_SUPPORT: 'Bonus vs Cities (33)',
  PROMOTION_FOREIGN_LANDS: 'Foreign Lands Bonus',
  PROMOTION_GREAT_ADMIRAL: 'Naval Leadership',
  PROMOTION_GREAT_GENERAL: 'Leadership',
  PROMOTION_HEAVY_PAYLOAD: 'Bonus vs Cities (50)',
  PROMOTION_MOUNTED_PENALTY: 'Penalty vs Mounted (33)',
  PROMOTION_NATIONALISM: 'Patriotic War',
  PROMOTION_NAVAL_BONUS: 'Bonus vs Naval',
  PROMOTION_NAVAL_PENALTY: 'Penalty vs Naval (50)',
  PROMOTION_NAVAL_TRADITION: 'Exploration',
  PROMOTION_OPEN_TERRAIN: 'Combat Bonus in Open Terrain',
  PROMOTION_PARADROP: 'May Paradrop',
  PROMOTION_RIVAL_TERRITORY: 'Can Enter Rival Territory',
  PROMOTION_SILENT_HUNTER: 'Bonus when Attacking (75)',
  PROMOTION_SKI_INFANTRY: 'Bonuses in Snow, Tundra, and Hills',
  PROMOTION_SMALL_CITY_PENALTY: 'Penalty Attacking Cities (25)',
  PROMOTION_WEAK_RANGED: 'Weak Ranged Attack',
};

const RESOURCE_LABEL_FIXUPS = {
  RESOURCE_COW: 'Cattle',
  RESOURCE_HORSE: 'Horses',
  RESOURCE_BANANA: 'Bananas',
  RESOURCE_WHALE: 'Whales',
  RESOURCE_FUR: 'Furs',
  RESOURCE_DYE: 'Dyes',
  RESOURCE_ARTIFACTS: 'Antiquity Site',
  RESOURCE_HIDDEN_ARTIFACTS: 'Hidden Antiquity Site',
};

const IMPROVEMENT_LABEL_FIXUPS = {
  IMPROVEMENT_GOODY_HUT: 'Ancient Ruins',
  IMPROVEMENT_LUMBERMILL: 'Lumber Mill',
  IMPROVEMENT_WELL: 'Oil Well',
  IMPROVEMENT_BARBARIAN_CAMP: 'Encampment',
};

/** Religions: the game shows two under other names than their Type's words. */
const RELIGION_LABEL_FIXUPS = {
  RELIGION_CHRISTIANITY: 'Catholicism',
  RELIGION_ORTHODOXY: 'Eastern Orthodoxy',
};

/** City focuses of the World Congress's projects, by the names the game shows. */
const PROCESS_LABEL_FIXUPS = {
  PROCESS_WORLD_FAIR: 'World\u2019s Fair',
  PROCESS_WORLD_GAMES: 'International Games',
};

const CITY_STATE_LABEL_FIXUPS = {
  MINOR_CIV_MBANZA_KONGO: "M'banza-Kongo",
};

/** Natural wonders: the type names are short tags, not the names the map shows. */
const FEATURE_LABEL_FIXUPS = {
  FEATURE_CRATER: 'Barringer Crater',
  FEATURE_FUJI: 'Mt. Fuji',
  FEATURE_MESA: 'Grand Mesa',
  FEATURE_REEF: 'Great Barrier Reef',
  FEATURE_VOLCANO: 'Krakatoa',
  FEATURE_GIBRALTAR: 'Rock of Gibraltar',
  FEATURE_GEYSER: 'Old Faithful',
  FEATURE_FOUNTAIN_YOUTH: 'Fountain of Youth',
  FEATURE_POTOSI: 'Cerro de Potosi',
  FEATURE_MT_SINAI: 'Mt. Sinai',
  FEATURE_MT_KAILASH: 'Mt. Kailash',
  FEATURE_KILIMANJARO: 'Mt. Kilimanjaro',
  FEATURE_SOLOMONS_MINES: "King Solomon's Mines",
};

/** Civilization names: some type names use the adjective (MONGOL) where the game shows the name. */
const CIVILIZATION_LABEL_FIXUPS = {
  CIVILIZATION_AZTEC: 'Aztecs',
  CIVILIZATION_MONGOL: 'Mongolia',
  CIVILIZATION_OTTOMAN: 'Ottomans',
  CIVILIZATION_ZULU: 'Zulus',
};

const POLICY_LABEL_FIXUPS = {
  // Shown under another name than their Type's words.
  POLICY_FREE_RELIGION: 'Religious Tolerance',
  POLICY_TRADE_UNIONS: 'Mercenary Army',
  POLICY_CARAVANS: 'Wagon Trains',
  POLICY_ETHICS: 'Cultural Exchange',
  POLICY_OPEN_SOCIETY: 'Avant Garde',
  POLICY_NEW_ORDER: 'Clausewitz\'s Legacy',
  POLICY_FLOURISHING_OF_ARTS: 'Flourishing of the Arts',
  POLICY_ARSENAL_DEMOCRACY: 'Arsenal of Democracy',
  POLICY_ACADEMY_SCIENCES: 'Academy of Sciences',
  POLICY_WORKERS_FACULTIES: "Workers' Faculties",
  POLICY_FIVE_YEAR_PLAN: 'Five-Year Plan',
  POLICY_DICTATORSHIP_PROLETARIAT: 'Dictatorship of the Proletariat',
  POLICY_CULT_PERSONALITY: 'Cult of Personality',
  // One Universal Healthcare policy per ideology, all shown under the same name.
  POLICY_UNIVERSAL_HEALTHCARE_F: 'Universal Healthcare (Freedom)',
  POLICY_UNIVERSAL_HEALTHCARE_O: 'Universal Healthcare (Order)',
  POLICY_UNIVERSAL_HEALTHCARE_A: 'Universal Healthcare (Autocracy)',
};

/** The unique abilities by the names the game shows: their Types describe an effect or an older name (TRAIT_FIGHT_WELL_DAMAGED is Bushido). */
const TRAIT_LABEL_FIXUPS = {
  TRAIT_STRATEGIC_RICHES: 'Siberian Riches',
  TRAIT_OCEAN_MOVEMENT: 'Sun Never Sets',
  TRAIT_CITY_STATE_BONUSES: 'Father Governs Children',
  TRAIT_CITY_STATE_FRIENDSHIP: 'Hellenic League',
  TRAIT_FIGHT_WELL_DAMAGED: 'Bushido',
  TRAIT_CONVERTS_LAND_BARBARIANS: 'Furor Teutonicus',
  TRAIT_CONVERTS_SEA_BARBARIANS: 'Barbary Corsairs',
  TRAIT_IGNORE_TERRAIN_IN_FOREST: 'The Great Warpath',
  TRAIT_CAPITAL_BUILDINGS_CHEAPER: 'The Glory of Rome',
  TRAIT_RIVER_EXPANSION: 'Manifest Destiny',
  TRAIT_CULTURE_FROM_KILLS: 'Sacrificial Captives',
  TRAIT_ENHANCED_CULTURE: 'City of Light',
  TRAIT_LAND_TRADE_GOLD: 'Ships of the Desert',
  TRAIT_WONDER_BUILDER: 'Monument Builders',
  TRAIT_AMPHIB_WARLORD: 'River Warlord',
  TRAIT_ENHANCED_GOLDEN_AGES: 'Achaemenid Legacy',
  TRAIT_TERROR: 'Mongol Terror',
  TRAIT_SEVEN_CITIES: 'Seven Cities of Gold',
  TRAIT_SCHOLARS_JADE_HALL: 'Scholars of the Jade Hall',
  TRAIT_INGENIOUS: 'Ingenuity',
  TRAIT_FAITH_FROM_NATURE: 'Druidic Lore',
  TRAIT_EXTRA_BELIEF: 'Patriarchate of Constantinople',
  TRAIT_DIPLOMACY_GREAT_PEOPLE: 'Nobel Prize',
  TRAIT_RAZE_AND_HORSES: 'Scourge of God',
  TRAIT_ANNEX_CITY_STATE: 'Diplomatic Marriage',
  TRAIT_LUXURY_RETENTION: 'Dutch East India Company',
  TRAIT_LONG_COUNT: 'The Long Count',
  TRAIT_BONUS_AGAINST_TECH: 'Spirit of Adwa',
  TRAIT_SUPER_CITY_STATE: 'Serenissima',
  TRAIT_BUFFALO_HORNS: 'Iklwa',
  TRAIT_SLAYER_OF_TIAMAT: 'Treasures of Nineveh',
  TRAIT_SPICE: 'Spice Islanders',
  TRAIT_EXTRA_TRADE: 'Mare Clausum',
  TRAIT_GATEWAY_AFRICA: 'Gateway to Africa',
};

/** Flavours have no in-game names; the I_ prefix marks the trade-route ones. */
const FLAVOR_LABEL_FIXUPS = {
  FLAVOR_ANTIAIR: 'Anti-Air',
  FLAVOR_I_LAND_TRADE_ROUTE: 'Land Trade Routes',
  FLAVOR_I_SEA_TRADE_ROUTE: 'Sea Trade Routes',
  FLAVOR_I_TRADE_ORIGIN: 'Trade Route Origin',
  FLAVOR_I_TRADE_DESTINATION: 'Trade Route Destination',
};

const BELIEF_LABEL_FIXUPS = {
  BELIEF_SWORD_PLOWSHARES: 'Swords into Plowshares',
  BELIEF_OPEN_SKY: 'God of the Open Sky',
  BELIEF_MESSENGER_GODS: 'Messenger of the Gods',
  BELIEF_FORMAL_LITURGY: 'Religious Idols', // +1 Faith and Culture from Gold and Silver
  BELIEF_GOD_FESTIVALS: 'Goddess of Festivals',
  BELIEF_GODDESS_STRATEGY: 'Goddess of Protection',
  BELIEF_MONUMENT_GODS: 'Monument to the Gods',
  BELIEF_DANCE_AURORA: 'Dance of the Aurora',
  BELIEF_TEARS_OF_GODS: 'Tears of the Gods',
  BELIEF_GOD_KING: 'God-King',
  BELIEF_DEFENDER_FAITH: 'Defender of the Faith',
  BELIEF_ASCETISM: 'Asceticism',
  BELIEF_TO_GLORY_OF_GOD: 'To the Glory of God',
  BELIEF_UNITY_OF_PROPHETS: 'Unity of the Prophets',
  BELIEF_GOD_SEA: 'God of the Sea',
  BELIEF_GOD_WAR: 'God of War',
  BELIEF_GOD_CRAFTSMEN: 'God of Craftsmen',
  BELIEF_GODDESS_LOVE: 'Goddess of Love',
  BELIEF_GODDESS_HUNT: 'Goddess of the Hunt',
  BELIEF_FEED_WORLD: 'Feed the World',
  BELIEF_ONE_WITH_NATURE: 'One with Nature',
};

/** Great Works by the titles the game shows, where the words of their Type are cut short or misspelt; an artifact's with where it is found. */
const GREAT_WORK_LABEL_FIXUPS = {
  GREAT_WORK_KOKIN_WAKASHU: 'Kokin wakashu',
  GREAT_WORK_GIRART_DE_VIENNE: 'Girart de Vienne',
  GREAT_WORK_BARRACK_ROOM_BALLADS: 'Barrack-Room Ballads',
  GREAT_WORK_MESSE_DE_NOSTRE_DAME: 'Messe de Nostre Dame',
  GREAT_WORK_NYMPHES_DES_BOIS: 'Nymphes des bois',
  GREAT_WORK_SPEM_IN_ALIUM: 'Spem In Alium',
  GREAT_WORK_GLORIA_LAUS_ET_HONOR: 'Gloria, Laus et Honor',
  GREAT_WORK_NIGHT_ON_BALD_MOUNTAIN: 'Night on Bald Mountain',
  GREAT_WORK_VARIATIONS_ON_AMERICA: 'Variations on America',
  GREAT_WORK_LADRANG_SRI_DUHITO: 'Ladrang Sri-Duhito',
  GREAT_WORK_REQUIEM_KYRIE: 'Requiem: Kyrie',
  GREAT_WORK_O_MAGNUM_MYSTERIUM: 'O magnum mysterium',
  GREAT_WORK_SAINT_JEROME_IN_HIS_STUDY: 'Saint Jerome in his Study',
  GREAT_WORK_SELF_PORTRAIT: 'Self portrait',
  GREAT_WORK_FIELD_WITH_SHEAFS: 'Field with sheafs',
  GREAT_WORK_OTHER_ERA_ANCIENT_RUIN: 'Figurine (other eras, from an ancient ruin)',
  GREAT_WORK_OTHER_ERA_BARBARIAN_CAMP: 'Belt Buckle (other eras, from a barbarian camp)',
  GREAT_WORK_OTHER_ERA_BATTLE_MELEE_1: 'Bullets (other eras, from a melee battle)',
  GREAT_WORK_OTHER_ERA_BATTLE_MELEE_2: 'Saber (other eras, from a melee battle)',
  GREAT_WORK_OTHER_ERA_BATTLE_RANGED: 'Artillery Shell (other eras, from a ranged battle)',
  GREAT_WORK_OTHER_ERA_RAZED_CITY: 'Earrings (other eras, from a razed city)',
  GREAT_WORK_ANCIENT_ERA_ANCIENT_RUIN: 'Beads (Ancient era, from an ancient ruin)',
  GREAT_WORK_ANCIENT_ERA_BARBARIAN_CAMP: 'Pottery Sherd (Ancient era, from a barbarian camp)',
  GREAT_WORK_ANCIENT_ERA_BATTLE_MELEE_1: 'Axe Head (Ancient era, from a melee battle)',
  GREAT_WORK_ANCIENT_ERA_BATTLE_MELEE_2: 'Shield (Ancient era, from a melee battle)',
  GREAT_WORK_ANCIENT_ERA_BATTLE_RANGED: 'Arrowheads (Ancient era, from a ranged battle)',
  GREAT_WORK_ANCIENT_ERA_RAZED_CITY: 'Mask (Ancient era, from a razed city)',
  GREAT_WORK_CLASSICAL_ERA_ANCIENT_RUIN: 'Amulet (Classical era, from an ancient ruin)',
  GREAT_WORK_CLASSICAL_ERA_BARBARIAN_CAMP: 'Coin (Classical era, from a barbarian camp)',
  GREAT_WORK_CLASSICAL_ERA_BATTLE_MELEE_1: 'Spear Tips (Classical era, from a melee battle)',
  GREAT_WORK_CLASSICAL_ERA_BATTLE_MELEE_2: 'Greaves (Classical era, from a melee battle)',
  GREAT_WORK_CLASSICAL_ERA_BATTLE_RANGED: 'Javelin Tips (Classical era, from a ranged battle)',
  GREAT_WORK_CLASSICAL_ERA_RAZED_CITY: 'Necklace (Classical era, from a razed city)',
  GREAT_WORK_MEDIEVAL_ERA_ANCIENT_RUIN: 'Pendant (Medieval era, from an ancient ruin)',
  GREAT_WORK_MEDIEVAL_ERA_BARBARIAN_CAMP: 'Longship (Medieval era, from a barbarian camp)',
  GREAT_WORK_MEDIEVAL_ERA_BATTLE_MELEE_1: 'Short Sword (Medieval era, from a melee battle)',
  GREAT_WORK_MEDIEVAL_ERA_BATTLE_MELEE_2: 'Breastplate (Medieval era, from a melee battle)',
  GREAT_WORK_MEDIEVAL_ERA_BATTLE_RANGED: 'Crossbow Bolts (Medieval era, from a ranged battle)',
  GREAT_WORK_MEDIEVAL_ERA_RAZED_CITY: 'Chalice (Medieval era, from a razed city)',
  GREAT_WORK_RENAISSANCE_ERA_ANCIENT_RUIN: 'Statue (Renaissance era, from an ancient ruin)',
  GREAT_WORK_RENAISSANCE_ERA_BARBARIAN_CAMP: 'Doubloon (Renaissance era, from a barbarian camp)',
  GREAT_WORK_RENAISSANCE_ERA_BATTLE_MELEE_1: 'Two-Handed Sword (Renaissance era, from a melee battle)',
  GREAT_WORK_RENAISSANCE_ERA_BATTLE_MELEE_2: 'Plate Armor (Renaissance era, from a melee battle)',
  GREAT_WORK_RENAISSANCE_ERA_BATTLE_RANGED: 'Cannonball (Renaissance era, from a ranged battle)',
  GREAT_WORK_RENAISSANCE_ERA_RAZED_CITY: 'Crown (Renaissance era, from a razed city)',
  GREAT_WORK_OEDIPUS: 'Oedipus the King',
  GREAT_WORK_TRUE_STORY: 'A True Story',
  GREAT_WORK_URUBHANGA: 'Urubhanga (The Broken Thigh)',
  GREAT_WORK_ABHIJNANASAKUTALAM: 'Abhijnanasakuntalam (Of Shantukala)',
  GREAT_WORK_CHU_CI: 'Chu Ci (Songs of the South)',
  GREAT_WORK_SHUIHU_ZHUAN: 'Shuihu Zhuan (Water Margin)',
  GREAT_WORK_JIN_PING_MEI: 'Jin Ping Mei (The Plum in the Gold Vase)',
  GREAT_WORK_HONG_LOU_MENG: 'Hong Lou Meng (Dream of the Red Chamber)',
  GREAT_WORK_GENJI_MONOGATARI: 'Genji monogatari (The Tale of Genji)',
  GREAT_WORK_TSUREZUREGUSA: 'Tsurezuregusa (Essays in Idleness)',
  GREAT_WORK_SHINJUTEN_NO_AMIJIMA: 'Shinjuten no Amijima (The Love Suicides of Amijima)',
  GREAT_WORK_UGETSU_MONOGATARI: 'Ugetsu monogatari (Tales of Moonlight and Rain)',
  GREAT_WORK_WAGAHAI_WA_NEKO: 'Wagahai wa neko de aru (I am a Cat)',
  GREAT_WORK_EL_INGENIOSO: 'Don Quixote',
  GREAT_WORK_LA_VIE_DE_GARGANTUA: 'La Vie de Gargantua et de Pantagruel',
  GREAT_WORK_CANDIDE_OU_LOPTIMISME: 'Candide, ou l\'Optimisme',
  GREAT_WORK_LES_TROIS_MOUSQUETAIRES: 'Les Trois Mousquetaires (The Three Musketeers)',
  GREAT_WORK_VIGNT_MILLE_LIEUES: 'Vingt Mille Lieues sous les Mers (Twenty Thousand Leagues Under the Sea)',
  GREAT_WORK_A_LA_RECHERCHE: 'À la recherche du temps perdu (In Search of Lost Time)',
  GREAT_WORK_DIVINA_COMMEDIA: 'Divina Commedia (The Divine Comedy)',
  GREAT_WORK_IL_CANZONIERE: 'Il Canzoniere (Song Book)',
  GREAT_WORK_ORLANDO_FURIOSO: 'Orlando Furioso (The Frenzy of Orlando)',
  GREAT_WORK_DIE_RAUBER: 'Die Rauber (The Robbers)',
  GREAT_WORK_FAUST: 'Faust: Der Tragodie',
  GREAT_WORK_REVIZOR: 'Revizor (The Government Inspector)',
  GREAT_WORK_PRESTIPLENIYE: 'Prestupleniye i Nakazaniye (Crime and Punishment)',
  GREAT_WORK_VOYNA_I_MIR: 'Voyna i Mir (War and Peace)',
  GREAT_WORK_CHAYKA: 'Chayka (The Seagull)',
  GREAT_WORK_NA_DNE: 'Na dne (The Lower Depths)',
  GREAT_WORK_CANTERBURY_TALES: 'The Canterbury Tales',
  GREAT_WORK_LE_MORTE_DARTHUR: 'Le Morte D\'Arthur (The Death of Arthur)',
  GREAT_WORK_ALICES_ADVANTURES: 'Alice\'s Adventures in Wonderland',
  GREAT_WORK_LADY_CHATTERLEYS_LOVER: 'Lady Chatterley\'s Lover',
  GREAT_WORK_THE_SKETCH_BOOK: 'The Sketch Book of Geoffrey Crayon, Gent.',
  GREAT_WORK_THE_RAVEN: 'The Raven and Other Poems',
  GREAT_WORK_TWICE_TOLD_TALE: 'Twice-Told Tales',
  GREAT_WORK_UNCLE_TOMS_CABIN: 'Uncle Tom\'s Cabin',
  GREAT_WORK_ADVENTURES_OF_HUCKLEBERRY: 'Adventures of Huckleberry Finn',
  GREAT_WORK_RED_BADGE_OF_COURAGE: 'The Red Badge of Courage',
  GREAT_WORK_WONDERFUL_WIZARD_OF_OZ: 'The Wonderful Wizard of Oz',
  GREAT_WORK_MISSA_PAPAE_MARCELLI: 'Missa Papae Marcelli: Kyrie',
  GREAT_WORK_BRANDENBERG_CONCERTOS: 'Brandenburg Concertos (Concerto III in G Major)',
  GREAT_WORK_EINE_KLEINE_NACHTMUSIC: 'Eine Kleine Nachtmusik',
  GREAT_WORK_CAPRICE_NO_24: 'Caprice No. 24 in A Minor',
  GREAT_WORK_ETUDE_OP_10: 'Raindrop Prelude',
  GREAT_WORK_DIE_WALKURE: 'Die Walküre',
  GREAT_WORK_LA_FORZA_DEL_DESTINO: 'Pace, pace mio Dio',
  GREAT_WORK_FROM_THE_NEW_WORLD: 'From the New World (Symphone No. 9 in E Minor)',
  GREAT_WORK_DAHA: 'Daha (The Beating of the Waves)',
  GREAT_WORK_CATHEDRALE_ENGLOUTIE: 'La Cathedrale Engloutie ("The Sunken Cathedral")',
  GREAT_WORK_LAU_DUANG_DUEN: 'Lao Duang Duen',
  GREAT_WORK_ELECTRIC_COUNTERPOINT: 'Electric Counterpoint III Fast',
  GREAT_WORK_MORNING_STAR: 'Song For The Morning Star',
  GREAT_WORK_SYMPHONY_NO_1: 'Symphony No. 1',
  GREAT_WORK_AVE_MARIS: 'Ave Maris Stella',
  GREAT_WORK_SALVE_REGINA_A_4: 'Salve Regina (for four voices)',
  GREAT_WORK_POICHE_LAVIDA: 'Poiche l\'avida sete',
  GREAT_WORK_SYMPHONE_NO_93: 'Symphony No. 93',
  GREAT_WORK_HUNGARIAN_RHAPSODY: 'Hungarian Rhapsody No. 2',
  GREAT_WORK_DAS_VERLASSENE: 'Das Verlassene Mägdlein',
  GREAT_WORK_SYMPHONY_NO_5: 'Symphony No. 5',
  GREAT_WORK_SYMPHONY_NO_3: 'Symphony No. 3 "with organ"',
  GREAT_WORK_STRING_QUARTET: 'String Quartet in F',
  GREAT_WORK_YOUNG_PERSONS_GUIDE: 'Young Person\'s Guide to the Orchestra',
  GREAT_WORK_GIRL_WITH_PEARL_EARRING: 'Girl with a Pearl Earring',
  GREAT_WORK_LES_DEMOISELLES: 'Les Demoiselles d\'Avignon',
  GREAT_WORK_LUNCHEON: 'Luncheon of the Boating Party',
  GREAT_WORK_SUNDAY_AFTERNOON: 'Sunday Afternoon on the Island of La Grande-Jatte',
  GREAT_WORK_BINDO_ALTOVITI: 'Portrait of Bindo Altoviti',
  GREAT_WORK_SAINT_GEORGE_DRAGON: 'Saint George and the Dragon',
  GREAT_WORK_WASHINGTON_CROSSING: 'Washington Crossing the Delaware',
  GREAT_WORK_ARRANGEMENT_IN_GREY: 'Arrangement in Grey and Black: Portrait of the Artist\'s Mother',
  GREAT_WORK_BREEZING_UP: 'Breezing Up (A Fair Wind)',
  GREAT_WORK_A_THOUSAND_LI: 'A Thousand Li of Rivers and Mountains',
  GREAT_WORK_DWELLING_IN_THE_FUCHUN: 'Dwelling in the Fuchun Mountains',
  GREAT_WORK_ALONG_THE_RIVER: 'Along the River During Qingming Festival',
  GREAT_WORK_LEAF_2: 'Leaf 2 (Paintings of Ladies)',
  GREAT_WORK_EMPEROR_TAIZONG: 'Emperor Taizong Receiving the Tibetan Envoy',
  GREAT_WORK_SPRING_MORNING: 'Spring Morning in the Han Palace',
  GREAT_WORK_THE_GREAT_WAVE: 'Under the Wave off Kanagawa (the Great Wave)',
  GREAT_WORK_EVENING_SHOWER: 'Evening Shower at Atake and the Great Bridge',
  GREAT_WORK_L_ABSINTHE: 'L\'Absinthe',
  GREAT_WORK_A_BAR_AT_THE_FOLIES: 'A Bar at the Folies-Bergère',
  GREAT_WORK_BALL_AT_THE_MOULIN: 'Ball at the Moulin Rouge',
  GREAT_WORK_THE_KISS: 'The Kiss (Der Kuß)',
  GREAT_WORK_SRI_SHANMUKAHA: 'Sri Shanmukaha Subramania Swami',
  GREAT_WORK_DAUD_RECEIVES_A_ROBE: 'Da\'ud Receives a Robe of Honor from Mun\'im Khan',
  GREAT_WORK_THE_ASCENT_OF_MUHAMMAD: 'The Ascent of Muhammad to Heaven',
  GREAT_WORK_PARTHENON_FRIEZE: 'Phidias Showing the Frieze of the Parthenon to his Friends (Lawrence Alma-Tadema)',
  GREAT_WORK_RUE_DE_PARIS: 'Paris Street; Rainy Day',
  GREAT_WORK_NIGHT_WATCH: 'The Night Watch',
  GREAT_WORK_ETIENNE_CHEVALIER: 'Etienne Chevalier with St. Stephen',
  GREAT_WORK_SAINT_FRANCIS: 'Saint Francis in Meditation',
  GREAT_WORK_JANE_GREY: 'The Execution of Lady Jane Grey',
  GREAT_WORK_WANDERER: 'The Wanderer Above the Sea of Fog',
  GREAT_WORK_BABEL: 'Tower of Babel',
  GREAT_WORK_YOUNG_LADY: 'Portrait of a Young Girl',
  GREAT_WORK_KINDRED: 'Kindred Spirits',
  GREAT_WORK_BLUE_BOY: 'The Blue Boy',
  GREAT_WORK_SECOND_OF_MAY: 'The Third of May 1808',
  GREAT_WORK_LAST_CART: 'The Last Cartridges',
  GREAT_WORK_APPRECIATING_LOTUSES: 'Zhou Maoshu Appreciating Lotuses',
  GREAT_WORK_EQUESTRIAN_PORTRAIT: 'Equestrian Portrait of Charles V',
  GREAT_WORK_THE_ARMADA: 'The Armada Portrait of Elizabeth I',
  GREAT_WORK_FRANCIS_I: 'Francis I of France',
  GREAT_WORK_LAST_SUPPER: 'The Last Supper',
  GREAT_WORK_PORTRAIT_OF_A_MAN: 'Portrait of a Man in a Turban',
  GREAT_WORK_FRONT_OF_THE_MIRROR: 'Naked Young Woman in Front of the Mirror',
  GREAT_WORK_ADORATION: 'Adoration of the Magi',
  GREAT_WORK_RUBENS_AND_ISABELLA: 'Rubens and Isabella Brant in the Honeysuckle Bower',
  GREAT_WORK_CHILDS_BATH: 'The Child\'s Bath',
  GREAT_WORK_GIANT_MAGNOLIAS: 'Giant Magnolias on a Blue Velvet Cloth',
  GREAT_WORK_SAINT_GEORGE_KILLING: 'Saint George Killing the Dragon',
  GREAT_WORK_JACQUES_AND_BERTHE: 'Jacques and Berthe Lipchitz',
  GREAT_WORK_DASH_FOR_TIMBER: 'A Dash for the Timber',
  GREAT_WORK_GEORGE_WASHINGTON_PORTRAIT: 'George Washington (Landsdowne portrait)',
  GREAT_WORK_ATTACK_ON_BEIJING: 'An attack on Beijing Castle during the Boxer Rebellion',
  GREAT_WORK_SUMO_WRESTLER: 'Sumo Wrestler Somagahana Fuchiemon',
  GREAT_WORK_ROSETTA: 'Rosetta Stone',
  GREAT_WORK_MAWANGDUI: 'Mawangdui Silk Texts',
  GREAT_WORK_DEAD_SEA: 'Dead Sea Scrolls',
  GREAT_WORK_GILGAMESH: 'Epic of Gilgamesh',
  GREAT_WORK_LINEAR_B: 'Linear B Shards',
  GREAT_WORK_PAPYRUS_ANI: 'Papyrus of Ani',
  GREAT_WORK_RUNESTONE: 'Roak Runestone',
  GREAT_WORK_HAMMURABI: 'Code of Hammurabi',
  GREAT_WORK_BAKHSHALI: 'Bakshali Manuscript',
  GREAT_WORK_KELLS: 'Book of Kells',
  GREAT_WORK_KEDUKAN_BUKRIT: 'Kedukan Bukit Stone',
  GREAT_WORK_TIGER_IN_TROPICAL_STORM: 'Tiger in a Tropical Storm (Surprised!)',
  GREAT_WORK_CEREMONIAL_SITTING: 'Ceremonial Sitting of the State Council on 7 May 1901',
  GREAT_WORK_RUSSIAN_TSAR: 'Russian tsar in XVI',
  GREAT_WORK_CRUCIFIXION_OF_SAINT_PETER: 'The Crucifixion of Saint Peter',
  GREAT_WORK_LANDSCAPE_WITH_ANT_BEAR: 'Landscape with an Ant Bear',
  GREAT_WORK_DUTCH_MEN_O_WAR: 'Dutch men-o\'-war and other shipping in a calm',
  GREAT_WORK_HARBOR_IN_BALAKLAVA: 'Embarkation of sick persons at the harbor in Balaklava',
  GREAT_WORK_PEACEMAKERS: 'The Peacemakers',
  GREAT_WORK_PORTRAIT_OF_CHITASEI: 'Portrait of Chitasei Go Yo',
  GREAT_WORK_PORTRAIT_OF_LOUIS: 'Portrait of Louis François Roubiliac',
  GREAT_WORK_PORTRAIT_OF_NASSER: 'Portrait of Nasser al-Din Shah Qajar',
  GREAT_WORK_THE_KISS_ALT: 'The Kiss',
  GREAT_WORK_MEXICAN_EXPEDITION: 'Scene from the Mexican Expedition in 1838',
  GREAT_WORK_LAST_DAY_OF_POMPEII: 'The Last Day of Pompeii',
};

const HANDICAP_LABEL_FIXUPS = {
  HANDICAP_AI_DEFAULT: 'AI Default',
};

/* ------------------------------------------------------------------ */
/* Load and join                                                       */

const technologies = readTable('Technologies');
const eras = readTable('Eras');
const civilizations = readTable('Civilizations');
const civLeaders = readTable('Civilization_Leaders');
const units = readTable('Units');
const unitClasses = readTable('UnitClasses');
const unitOverrides = readTable('Civilization_UnitClassOverrides');
const buildings = readTable('Buildings');
const buildingClasses = readTable('BuildingClasses');
const buildingOverrides = readTable('Civilization_BuildingClassOverrides');
const promotions = readTable('UnitPromotions');
const playerColors = readTable('PlayerColors');
const colors = readTable('Colors');
const policies = readTable('Policies');
const beliefs = readTable('Beliefs');
const resources = readTable('Resources');
const improvements = readTable('Improvements');
const features = readTable('Features');
const flavors = readTable('Flavors');
const religions = readTable('Religions');
const traits = readTable('Traits');
const leaderTraits = readTable('Leader_Traits');
const gameSpeeds = readTable('GameSpeeds');
const handicaps = readTable('HandicapInfos');
const defines = readTable('Defines');

/** Column headers per table, for validating user-supplied column overrides. */
function tableColumns(name) {
  return readCsv(`${name}.csv`)[0].filter((c) => c !== '');
}
const TWEAKABLE_TABLES = [
  'Units', 'Buildings', 'Technologies', 'UnitPromotions', 'Policies', 'Beliefs',
  'Resources', 'Improvements', 'Traits', 'Leaders', 'Eras', 'GameSpeeds', 'HandicapInfos', 'Builds',
  'Terrains', 'Features', 'Specialists', 'Projects', 'PolicyBranchTypes', 'MinorCivilizations',
  // A new Great Work's and a new religion's own rows.
  'GreatWorks', 'Religions',
  // The road and railroad (changed, never new) and the city focuses (docs/reference/game-code/religions-great-works-routes.md).
  'Routes', 'Processes',
  // An encyclopedia page, new or the game's; the end-of-game ranks.
  'Concepts', 'HistoricRankings', 'Commands', 'InterfaceModes', 'Controls', 'ReplayDataSets',
  'UnitCombatInfos', 'GoodyHuts', 'Natural_Wonder_Placement',
  // Victories, victory-point awards and the World Congress (docs/reference/game-code/ruins-victories-congress.md).
  'Victories', 'SmallAwards', 'Resolutions', 'LeagueSpecialSessions', 'LeagueNames', 'LeagueProjects', 'LeagueProjectRewards',
  // The rules the game sets after loading, keyed by name.
  'PostDefines',
  // How the computer players behave (changes to the game's rows; a leaning is an economic or
  // military strategy of this mod's own).
  'AIEconomicStrategies', 'AIMilitaryStrategies', 'AICityStrategies', 'AIGrandStrategies', 'CitySpecializations', 'TacticalMoves',
  'MultiUnitFormations', 'SpecialUnits',
  'MovementRates', 'FakeFeatures',
  // Left-out tables (docs/reference/game-code/other-settings.md): a Great Work slot's, a kind of city-state's
  // and an influence level's pictures and words (changed, never new), and a new flavor (its name only).
  'GreatWorkSlots', 'MinorCivTraits', 'MinorCivTraits_Status', 'Flavors',
];
// Not Civilizations: its column list would offer every column (Playable included) in a new civilization's "Other
// settings"; a change to a game civilization lists the columns it may set itself (tweaks.ts).
const tableColumnLists = Object.fromEntries(TWEAKABLE_TABLES.map((t) => [t, tableColumns(t)]));

const techByType = new Map(technologies.map((t) => [t.Type, t]));
const eraOrder = new Map(eras.map((e, i) => [e.Type, i]));

/** Expansion/DLC PackageIDs from Civilizations.PackageID (hyphen-less GUIDs). */
const PACKAGE_LABELS = {
  '0E3751A1F8404E1B9706519BF484E59D': 'Gods & Kings expansion',
  '6DA0763641234018B6436575B4EC336B': 'Brave New World expansion',
  '293C1EE3117644F6AC1F59663826DE74': 'Mongolia DLC',
  B685D5DE7CCA4E7581B42F60754E6330: 'Spain & Inca DLC',
  ECF7C605BA114CAC8D80D71306AAC471: 'Polynesia DLC',
  B3030D39C0D84BC791B17AD1CAF585AB: 'Denmark DLC',
  '112C22B2530842B6B734171CCAB3037B': 'Korea DLC',
  '7459BA32576444AE8E9501AD0E0EFD48': 'Babylon DLC',
};

const civByType = new Map(civilizations.map((c) => [c.Type, c]));
const GK = 'Gods & Kings expansion';
const BNW = 'Brave New World expansion';
/** Content of Gods & Kings that Brave New World ships too: either expansion has it. */
const GK_OR_BNW = 'Gods & Kings or Brave New World expansion';

/**
 * Which packages define each Type the base game does not, read from the game's own files
 * (docs/reference/civ5db/PackageTypes.tsv, tools/extract-civ5-packages.mjs). Brave New World defines again much of what
 * Gods & Kings and the packs added (its *_Inherited_Expansion2.xml: the Great Admiral, every pantheon, Ethiopia, the
 * Statue of Zeus), so a Type several packages define needs any one of them.
 */
const PACKAGE_TYPES = new Map(
  readFileSync(join(dbDir, 'PackageTypes.tsv'), 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const [type, pkgs] = l.split('\t');
      return [type, pkgs.split('|')];
    })
);
const PACKAGE_ORDER = [GK, BNW, 'Mongolia DLC', 'Spain & Inca DLC', 'Polynesia DLC', 'Denmark DLC', 'Korea DLC', 'Babylon DLC', 'Wonders of the Ancient World DLC'];

/** The words for the packages that define a Type, or null for the base game's (src/core/schema/packages.ts reads them back). */
function packageLabelOf(type) {
  const pkgs = PACKAGE_TYPES.get(type);
  if (!pkgs) return null;
  for (const p of pkgs) if (!PACKAGE_ORDER.includes(p)) throw new Error(`${type}: unknown package ${p}`);
  if (pkgs.length === 1) return pkgs[0];
  if (pkgs.length === 2 && pkgs.includes(GK) && pkgs.includes(BNW)) return GK_OR_BNW;
  return [...pkgs].sort((a, b) => PACKAGE_ORDER.indexOf(a) - PACKAGE_ORDER.indexOf(b)).join(' or ');
}

/** A civilization's package by its PackageID, as the catalogues said before the game's files were read. */
function packageIdLabel(civType) {
  const pkg = civByType.get(civType)?.PackageID ?? '';
  if (!pkg) return null;
  if (!PACKAGE_LABELS[pkg]) throw new Error(`${civType}: unrecognized package ${pkg}`);
  return PACKAGE_LABELS[pkg];
}

/**
 * Every requiresPackage label that the game's files changed from what the catalogues said before (a civilization's
 * PackageID, else an item's icon atlas or its civilization's, with Gods & Kings' shared content counted as "Gods &
 * Kings or Brave New World"): `TYPE\told\tnew`. Pinned in docs/reference/civ5db/PackageLabelChanges.tsv, by hand: a
 * new difference fails the tool, generating and --check alike, so a game update or an extraction slip is seen.
 */
const LABEL_CHANGES = [];
function labelFromFiles(type, old) {
  const now = packageLabelOf(type);
  if ((old ?? null) !== now) LABEL_CHANGES.push(`${type}\t${old ?? 'base game'}\t${now ?? 'base game'}`);
  return now;
}

function packageOf(civType) {
  return labelFromFiles(civType, packageIdLabel(civType));
}

/**
 * Shared (non-civ-specific) expansion/DLC content carries no PackageID, but
 * its icon atlas reveals which package the row ships with: every package
 * registers its own atlases. Mapped by hand from the distinct IconAtlas
 * values in Units.csv and Buildings.csv; the generator throws on a value missing
 * here so a future export can't silently mislabel content as base-game.
 * Note NEW_BLDG_ATLAS*_DLC: despite the name, Aqueduct/Stone Works/Circus
 * Maximus were added to the base game by a free patch — they exist for
 * everyone.
 */
const ATLAS_PACKAGES = {
  UNIT_ATLAS_1: null,
  UNIT_ATLAS_2: null,
  BW_ATLAS_1: null,
  BW_ATLAS_2: null,
  NEW_BLDG_ATLAS_DLC: null,
  NEW_BLDG_ATLAS2_DLC: null,
  EXPANSION_UNIT_ATLAS_1: 'Gods & Kings expansion',
  EXPANSION_BW_ATLAS_1: 'Gods & Kings expansion',
  EXPANSION_BW_ATLAS_2: 'Gods & Kings expansion',
  EXPANSION_BW_ATLAS_3: 'Gods & Kings expansion',
  EXPANSION2_UNIT_ATLAS: 'Brave New World expansion',
  EXPANSION2_BUILDING_ATLAS: 'Brave New World expansion',
  EXPANSION2_BUILDING_ATLAS2: 'Brave New World expansion',
  EXPANSION2_WONDER_ATLAS: 'Brave New World expansion',
  EXPANSION2PATCH_BUILDING_ATLAS: 'Brave New World expansion',
  WONDERS_DLC_ATLAS: 'Wonders of the Ancient World DLC',
  DLC02_UNIT_ATLAS: 'Spain & Inca DLC',
  GENGHIS_UNIT_ATLAS: 'Mongolia DLC',
  HARALD_UNIT_ATLAS: 'Denmark DLC',
  KAMEHAMEHA_UNIT_ATLAS: 'Polynesia DLC',
  NEB_UNIT_ATLAS: 'Babylon DLC',
  NEB_BW_ATLAS: 'Babylon DLC',
  SEJONG_UNIT_ATLAS: 'Korea DLC',
  // Improvements (Improvements.IconAtlas).
  TERRAIN_ATLAS: null,
  NW_ATLAS: null,
  EXPANSION_TERRAIN_ATLAS: 'Gods & Kings expansion',
  TERRAIN_IMPROVEMENT_ICON_ATLAS_EXP2: 'Brave New World expansion',
  DLC02_TERRAIN_ATLAS: 'Spain & Inca DLC',
  DLC03_TERRAIN_ATLAS: 'Polynesia DLC',
};

/**
 * Resolves an item's owning package: the unique-owner civ's PackageID where
 * there is one, the icon atlas otherwise — and when both speak, they must
 * agree.
 */
function packageOfItem(type, uniqueToCiv, iconAtlas) {
  if (!(iconAtlas in ATLAS_PACKAGES)) throw new Error(`${type}: IconAtlas ${iconAtlas} missing from ATLAS_PACKAGES`);
  const fromAtlas = ATLAS_PACKAGES[iconAtlas];
  const oldCiv = uniqueToCiv ? packageIdLabel(uniqueToCiv) : null;
  // What the catalogues said before (PackageID, else the atlas, Gods & Kings' shared content as either expansion's).
  const old = oldCiv ?? (fromAtlas === GK ? GK_OR_BNW : fromAtlas);
  // The game's files say which packages define it (PACKAGE_TYPES), and they win: an atlas only says where its icon is.
  const now = labelFromFiles(type, old);
  // A pack's or expansion's civilization and its own items come in the same packages: anything else is an extraction
  // slip. (A base civilization's unique may come later, as Germany's Hanse with Brave New World.)
  const civNow = uniqueToCiv ? packageLabelOf(uniqueToCiv) : null;
  if (civNow && civNow !== now) throw new Error(`${type}: unique to ${uniqueToCiv} (${civNow ?? 'base game'}), but the game's files say ${now ?? 'base game'}`);
  return now;
}

function eraOfTech(techType) {
  if (!techType) return null; // no prereq tech = available from the start
  const tech = techByType.get(techType);
  if (!tech) throw new Error(`unknown PrereqTech ${techType}`);
  return tech.Era;
}

// Unique-replacement maps: only overrides naming an actual item count
// (empty UnitType/BuildingType rows mean "this civ lacks the class").
// Barbarian/minor-civ-only items are dropped from the catalogs entirely;
// they never exist for players.
const unitOwner = new Map(); // UNIT_X -> CIVILIZATION_Y (major civs only)
const playerExcluded = new Set(); // owned only by barbarians/minor civs
for (const o of unitOverrides) {
  if (!o.UnitType) continue;
  if (o.CivilizationType === 'CIVILIZATION_BARBARIAN' || o.CivilizationType === 'CIVILIZATION_MINOR') {
    if (!unitOwner.has(o.UnitType)) playerExcluded.add(o.UnitType);
  } else {
    unitOwner.set(o.UnitType, o.CivilizationType);
    playerExcluded.delete(o.UnitType);
  }
}
const buildingOwner = new Map();
for (const o of buildingOverrides) {
  if (!o.BuildingType) continue;
  if (o.CivilizationType === 'CIVILIZATION_BARBARIAN' || o.CivilizationType === 'CIVILIZATION_MINOR') {
    if (!buildingOwner.has(o.BuildingType)) playerExcluded.add(o.BuildingType);
  } else {
    buildingOwner.set(o.BuildingType, o.CivilizationType);
    playerExcluded.delete(o.BuildingType);
  }
}

const unitClassDefault = new Map(unitClasses.map((c) => [c.Type, c.DefaultUnit]));
const buildingClassByType = new Map(buildingClasses.map((c) => [c.Type, c]));

function unitLabel(type, isUnique) {
  if (UNIT_LABEL_FIXUPS[type]) return UNIT_LABEL_FIXUPS[type];
  let body = type.slice('UNIT_'.length);
  if (isUnique) {
    const first = body.split('_', 1)[0];
    if (CIV_ADJECTIVE_TOKENS.has(first) && body.length > first.length) body = body.slice(first.length + 1);
  }
  return humanize(`UNIT_${body}`, 'UNIT_');
}

const dbUnits = units
  .filter((u) => !playerExcluded.has(u.Type))
  .map((u) => {
    const uniqueToCiv = unitOwner.get(u.Type) ?? null;
    const defaultOfClass = unitClassDefault.get(u.Class) ?? '';
    return {
      type: u.Type,
      label: unitLabel(u.Type, uniqueToCiv !== null),
      era: eraOfTech(u.PrereqTech),
      combat: num(u.Combat),
      rangedCombat: num(u.RangedCombat),
      moves: num(u.Moves),
      cost: num(u.Cost),
      domain: u.Domain,
      greatPerson: u.Special === 'SPECIALUNIT_PEOPLE',
      spaceshipPart: u.SpaceshipProject !== '',
      uniqueToCiv,
      replaces: uniqueToCiv && defaultOfClass && defaultOfClass !== u.Type ? defaultOfClass : null,
      requiresPackage: packageOfItem(u.Type, uniqueToCiv, u.IconAtlas),
    };
  });

const dbBuildings = buildings
  .filter((b) => !playerExcluded.has(b.Type))
  .map((b) => {
    const cls = buildingClassByType.get(b.BuildingClass);
    if (!cls) throw new Error(`${b.Type}: unknown BuildingClass ${b.BuildingClass}`);
    const uniqueToCiv = buildingOwner.get(b.Type) ?? null;
    return {
      type: b.Type,
      label: BUILDING_LABEL_FIXUPS[b.Type] ?? humanize(b.Type, 'BUILDING_'),
      era: eraOfTech(b.PrereqTech),
      cost: num(b.Cost),
      goldMaintenance: num(b.GoldMaintenance),
      kind: num(cls.MaxGlobalInstances) === 1 ? 'worldWonder' : num(cls.MaxPlayerInstances) === 1 ? 'nationalWonder' : 'building',
      uniqueToCiv,
      replaces: uniqueToCiv && cls.DefaultBuilding && cls.DefaultBuilding !== b.Type ? cls.DefaultBuilding : null,
      requiresPackage: packageOfItem(b.Type, uniqueToCiv, b.IconAtlas),
    };
  });

const byEraThenLabel = (a, b) =>
  (a.era ? eraOrder.get(a.era) : -1) - (b.era ? eraOrder.get(b.era) : -1) || a.label.localeCompare(b.label, 'en');
dbUnits.sort(byEraThenLabel);
dbBuildings.sort(byEraThenLabel);

const dbPromotions = promotions
  .map((p) => ({ type: p.Type, // In the spelling of the app's own words (civ5data.ts britishSpelling), as every other list says it.
    label: (PROMOTION_LABEL_FIXUPS[p.Type] ?? humanize(p.Type, 'PROMOTION_')).replace(/Defense/g, 'Defence') }))
  .sort((a, b) => a.label.localeCompare(b.label, 'en'));

const dbTechnologies = technologies.map((t) => ({
  type: t.Type,
  era: t.Era,
  cost: num(t.Cost),
  gridX: num(t.GridX),
  gridY: num(t.GridY),
}));

// Civilizations: playable majors with their leader, default colors (resolved
// to 0-255 RGB through PlayerColors -> Colors) and owning package.
const leaderOf = new Map(civLeaders.map((l) => [l.CivilizationType, l.LeaderheadType]));
const playerColorByType = new Map(playerColors.map((p) => [p.Type, p]));
const colorByType = new Map(colors.map((c) => [c.Type, c]));

function rgb(colorType) {
  const c = colorByType.get(colorType);
  if (!c) throw new Error(`unknown color ${colorType}`);
  const channel = (v) => Math.round(Number(v) * 255);
  return { r: channel(c.Red), g: channel(c.Green), b: channel(c.Blue) };
}

const dbCivilizations = civilizations
  .filter((c) => c.Playable === '1')
  .map((c) => {
    const pc = playerColorByType.get(c.DefaultPlayerColor);
    if (!pc) throw new Error(`${c.Type}: unknown DefaultPlayerColor ${c.DefaultPlayerColor}`);
    return {
      type: c.Type,
      leader: leaderOf.get(c.Type) ?? '',
      label: CIVILIZATION_LABEL_FIXUPS[c.Type] ?? humanize(c.Type, 'CIVILIZATION_'),
      primaryColor: rgb(pc.PrimaryColor),
      secondaryColor: rgb(pc.SecondaryColor),
      requiresPackage: packageOf(c.Type),
    };
  })
  .sort((a, b) => a.label.localeCompare(b.label, 'en'));

// Policies: branch openers and finishers carry no PolicyBranchType; everything
// else belongs to a branch. Order preserved from the database (branch order).
const dbPolicies = policies.map((p) => ({
  type: p.Type,
  label: POLICY_LABEL_FIXUPS[p.Type] ?? humanize(p.Type, 'POLICY_'),
  branch: p.PolicyBranchType || null,
}));
const dbPolicyBranches = readTable('PolicyBranchTypes').map((b) => ({
  type: b.Type,
  label: humanize(b.Type, 'POLICY_BRANCH_'),
}));

function beliefCategory(b) {
  if (b.Pantheon === '1') return 'pantheon';
  if (b.Founder === '1') return 'founder';
  if (b.Follower === '1') return 'follower';
  if (b.Enhancer === '1') return 'enhancer';
  if (b.Reformation === '1') return 'reformation';
  throw new Error(`${b.Type}: belief belongs to no category`);
}
const dbBeliefs = beliefs.map((b) => ({
  type: b.Type,
  label: BELIEF_LABEL_FIXUPS[b.Type] ?? humanize(b.Type, 'BELIEF_'),
  category: beliefCategory(b),
  // Religion arrived with Gods & Kings, and Brave New World ships its beliefs too (its own CIV5Beliefs.xml);
  // Reformation beliefs only with Brave New World.
  requiresPackage: labelFromFiles(b.Type, b.Reformation === '1' ? BNW : GK_OR_BNW),
}));

const RESOURCE_CLASSES = {
  RESOURCECLASS_BONUS: 'bonus',
  RESOURCECLASS_LUXURY: 'luxury',
  RESOURCECLASS_RUSH: 'strategic',
  RESOURCECLASS_MODERN: 'strategic',
  RESOURCECLASS_ARTIFACTS: 'artifacts',
};
const dbResources = resources.map((r) => {
  if (!(r.ResourceClassType in RESOURCE_CLASSES)) throw new Error(`${r.Type}: unknown resource class ${r.ResourceClassType}`);
  return {
    type: r.Type,
    label: RESOURCE_LABEL_FIXUPS[r.Type] ?? humanize(r.Type, 'RESOURCE_'),
    kind: RESOURCE_CLASSES[r.ResourceClassType],
    happiness: num(r.Happiness),
  };
});

const dbImprovements = improvements.map((i) => ({
  type: i.Type,
  label: IMPROVEMENT_LABEL_FIXUPS[i.Type] ?? humanize(i.Type, 'IMPROVEMENT_'),
  requiresPackage: packageOfItem(i.Type, i.CivilizationType || null, i.IconAtlas),
}));

// Terrain features (Forest, Jungle, Oasis, Atoll, …) plus the map's Natural
// Wonders, both of which live in the Features table. Used by the civ unique
// ability's per-feature yields (Trait_UnimprovedFeatureYieldChanges). The
// naturalWonder flag lets the editor group the everyday features apart from the
// one-of-a-kind wonders.
const dbFeatures = features.map((f) => ({
  type: f.Type,
  label: FEATURE_LABEL_FIXUPS[f.Type] ?? humanize(f.Type, 'FEATURE_'),
  naturalWonder: f.NaturalWonder === '1',
}));

// AI strategy flavor types (Leader_Flavors weights the leader's playstyle:
// offense, science, culture, expansion, …). Used by the leader-personality
// editor.
const dbFlavors = flavors.map((f) => ({
  type: f.Type,
  label: FLAVOR_LABEL_FIXUPS[f.Type] ?? humanize(f.Type, 'FLAVOR_'),
}));

// Foundable religions (Civilization_Religions sets a civ's AI religion
// preference). The pantheon "religion" is not foundable, so it is dropped.
const dbReligions = religions
  .filter((r) => r.Type !== 'RELIGION_PANTHEON')
  .map((r) => ({ type: r.Type, label: RELIGION_LABEL_FIXUPS[r.Type] ?? humanize(r.Type, 'RELIGION_') }));

// Traits (civ unique abilities), labelled with the civ that owns them via
// Leader_Traits -> Civilization_Leaders. Traits no playable civ uses (none in
// the all-DLC export) would be dropped.
const civOfLeader = new Map(civLeaders.map((l) => [l.LeaderheadType, l.CivilizationType]));
const dbTraits = traits
  .map((t) => {
    const leader = leaderTraits.find((lt) => lt.TraitType === t.Type)?.LeaderType ?? null;
    const civ = leader ? (civOfLeader.get(leader) ?? null) : null;
    return civ && civByType.get(civ)?.Playable === '1'
      ? { type: t.Type, label: TRAIT_LABEL_FIXUPS[t.Type] ?? humanize(t.Type, 'TRAIT_'), civ }
      : null;
  })
  .filter(Boolean);

const dbGameSpeeds = gameSpeeds.map((g) => ({ type: g.Type, label: humanize(g.Type, 'GAMESPEED_') }));
const dbHandicaps = handicaps.map((h) => ({
  type: h.Type,
  label: HANDICAP_LABEL_FIXUPS[h.Type] ?? humanize(h.Type, 'HANDICAP_'),
}));

// A fixup naming a type the export lacks (a typo, or a later export renaming a
// row) would silently stop applying, so every fixup key must name a real row.
for (const [fixups, rows] of [
  [UNIT_LABEL_FIXUPS, units], [BUILDING_LABEL_FIXUPS, buildings], [PROMOTION_LABEL_FIXUPS, promotions],
  [RESOURCE_LABEL_FIXUPS, resources], [IMPROVEMENT_LABEL_FIXUPS, improvements], [FEATURE_LABEL_FIXUPS, features],
  [CIVILIZATION_LABEL_FIXUPS, civilizations], [POLICY_LABEL_FIXUPS, policies], [TRAIT_LABEL_FIXUPS, traits],
  [FLAVOR_LABEL_FIXUPS, flavors], [BELIEF_LABEL_FIXUPS, beliefs], [HANDICAP_LABEL_FIXUPS, handicaps],
]) namesRealRows(fixups, rows.map((r) => r.Type));
function namesRealRows(labels, types) {
  const known = new Set(types);
  for (const type of Object.keys(labels)) if (!known.has(type)) throw new Error(`label for ${type}: no such row in the export`);
}

// Global rules: the full Defines table (Name -> Value), current values kept so
// the editor can show what a tweak changes from.
const dbDefines = defines.map((d) => ({ name: d.Name, value: d.Value }));

/* ------------------------------------------------------------------ */
/* Option lists for the Type columns the editors offer as pickers      */
/* Labels are plain words in British spelling.                         */

const UNIT_COMBAT_LABELS = {
  UNITCOMBAT_RECON: 'Scouts',
  UNITCOMBAT_ARCHER: 'Archers',
  UNITCOMBAT_MOUNTED: 'Mounted',
  UNITCOMBAT_MELEE: 'Melee',
  UNITCOMBAT_SIEGE: 'Siege',
  UNITCOMBAT_GUN: 'Gunpowder',
  UNITCOMBAT_ARMOR: 'Armour',
  UNITCOMBAT_HELICOPTER: 'Helicopters',
  UNITCOMBAT_NAVALRANGED: 'Naval ranged',
  UNITCOMBAT_FIGHTER: 'Fighters',
  UNITCOMBAT_BOMBER: 'Bombers',
  UNITCOMBAT_NAVALMELEE: 'Naval melee',
  UNITCOMBAT_SUBMARINE: 'Submarines',
  UNITCOMBAT_CARRIER: 'Carriers',
};
const UNIT_AI_LABELS = {
  UNITAI_UNKNOWN: 'None',
  UNITAI_SETTLE: 'Found cities',
  UNITAI_WORKER: 'Improve land',
  UNITAI_ATTACK: 'Attack',
  UNITAI_CITY_BOMBARD: 'Bombard cities',
  UNITAI_FAST_ATTACK: 'Fast attack',
  UNITAI_DEFENSE: 'Defend',
  UNITAI_COUNTER: 'Counter enemy units',
  UNITAI_RANGED: 'Ranged attack',
  UNITAI_CITY_SPECIAL: 'City special',
  UNITAI_EXPLORE: 'Explore land',
  UNITAI_ARTIST: 'Great Artist',
  UNITAI_SCIENTIST: 'Great Scientist',
  UNITAI_GENERAL: 'Great General',
  UNITAI_MERCHANT: 'Great Merchant',
  UNITAI_ENGINEER: 'Great Engineer',
  UNITAI_ICBM: 'Nuclear missile',
  UNITAI_WORKER_SEA: 'Improve sea tiles',
  UNITAI_ATTACK_SEA: 'Attack at sea',
  UNITAI_RESERVE_SEA: 'Sea reserve',
  UNITAI_ESCORT_SEA: 'Escort at sea',
  UNITAI_EXPLORE_SEA: 'Explore by sea',
  UNITAI_ASSAULT_SEA: 'Bombard from the sea',
  UNITAI_SETTLER_SEA: 'Carry settlers by sea',
  UNITAI_CARRIER_SEA: 'Aircraft carrier',
  UNITAI_MISSILE_CARRIER_SEA: 'Missile carrier',
  UNITAI_PIRATE_SEA: 'Raid at sea',
  UNITAI_ATTACK_AIR: 'Air attack',
  UNITAI_DEFENSE_AIR: 'Air defence',
  UNITAI_CARRIER_AIR: 'Carrier aircraft',
  UNITAI_MISSILE_AIR: 'Missile',
  UNITAI_PARADROP: 'Paradrop',
  UNITAI_SPACESHIP_PART: 'Spaceship part',
  UNITAI_TREASURE: 'Treasure',
  UNITAI_PROPHET: 'Great Prophet',
  UNITAI_MISSIONARY: 'Missionary',
  UNITAI_INQUISITOR: 'Inquisitor',
  UNITAI_ADMIRAL: 'Great Admiral',
  UNITAI_TRADE_UNIT: 'Trade route',
  UNITAI_ARCHAEOLOGIST: 'Archaeologist',
  UNITAI_WRITER: 'Great Writer',
  UNITAI_MUSICIAN: 'Great Musician',
};
const SPECIAL_UNIT_LABELS = {
  SPECIALUNIT_FIGHTER: 'Aircraft',
  SPECIALUNIT_PEOPLE: 'Great People',
  SPECIALUNIT_MISSILE: 'Missiles',
  SPECIALUNIT_STEALTH: 'Stealth aircraft',
};
// The World Congress's rows, by the English names the game gives them
// (DLC/Expansion2/Gameplay/XML/Text/en_US/CIV5GameTextInfos_Leagues_Expansion2.xml).
const RESOLUTION_LABELS = {
  RESOLUTION_DIPLOMATIC_VICTORY: 'World Leader',
  RESOLUTION_CHANGE_LEAGUE_HOST: 'Choose Host',
  RESOLUTION_ALL_CITY_STATES_EMBARGO: 'Embargo City-States',
  RESOLUTION_PLAYER_EMBARGO: 'Embargo',
  RESOLUTION_BAN_LUXURY_HAPPINESS: 'Ban Luxury',
  RESOLUTION_STANDING_ARMY_TAX: 'Standing Army Tax',
  RESOLUTION_MEMBER_DISCOVERED_TECH_DISCOUNT: 'Scholars In Residence',
  RESOLUTION_WORLD_FAIR: 'World\u2019s Fair',
  RESOLUTION_WORLD_GAMES: 'International Games',
  RESOLUTION_INTERNATIONAL_SPACE_STATION: 'International Space Station',
  RESOLUTION_CULTURAL_HERITAGE_SITES: 'Cultural Heritage Sites',
  RESOLUTION_NATURAL_HERITAGE_SITES: 'Natural Heritage Sites',
  RESOLUTION_NUCLEAR_NON_PROLIFERATION: 'Nuclear Non-Proliferation',
  RESOLUTION_WORLD_RELIGION: 'World Religion',
  RESOLUTION_WORLD_IDEOLOGY: 'World Ideology',
  RESOLUTION_ARTS_FUNDING: 'Arts Funding',
  RESOLUTION_SCIENCES_FUNDING: 'Sciences Funding',
  RESOLUTION_HISTORICAL_LANDMARKS: 'Historical Landmarks',
};
const LEAGUE_SESSION_LABELS = {
  LEAGUE_SPECIAL_SESSION_START_WORLD_CONGRESS: 'World Congress Founded',
  LEAGUE_SPECIAL_SESSION_WELCOME_CITY_STATES: 'World Congress Welcomes City-States',
  LEAGUE_SPECIAL_SESSION_LEADERSHIP_COUNCIL: 'World Congress Expands Infrastructure',
  LEAGUE_SPECIAL_SESSION_START_UNITED_NATIONS: 'World Congress Becomes United Nations',
};
const LEAGUE_NAME_LABELS = {
  LEAGUE_NAME_CONGRESS: '1st Congress of (the host\u2019s capital)',
  LEAGUE_NAME_CONFERENCE: '1st (the host\u2019s capital) Conference',
  LEAGUE_NAME_COUNCIL: '1st Council of (the host\u2019s capital)',
};
const LEAGUE_PROJECT_LABELS = {
  LEAGUE_PROJECT_INTERNATIONAL_SPACE_STATION: 'International Space Station',
  LEAGUE_PROJECT_WORLD_FAIR: 'World\u2019s Fair',
  LEAGUE_PROJECT_WORLD_GAMES: 'International Games',
};
const LEAGUE_REWARD_LABELS = {
  LEAGUE_PROJECT_REWARD_ISS_1: 'Constructed Parts (Space Station, first reward)',
  LEAGUE_PROJECT_REWARD_ISS_2: 'Crew On Board (Space Station, second reward)',
  LEAGUE_PROJECT_REWARD_ISS_3: 'Mission Control (Space Station, top reward)',
  LEAGUE_PROJECT_REWARD_WORLD_FAIR_1: 'Exhibitor (World\u2019s Fair, first reward)',
  LEAGUE_PROJECT_REWARD_WORLD_FAIR_2: 'Groundbreaking Invention (World\u2019s Fair, second reward)',
  LEAGUE_PROJECT_REWARD_WORLD_FAIR_3: 'Hosted Fair (World\u2019s Fair, top reward)',
  LEAGUE_PROJECT_REWARD_WORLD_GAMES_1: 'Parade of Nations (International Games, first reward)',
  LEAGUE_PROJECT_REWARD_WORLD_GAMES_2: 'Won Medals (International Games, second reward)',
  LEAGUE_PROJECT_REWARD_WORLD_GAMES_3: 'Hosted Games (International Games, top reward)',
};
const VICTORY_LABELS = {
  VICTORY_TIME: 'Time victory',
  VICTORY_SPACE_RACE: 'Science victory',
  VICTORY_DOMINATION: 'Domination victory',
  VICTORY_CULTURAL: 'Cultural victory',
  VICTORY_DIPLOMATIC: 'Diplomatic victory',
};
const PROJECT_LABELS = {
  PROJECT_SS_COCKPIT: 'Spaceship cockpit',
  PROJECT_SS_STASIS_CHAMBER: 'Spaceship stasis chamber',
  PROJECT_SS_ENGINE: 'Spaceship engine',
  PROJECT_SS_BOOSTER: 'Spaceship booster',
};
const MOVE_RATE_LABELS = {
  BIPED: 'On foot',
  HEAVY_BIPED: 'On foot, heavy',
  QUADRUPED: 'Horse',
  PHANT: 'Elephant',
  WHEELED: 'Wheels',
  ARTILLERY: 'Artillery',
  ROBOT: 'Robot',
  GREAT_PERSON: 'Great Person',
  BOAT: 'Ship',
  WOODEN_BOAT: 'Wooden ship',
  SUB: 'Submarine',
  AIR_REBASE: 'Aircraft',
};
const ART_STYLE_LABELS = { ARTSTYLE_GRECO_ROMAN: 'Greco-Roman' };
for (const [labels, rows, what] of [
  [UNIT_COMBAT_LABELS, readTable('UnitCombatInfos'), 'unit combat'],
  [UNIT_AI_LABELS, readTable('UnitAIInfos'), 'unit AI'],
  [SPECIAL_UNIT_LABELS, readTable('SpecialUnits'), 'special unit'],
]) {
  const types = new Set(rows.map((r) => r.Type));
  for (const type of Object.keys(labels)) if (!types.has(type)) throw new Error(`${what} label for ${type}: no such row in the export`);
  for (const type of types) if (!labels[type]) throw new Error(`${what} ${type} has no label: add one`);
}

const typeLabel = (rows, labels, prefix) => rows.map((r) => ({ type: r.Type, label: labels[r.Type] ?? humanize(r.Type, prefix) }));
for (const [labels, table] of [
  [RESOLUTION_LABELS, 'Resolutions'], [LEAGUE_SESSION_LABELS, 'LeagueSpecialSessions'], [LEAGUE_NAME_LABELS, 'LeagueNames'], [LEAGUE_PROJECT_LABELS, 'LeagueProjects'],
  [LEAGUE_REWARD_LABELS, 'LeagueProjectRewards'], [VICTORY_LABELS, 'Victories'], [PROJECT_LABELS, 'Projects'], [MOVE_RATE_LABELS, 'MovementRates'],
  [GREAT_WORK_LABEL_FIXUPS, 'GreatWorks'], [ART_STYLE_LABELS, 'ArtStyleTypes'], [RELIGION_LABEL_FIXUPS, 'Religions'],
  [PROCESS_LABEL_FIXUPS, 'Processes'], [CITY_STATE_LABEL_FIXUPS, 'MinorCivilizations'],
]) namesRealRows(labels, readTable(table).map((r) => r.Type));
const dbUnitCombats = typeLabel(readTable('UnitCombatInfos'), UNIT_COMBAT_LABELS, 'UNITCOMBAT_');
const dbUnitAis = typeLabel(readTable('UnitAIInfos'), UNIT_AI_LABELS, 'UNITAI_');
// A unit class is named after its default unit (UNITCLASS_WWI_TANK is the Landship);
// a class with none (the Galley's, DefaultUnit NONE) after its own type.
const dbUnitClasses = unitClasses
  .map((c) => ({
    type: c.Type,
    label: c.DefaultUnit && c.DefaultUnit !== 'NONE' ? unitLabel(c.DefaultUnit, false) : humanize(c.Type, 'UNITCLASS_'),
    // Its ID (the game loops classes by ID: an upgrade is the lowest-ID class a unit names, CvUnit.cpp 9017-9039) and
    // its default unit (what a civilization with no unique of the class gets; null for none).
    id: Number(c.ID),
    defaultUnit: c.DefaultUnit && c.DefaultUnit !== 'NONE' ? c.DefaultUnit : null,
  }))
  .sort((a, b) => a.label.localeCompare(b.label, 'en'));
const dbSpecialUnits = typeLabel(readTable('SpecialUnits'), SPECIAL_UNIT_LABELS, 'SPECIALUNIT_');
const dbProjects = typeLabel(readTable('Projects'), PROJECT_LABELS, 'PROJECT_');
// docs/reference/game-code/ruins-victories-congress.md, Parts E and I.
const dbVictories = typeLabel(readTable('Victories'), VICTORY_LABELS, 'VICTORY_');
// A resolution's two decisions: what members vote on and what its proposer picks (the game's names, ResolutionDecisions).
const dbResolutions = readTable('Resolutions').map((r) => ({
  type: r.Type,
  label: RESOLUTION_LABELS[r.Type] ?? humanize(r.Type, 'RESOLUTION_'),
  voter: r.VoterDecision,
  proposer: r.ProposerDecision,
}));
const dbLeagueSessions = readTable('LeagueSpecialSessions').map((r) => ({ type: r.Type, label: LEAGUE_SESSION_LABELS[r.Type] ?? humanize(r.Type, 'LEAGUE_SPECIAL_SESSION_'), era: r.EraTrigger }));
const dbLeagueNames = typeLabel(readTable('LeagueNames'), LEAGUE_NAME_LABELS, 'LEAGUE_NAME_');
const dbLeagueProjects = readTable('LeagueProjects').map((r) => ({ type: r.Type, label: LEAGUE_PROJECT_LABELS[r.Type] ?? humanize(r.Type, 'LEAGUE_PROJECT_'), process: r.Process }));
const dbLeagueRewards = typeLabel(readTable('LeagueProjectRewards'), LEAGUE_REWARD_LABELS, 'LEAGUE_PROJECT_REWARD_');
const dbGreatWorks = readTable('GreatWorks').map((g) => ({
  type: g.Type,
  label: GREAT_WORK_LABEL_FIXUPS[g.Type] ?? humanize(g.Type, 'GREAT_WORK_'),
  kind: humanize(g.GreatWorkClassType, 'GREAT_WORK_'),
  // Found only by digging (ArchaeologyOnly): no Great Person makes it.
  archaeologyOnly: g.ArchaeologyOnly === '1',
}));
// City-states (docs/reference/game-code/city-states.md): each one's name key (its
// Description, ShortDescription and capital's name share it in every base row). Its kind and colour are in the base rows.
const cityStateLabel = (type) => CITY_STATE_LABEL_FIXUPS[type] ?? humanize(type, 'MINOR_CIV_');
const dbCityStates = readTable('MinorCivilizations').map((m) => ({
  type: m.Type,
  label: cityStateLabel(m.Type),
  nameKey: m.ShortDescription,
}));
const dbInvisibles = typeLabel(readTable('InvisibleInfos'), { INVISIBLE_SUBMARINE: 'Submarines' }, 'INVISIBLE_');
const dbRoutes = typeLabel(readTable('Routes'), {}, 'ROUTE_');
// City focuses (Processes): Wealth and Research, and the three World Congress projects' focuses
// (LeagueProjects.Process names them). `league`: a World Congress project's, which a change may edit and no new focus is based on.
const leagueProcesses = new Set(readTable('LeagueProjects').map((p) => p.Process).filter(Boolean));
const dbProcesses = readTable('Processes').map((p) => ({ type: p.Type, label: PROCESS_LABEL_FIXUPS[p.Type] ?? humanize(p.Type, 'PROCESS_'), league: leagueProcesses.has(p.Type) }));
// The rows of the game's fixed lists and setup tables a change offers (never new ones),
// by table. Missions and Automates: only the buttons the unit panel draws (Visible 1) that have words (UnitPanel.lua
// 1523-1531, GameInfoActions); TurnTimers: only TURNTIMER_FAST, the one CvPreGame.cpp 1931 names (not yet confirmed in a game: the engine may set another, G311).
// docs/reference/game-code/setup-lists-and-strategies.md, "What 5CAM offers: fixed lists, map and setup".
/** The game options in plain words (the game's own names are game text, not in this export). */
const GAME_OPTION_LABELS = {
  GAMEOPTION_NO_CITY_RAZING: 'No city razing',
  GAMEOPTION_NO_BARBARIANS: 'No barbarians',
  GAMEOPTION_RAGING_BARBARIANS: 'Raging barbarians',
  GAMEOPTION_ALWAYS_WAR: 'Always war',
  GAMEOPTION_ALWAYS_PEACE: 'Always peace',
  GAMEOPTION_ONE_CITY_CHALLENGE: 'One-city challenge',
  GAMEOPTION_NO_CHANGING_WAR_PEACE: 'No changing war or peace',
  GAMEOPTION_NEW_RANDOM_SEED: 'New random seed when a game is loaded',
  GAMEOPTION_LOCK_MODS: 'Lock mods',
  GAMEOPTION_COMPLETE_KILLS: 'Complete kills',
  GAMEOPTION_NO_GOODY_HUTS: 'No ancient ruins',
  GAMEOPTION_RANDOM_PERSONALITIES: 'Random leader personalities',
  GAMEOPTION_POLICY_SAVING: 'Allow saving policy choices',
  GAMEOPTION_PROMOTION_SAVING: 'Allow saving promotions',
  GAMEOPTION_END_TURN_TIMER_ENABLED: 'Turn timer',
  GAMEOPTION_SIMULTANEOUS_TURNS: 'Simultaneous turns',
  GAMEOPTION_DYNAMIC_TURNS: 'Hybrid turns',
  GAMEOPTION_PITBOSS: 'Pitboss (a long multiplayer game)',
  GAMEOPTION_QUICK_COMBAT: 'Quick combat',
  GAMEOPTION_DISABLE_START_BIAS: 'No start bias',
  GAMEOPTION_NO_SCIENCE: 'No science',
  GAMEOPTION_NO_POLICIES: 'No social policies',
  GAMEOPTION_NO_HAPPINESS: 'No happiness',
  GAMEOPTION_NO_TUTORIAL: 'No tutorial',
  GAMEOPTION_QUICK_MOVEMENT: 'Quick movement',
  GAMEOPTION_NO_RELIGION: 'No religion',
  GAMEOPTION_NO_ESPIONAGE: 'No espionage',
  GAMEOPTION_NO_LEAGUES: 'No World Congress',
  GAMEOPTION_NO_CULTURE_OVERVIEW_UI: 'No culture overview screen',
};
namesRealRows(GAME_OPTION_LABELS, readTable('GameOptions').map((r) => r.Type));
const fixedRows = (table, prefix, keep = () => true, labels = {}) =>
  readTable(table).filter(keep).map((r) => ({ type: r.Type, label: labels[r.Type] ?? humanize(r.Type, prefix) }));
const dbFixedRows = {
  Yields: fixedRows('Yields', 'YIELD_'),
  Missions: fixedRows('Missions', 'MISSION_', (r) => r.Visible === '1' && r.Description !== '', {
    MISSION_SKIP: 'Skip turn',
    MISSION_ALERT: 'Alert',
    MISSION_SET_UP_FOR_RANGED_ATTACK: 'Set up for ranged attack',
    MISSION_AIRPATROL: 'Air patrol (intercept)',
    MISSION_FOUND: 'Found city',
    MISSION_DISCOVER: 'Discover technology',
    MISSION_HURRY: 'Hurry production',
    MISSION_TRADE: 'Trade mission',
    MISSION_BUY_CITY_STATE: 'Buy a city-state',
    MISSION_REPAIR_FLEET: 'Repair fleet',
    MISSION_SPACESHIP: 'Add to spaceship',
    MISSION_CULTURE_BOMB: 'Culture bomb (take nearby tiles)',
    MISSION_GOLDEN_AGE: 'Start a golden age',
    MISSION_ESTABLISH_TRADE_ROUTE: 'Establish trade route',
    MISSION_PLUNDER_TRADE_ROUTE: 'Plunder trade route',
    MISSION_ONE_SHOT_TOURISM: 'Concert tour (tourism)',
    MISSION_CREATE_GREAT_WORK: 'Create a Great Work',
    MISSION_CHANGE_TRADE_UNIT_HOME_CITY: 'Change home city',
    MISSION_SELL_EXOTIC_GOODS: 'Sell exotic goods',
    MISSION_GIVE_POLICIES: 'Give policies (Great Diplomat)',
    MISSION_CHANGE_ADMIRAL_PORT: 'Change port',
    MISSION_FOUND_RELIGION: 'Found a religion',
    MISSION_SPREAD_RELIGION: 'Spread religion',
    MISSION_ENHANCE_RELIGION: 'Enhance a religion',
    MISSION_REMOVE_HERESY: 'Remove other religions',
  }),
  Automates: fixedRows('Automates', 'AUTOMATE_', (r) => r.Visible === '1' && r.Description !== '', { AUTOMATE_BUILD: 'Automate (worker)', AUTOMATE_EXPLORE: 'Explore' }),
  Worlds: fixedRows('Worlds', 'WORLDSIZE_'),
  GameOptions: readTable('GameOptions').map((r) => ({ type: r.Type, label: GAME_OPTION_LABELS[r.Type] ?? humanize(r.Type, 'GAMEOPTION_'), shown: r.Visible === '1', ticked: r.Default === '1' })),
  TurnTimers: fixedRows('TurnTimers', 'TURNTIMER_', (r) => r.Type === 'TURNTIMER_FAST', { TURNTIMER_FAST: 'Timed turns (the timer the game’s code points to)' }),
  Months: fixedRows('Months', 'MONTH_'),
  FakeFeatures: fixedRows('FakeFeatures', 'FEATURE_', () => true, { FEATURE_LAKE: 'Lakes', FEATURE_RIVER: 'Rivers' }),
};
// The units whose names carry a Great Work (Unit_UniqueNames.GreatWorkType): the Great Writer, Artist and
// Musician. A copy keeps none of its base's names, so validation warns it can never make one.
// How fast each unit that can build works (Units.WorkRate: a Worker 100, a Great Person 1), and which units
// may do each game build (Unit_Builds): build times are work, so a slow builder makes a timed build very long.
const dbUnitWorkRates = Object.fromEntries(
  readTable('Units').filter((u) => Number(u.WorkRate) > 0).map((u) => [u.Type, Number(u.WorkRate)])
);
const dbBuildUnits = {};
for (const r of readTable('Unit_Builds')) (dbBuildUnits[r.BuildType] ??= []).push(r.UnitType);
const dbGreatWorkUnits = [...new Set(readTable('Unit_UniqueNames').filter((r) => r.GreatWorkType).map((r) => r.UnitType))].sort();
// Build actions (Builds): what a worker or Great Person does on a tile. Named after what each makes
// (the improvement or route), else after the build itself ("Remove forest"). `kill`: it uses up the unit.
const improvementLabel = new Map(dbImprovements.map((i) => [i.type, i.label]));
const routeLabel = new Map(dbRoutes.map((r) => [r.type, r.label]));
const dbBuilds = readTable('Builds').map((b) => {
  const own = humanize(b.Type, 'BUILD_');
  const made = b.ImprovementType ? improvementLabel.get(b.ImprovementType) : b.RouteType ? routeLabel.get(b.RouteType) : undefined;
  const named = { BUILD_REMOVE_ROUTE: 'Remove road or railroad', BUILD_REPAIR: 'Repair a pillaged tile' };
  const label = b.Type === 'BUILD_FISHING_BOATS_NO_KILL' ? `${made} (keeps the unit)` : (named[b.Type] ?? made ?? own);
  return { type: b.Type, label, improvement: b.ImprovementType || null, route: b.RouteType || null, kill: b.Kill === '1' };
});
// The pictures of the unit panel's action buttons (docs/reference/game-code/encyclopedia-and-screens.md
// Part 5; UnitPanel.lua 90-123 reads IconIndex and IconAtlas of each kind of action's row): every row that has one,
// which a change to a command or an interface mode may borrow. One that makes an improvement is named after it, as the action is.
const buildLabel = new Map(dbBuilds.filter((b) => b.improvement).map((b) => [b.type, b.label]));
const dbActionButtons = [
  ['Commands', 'COMMAND_'], ['InterfaceModes', 'INTERFACEMODE_'], ['Missions', 'MISSION_'], ['Automates', 'AUTOMATE_'], ['Builds', 'BUILD_'],
].flatMap(([table, prefix]) =>
  readTable(table)
    .filter((r) => r.IconAtlas && r.IconIndex !== '' && Number(r.IconIndex) >= 0)
    .map((r) => ({ type: r.Type, label: buildLabel.get(r.Type) ?? humanize(r.Type, prefix), atlas: r.IconAtlas, index: Number(r.IconIndex) }))
);
// MovementRates holds 12 animation rows per movement type; one entry per type.
// TEST_A/B/C are developer rows no unit uses and are left out.
const dbMoveRates = [...new Set(readTable('MovementRates').map((r) => r.Type))]
  .filter((t) => !t.startsWith('TEST_'))
  .map((t) => {
    if (!MOVE_RATE_LABELS[t]) throw new Error(`movement type ${t} has no label: add one`);
    return { type: t, label: MOVE_RATE_LABELS[t] };
  });
// A building class is named after its default building.
const dbBuildingClasses = buildingClasses
  .map((c) => ({ type: c.Type, label: c.DefaultBuilding && c.DefaultBuilding !== 'NONE' ? (BUILDING_LABEL_FIXUPS[c.DefaultBuilding] ?? humanize(c.DefaultBuilding, 'BUILDING_')) : humanize(c.Type, 'BUILDINGCLASS_') }))
  .sort((a, b) => a.label.localeCompare(b.label, 'en'));
const dbArtStyles = typeLabel(readTable('ArtStyleTypes'), ART_STYLE_LABELS, 'ARTSTYLE_');
// What else a search finds an item by: the name older games or other players use where the label is the name the game
// shows now ("Christianity" for Catholicism), and the game's own name where the label is in clearer words.
const OTHER_NAMES = {
  UNIT_KOREAN_HWACHA: 'Hwacha',
  BUILDING_GLOBE_THEATER: 'Globe Theater',
  BUILDINGCLASS_GLOBE_THEATER: 'Globe Theater',
  BUILDING_NATIONAL_TREASURY: 'National Treasury',
  BUILDINGCLASS_NATIONAL_TREASURY: 'National Treasury',
  IMPROVEMENT_BARBARIAN_CAMP: 'Barbarian Camp',
  RELIGION_CHRISTIANITY: 'Christianity',
  PROCESS_WORLD_FAIR: 'World Fair',
  PROCESS_WORLD_GAMES: 'World Games',
  PROMOTION_ALLWATER_EMBARKATION: 'All-Water Embarkation',
  PROMOTION_ANTI_AIR: 'Anti-Air',
  PROMOTION_ANTI_AIR_II: 'Anti-Air II',
  PROMOTION_ANTI_FIGHTER: 'Anti-Fighter',
  PROMOTION_ANTI_HELICOPTER: 'Anti-Helicopter',
  PROMOTION_ANTI_MOUNTED_I: 'Anti-Mounted I',
  PROMOTION_ANTI_MOUNTED_II: 'Anti-Mounted II',
  PROMOTION_ANTI_SUBMARINE_I: 'Anti-Submarine I',
  PROMOTION_ANTI_SUBMARINE_II: 'Anti-Submarine II',
  PROMOTION_ANTI_TANK: 'Anti-Tank',
  PROMOTION_ATTACK_BONUS: 'Attack Bonus',
  PROMOTION_CARGO_I: 'Cargo I',
  PROMOTION_CARGO_II: 'Cargo II',
  PROMOTION_CARGO_III: 'Cargo III',
  PROMOTION_CARGO_IV: 'Cargo IV',
  PROMOTION_CITY_ASSAULT: 'City Assault',
  PROMOTION_CITY_PENALTY: 'City Penalty',
  PROMOTION_CITY_SIEGE: 'City Siege',
  PROMOTION_CITY_SIEGE_II: 'City Siege II',
  PROMOTION_DEFENSE_PENALTY: 'Defense Penalty, Penalty on Defense (33)',
  PROMOTION_DEFENSIVE_EMBARKATION: 'Defensive Embarkation, Embarkation with Defense',
  PROMOTION_EVASION_I: 'Evasion I',
  PROMOTION_EVASION_II: 'Evasion II',
  PROMOTION_EXTRA_MOVES_I: 'Extra Moves I',
  PROMOTION_EXTRA_SIGHT_I: 'Extra Sight I',
  PROMOTION_EXTRA_SIGHT_II: 'Extra Sight II',
  PROMOTION_EXTRA_SIGHT_III: 'Extra Sight III',
  PROMOTION_EXTRA_SIGHT_IV: 'Extra Sight IV',
  PROMOTION_FIRE_SUPPORT: 'Fire Support',
  PROMOTION_GREAT_ADMIRAL: 'Great Admiral',
  PROMOTION_GREAT_GENERAL: 'Great General',
  PROMOTION_HEAL_IF_DESTROY_ENEMY: 'Heals 50 Damage If Kills a Unit',
  PROMOTION_HEAVY_PAYLOAD: 'Heavy Payload',
  PROMOTION_MOUNTED_PENALTY: 'Mounted Penalty',
  PROMOTION_NATIONALISM: 'Nationalism',
  PROMOTION_NAVAL_BONUS: 'Naval Bonus',
  PROMOTION_NAVAL_PENALTY: 'Naval Penalty',
  PROMOTION_NAVAL_TRADITION: 'Naval Tradition',
  PROMOTION_SILENT_HUNTER: 'Silent Hunter',
  PROMOTION_SKI_INFANTRY: 'Ski Infantry',
  PROMOTION_SMALL_CITY_PENALTY: 'Small City Penalty',
  PROMOTION_AIR_TARGETING_1: 'Air Targetting I',
  PROMOTION_AIR_TARGETING_2: 'Air Targetting II',
  PROMOTION_HELI_AMBUSH_1: 'Bonus vs Armored (25)',
  PROMOTION_HELI_AMBUSH_2: 'Bonus vs Armored (25)',
  PROMOTION_JAGUAR: 'Combat Bonus in Forest/Jungle (33)',
  PROMOTION_MOHAWK: 'Combat Bonus in Forest/Jungle (33)',
  PROMOTION_OCEAN_IMPASSABLE_UNTIL_ASTRONOMY: 'Astronomy Needed',
  UNITCOMBAT_ARCHER: 'Archery Units',
  UNITCOMBAT_ARMOR: 'Armored Units',
  UNITCOMBAT_BOMBER: 'Bomber Units',
  UNITCOMBAT_FIGHTER: 'Fighter Units',
  UNITCOMBAT_GUN: 'Gunpowder Units',
  UNITCOMBAT_HELICOPTER: 'Helicopter Units',
  UNITCOMBAT_MELEE: 'Melee Units',
  UNITCOMBAT_MOUNTED: 'Mounted Units',
  UNITCOMBAT_NAVALMELEE: 'Naval Melee Units',
  UNITCOMBAT_NAVALRANGED: 'Naval Ranged Units',
  UNITCOMBAT_RECON: 'Recon Units',
  UNITCOMBAT_SIEGE: 'Siege Weapons',
  VICTORY_CULTURAL: 'Cultural Victory',
  GAMEOPTION_DISABLE_START_BIAS: 'Disable Start Bias',
  GAMEOPTION_END_TURN_TIMER_ENABLED: 'Enable Turn Timer',
  GAMEOPTION_NO_CHANGING_WAR_PEACE: 'Permanent War or Peace',
  GAMEOPTION_NO_CULTURE_OVERVIEW_UI: 'Disable Culture Overview UI',
  GAMEOPTION_NO_HAPPINESS: 'Disable Happiness',
  GAMEOPTION_NO_LEAGUES: 'Disable World Congress',
  GAMEOPTION_NO_POLICIES: 'Disable Policies',
  GAMEOPTION_NO_RELIGION: 'Disable Religion',
  GAMEOPTION_NO_SCIENCE: 'Disable Research',
  GAMEOPTION_NO_TUTORIAL: 'Disable Tutorial Popups',
  GAMEOPTION_POLICY_SAVING: 'Allow Policy Saving',
  GAMEOPTION_PROMOTION_SAVING: 'Allow Promotion Saving',
  GAMEOPTION_RANDOM_PERSONALITIES: 'Random Personalities',
  AUTOMATE_BUILD: 'Build Improvements (Automated)',
  AUTOMATE_EXPLORE: 'Explore (Automated)',
  MISSION_BUY_CITY_STATE: 'Buy City-State',
  MISSION_CHANGE_ADMIRAL_PORT: 'Move to New Port',
  MISSION_CREATE_GREAT_WORK: 'Create Great Work',
  MISSION_ENHANCE_RELIGION: 'Enhance Religion',
  MISSION_GARRISON: 'Garrison in City',
  MISSION_GIVE_POLICIES: 'Write Political Treatise',
  MISSION_HEAL: 'Fortify Until Healed',
  MISSION_ONE_SHOT_TOURISM: 'Perform Concert Tour',
  MISSION_REMOVE_HERESY: 'Remove Heresy',
  MISSION_SKIP: 'Do Nothing',
  MISSION_TRADE: 'Conduct Trade Mission',
  PROJECT_SS_BOOSTER: 'SS Booster',
  PROJECT_SS_COCKPIT: 'SS Cockpit',
  PROJECT_SS_ENGINE: 'SS Engine',
  PROJECT_SS_STASIS_CHAMBER: 'SS Stasis Chamber',
};
for (const [table, prefix] of [
  ['Units', 'UNIT_'], ['Buildings', 'BUILDING_'], ['BuildingClasses', 'BUILDINGCLASS_'], ['Improvements', 'IMPROVEMENT_'], ['Religions', 'RELIGION_'],
  ['Processes', 'PROCESS_'], ['UnitPromotions', 'PROMOTION_'], ['UnitCombatInfos', 'UNITCOMBAT_'], ['Victories', 'VICTORY_'], ['Projects', 'PROJECT_'],
  ['GameOptions', 'GAMEOPTION_'], ['Automates', 'AUTOMATE_'], ['Missions', 'MISSION_'],
]) namesRealRows(Object.fromEntries(Object.entries(OTHER_NAMES).filter(([type]) => type.startsWith(prefix))), readTable(table).map((r) => r.Type));
// Measured flavour ranges of the base rows, per flavour table: the editors say
// what is typical instead of clamping (Unit_Flavors runs to 150, Building_Flavors to 250).
const FLAVOR_TABLES = ['Unit_Flavors', 'Building_Flavors', 'Technology_Flavors', 'Policy_Flavors', 'Leader_Flavors'];
const dbFlavorRanges = Object.fromEntries(
  FLAVOR_TABLES.map((t) => {
    const values = readTable(t).map((r) => num(r.Flavor)).sort((a, b) => a - b);
    if (values.length === 0) throw new Error(`${t}: no rows`);
    return [t, { min: values[0], max: values.at(-1), median: values[Math.floor((values.length - 1) / 2)], rows: values.length }];
  })
);
// The base leaders' own numbers: the leaders of the playable civilizations (no barbarian,
// no city-state), the range each personality column, each attitude and each goal (flavour) takes among them, and how many
// of them set each. The editors show "Base leaders use A to B" beside each box and validation warns outside it.
const baseLeaders = new Set(
  civLeaders.filter((l) => civByType.get(l.CivilizationType)?.Playable === '1').map((l) => l.LeaderheadType)
);
const dbLeaderRanges = (() => {
  const range = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    return { min: sorted[0], max: sorted.at(-1), leaders: sorted.length };
  };
  const leaders = readTable('Leaders').filter((l) => baseLeaders.has(l.Type));
  if (leaders.length !== baseLeaders.size) throw new Error('Leaders: a playable civilization names a leader the table lacks');
  // Every whole-number column but the row's number and its portrait's place.
  const columns = Object.keys(leaders[0]).filter((col) => !['ID', 'PortraitIndex'].includes(col) && leaders.every((l) => /^-?\d+$/.test(l[col])));
  const out = { leaders: leaders.length, Leaders: Object.fromEntries(columns.map((col) => [col, range(leaders.map((l) => num(l[col])))])) };
  for (const [table, key, value] of [
    ['Leader_Flavors', 'FlavorType', 'Flavor'],
    ['Leader_MajorCivApproachBiases', 'MajorCivApproachType', 'Bias'],
    ['Leader_MinorCivApproachBiases', 'MinorCivApproachType', 'Bias'],
  ]) {
    // Per key, each leader's value as the game ends with it: a leader's twin rows (Harun al-Rashid's two Nuke rows, 3
    // then 5) are one value, the last row read (CvDatabaseUtility.cpp 244-249, `pArray[idx] = value` per row; the
    // project's ONE_VALUE_PER_KEY, src/core/schema/baseRows.ts), so each leader counts once.
    const byKey = new Map();
    for (const r of readTable(table)) {
      if (!baseLeaders.has(r.LeaderType)) continue;
      (byKey.get(r[key]) ?? byKey.set(r[key], new Map()).get(r[key])).set(r.LeaderType, num(r[value]));
    }
    out[table] = Object.fromEntries([...byKey].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([k, perLeader]) => [k, range([...perLeader.values()])]));
  }
  return out;
})();
// Eras.ArtPrefix: the era part of the game's art names, one per base era.
const dbEraArtPrefixes = eras.filter((e) => e.ArtPrefix).map((e) => ({ type: e.ArtPrefix, label: humanize(e.Type, 'ERA_') }));
// Base building 3D models (Buildings.ArtDefineTag), labelled with the buildings that use each,
// so the building editor's "Looks like (3D model)" box can be a picker.
const dbBuildingArtTags = (() => {
  const users = new Map();
  for (const b of buildings) {
    const tag = (b.ArtDefineTag ?? '').trim();
    if (!tag) continue;
    const name = BUILDING_LABEL_FIXUPS[b.Type] ?? humanize(b.Type, 'BUILDING_');
    const list = users.get(tag) ?? [];
    if (!list.includes(name)) list.push(name);
    users.set(tag, list);
  }
  return [...users]
    .map(([type, names]) => {
      const sorted = [...names].sort((a, b) => a.localeCompare(b, 'en'));
      return { type, label: sorted.length > 4 ? `${sorted.slice(0, 3).join(', ')} and ${sorted.length - 3} more` : sorted.join(', ') };
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
})();
// The engine art a building model comes with (CvDllBuildingInfo.h 31, 35-37): where the city places it
// (DisplayPosition > 0: placed as a wonder's model, CvCity.cpp 1026-1033) and its three art variations, from the game
// building whose model it is. A tag two buildings share with other values (the Colosseum's, the Terracotta Army's) is
// the one building that places it (DisplayPosition above 0), else the first.
const BUILDING_ART_COLUMNS = ['DisplayPosition', 'ArtInfoCulturalVariation', 'ArtInfoEraVariation', 'ArtInfoRandomVariation'];
const dbBuildingArtPlacement = (() => {
  const out = {};
  for (const b of buildings) {
    const tag = (b.ArtDefineTag ?? '').trim();
    if (!tag) continue;
    const values = Object.fromEntries(BUILDING_ART_COLUMNS.map((c) => [c, num(b[c])]));
    if (!(tag in out) || (out[tag].DisplayPosition <= 0 && values.DisplayPosition > 0)) out[tag] = values;
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b, 'en')));
})();
// The improvement 3D models (Improvements.ArtDefineTag, read by the engine: CvDllImprovementInfo.h 32),
// labelled with the improvements that use each, for "Looks like (3D model)".
const dbImprovementArtTags = (() => {
  const users = new Map();
  for (const i of improvements) {
    const tag = (i.ArtDefineTag ?? '').trim();
    if (!tag) continue;
    const name = IMPROVEMENT_LABEL_FIXUPS[i.Type] ?? humanize(i.Type, 'IMPROVEMENT_');
    users.set(tag, [...(users.get(tag) ?? []), name]);
  }
  return [...users].map(([type, names]) => ({ type, label: [...names].sort((a, b) => a.localeCompare(b, 'en')).join(', ') })).sort((a, b) => a.label.localeCompare(b.label, 'en'));
})();
// The units' 3D models (Units.UnitArtInfo), labelled with the units that use each, so "3D model" can be a picker; and
// the unit models the game has that no unit of its own uses (era and culture looks, other models), which a typed name may be.
const dbUnitArtTags = (() => {
  const users = new Map();
  for (const u of units) {
    const tag = (u.UnitArtInfo ?? '').trim();
    if (tag) users.set(tag, [...(users.get(tag) ?? []), dbUnits.find((x) => x.type === u.Type)?.label ?? unitLabel(u.Type)]);
  }
  return [...users].map(([type, names]) => ({ type, label: [...names].sort((a, b) => a.localeCompare(b, 'en')).join(', ') })).sort((a, b) => a.label.localeCompare(b.label, 'en'));
})();
const unitArt = readTable('ArtDefine_UnitInfos');
// The models with an icon in their art definition, or in one of their era or culture looks (the same name and an ending).
const dbUnitArtWithIcon = dbUnitArtTags.map((t) => t.type).filter((t) => unitArt.some((a) => a.IconAtlas && (a.Type === t || a.Type.startsWith(`${t}_`)))).sort();
const dbOtherUnitArt = unitArt.map((a) => a.Type).filter((t) => !dbUnitArtTags.some((u) => u.type === t)).sort();
// The game resources' map models (CvDllResourceInfo.h 35-38), for "Looks like (map model)": each ArtDefineTag
// labelled with the resources that use it, and the three other models that come with it, from the resource with the
// fullest set (Jewelry shares the Marble's model, without the Marble's second one).
const RESOURCE_ART_COLUMNS = ['AltArtDefineTag', 'ArtDefineTagHeavy', 'AltArtDefineTagHeavy'];
const dbResourceArt = (() => {
  const users = new Map();
  const sets = {};
  const filled = (v) => RESOURCE_ART_COLUMNS.filter((c) => v[c]).length;
  for (const r of resources) {
    const tag = (r.ArtDefineTag ?? '').trim();
    if (!tag) continue;
    users.set(tag, [...(users.get(tag) ?? []), RESOURCE_LABEL_FIXUPS[r.Type] ?? humanize(r.Type, 'RESOURCE_')]);
    const values = Object.fromEntries(RESOURCE_ART_COLUMNS.map((c) => [c, (r[c] ?? '').trim()]));
    if (!(tag in sets) || filled(values) > filled(sets[tag])) sets[tag] = values;
  }
  return {
    tags: [...users].map(([type, names]) => ({ type, label: [...names].sort((a, b) => a.localeCompare(b, 'en')).join(', ') })).sort((a, b) => a.label.localeCompare(b.label, 'en')),
    sets: Object.fromEntries(Object.entries(sets).sort(([a], [b]) => a.localeCompare(b, 'en'))),
  };
})();
// The city looks the game's city-states use (MinorCivilizations ArtStyleType, ArtStyleSuffix, ArtStylePrefix:
// engine art, CvDllMinorCivInfo.h 33-36), each with the city-states that have it, for a city-state's "City look".
const dbCityStateLooks = (() => {
  const users = new Map();
  for (const m of readTable('MinorCivilizations')) {
    const key = [m.ArtStyleType, m.ArtStyleSuffix, m.ArtStylePrefix].join('|');
    users.set(key, [...(users.get(key) ?? []), cityStateLabel(m.Type)]);
  }
  return [...users]
    .map(([key, names]) => {
      const [type, suffix, prefix] = key.split('|');
      const sorted = [...names].sort((a, b) => a.localeCompare(b, 'en'));
      return { type, suffix, prefix, like: sorted.length > 3 ? `${sorted.slice(0, 3).join(', ')} and ${sorted.length - 3} more` : sorted.join(', ') };
    })
    .sort((a, b) => `${a.type}${a.suffix}`.localeCompare(`${b.type}${b.suffix}`, 'en'));
})();

/* ------------------------------------------------------------------ */
/* Emit                                                                */

const j = (v) => JSON.stringify(v);
const obj = (o) =>
  '{ ' +
  Object.entries(o)
    .map(([k, v]) => `${k}: ${j(v)}`)
    .join(', ') +
  ' }';
const list = (rows) => rows.map((r) => `  ${obj(r)},`).join('\n');

const out = `/**
 * GENERATED FILE — do not edit. Regenerate with:  npm run gen:civ5db
 *
 * Cross-referenced catalogs derived from the all-DLC Civ V database export
 * in docs/reference/civ5db/ by tools/generate-civ5db.mjs. Joins performed:
 * unit/building era via PrereqTech -> Technologies.Era; unique-replacement
 * info via Civilization_*ClassOverrides + *Classes.Default*; wonder kinds via
 * BuildingClasses instance limits; expansion/DLC origin via PackageTypes.tsv;
 * civ default colors via PlayerColors -> Colors.
 * Items only barbarians/minor civs can own are excluded.
 */

export interface Civ5DbUnit {
  type: string;
  label: string;
  /** Era of the unlocking tech; null = available from the start of the game. */
  era: string | null;
  combat: number;
  rangedCombat: number;
  moves: number;
  cost: number;
  domain: string;
  greatPerson: boolean;
  spaceshipPart: boolean;
  /** Civilization this unit is unique to, or null for shared units. */
  uniqueToCiv: string | null;
  /** The class-default unit this unique replaces, if any. */
  replaces: string | null;
  /** Expansion/DLC this row ships with; null = base game. */
  requiresPackage: string | null;
}

export interface Civ5DbBuilding {
  type: string;
  label: string;
  era: string | null;
  cost: number;
  goldMaintenance: number;
  kind: 'building' | 'nationalWonder' | 'worldWonder';
  uniqueToCiv: string | null;
  replaces: string | null;
  requiresPackage: string | null;
}

export interface Civ5DbCivilization {
  type: string;
  leader: string;
  label: string;
  primaryColor: { r: number; g: number; b: number };
  secondaryColor: { r: number; g: number; b: number };
  requiresPackage: string | null;
}

export const DB_UNITS: Civ5DbUnit[] = [
${list(dbUnits)}
];

export const DB_BUILDINGS: Civ5DbBuilding[] = [
${list(dbBuildings)}
];

export const DB_PROMOTIONS: { type: string; label: string }[] = [
${list(dbPromotions)}
];

export const DB_TECHNOLOGIES: { type: string; era: string; cost: number; gridX: number; gridY: number }[] = [
${list(dbTechnologies)}
];

export const DB_CIVILIZATIONS: Civ5DbCivilization[] = [
${list(dbCivilizations)}
];

/** Social policies; branch is null for branch openers and finishers. */
export const DB_POLICIES: { type: string; label: string; branch: string | null }[] = [
${list(dbPolicies)}
];

export const DB_POLICY_BRANCHES: { type: string; label: string }[] = [
${list(dbPolicyBranches)}
];

/** Religious beliefs (all of them ship with Gods & Kings or later). */
export const DB_BELIEFS: { type: string; label: string; category: 'pantheon' | 'founder' | 'follower' | 'enhancer' | 'reformation'; requiresPackage: string }[] = [
${list(dbBeliefs)}
];

export const DB_RESOURCES: { type: string; label: string; kind: 'bonus' | 'luxury' | 'strategic' | 'artifacts'; happiness: number }[] = [
${list(dbResources)}
];

/** Tile improvements; requiresPackage is the expansion/DLC the row ships with (null = base game). */
export const DB_IMPROVEMENTS: { type: string; label: string; requiresPackage: string | null }[] = [
${list(dbImprovements)}
];

/** Terrain features and Natural Wonders (the Features table). */
export const DB_FEATURES: { type: string; label: string; naturalWonder: boolean }[] = [
${list(dbFeatures)}
];

/** AI strategy flavor types (the Flavors table), used to weight Leader_Flavors. */
export const DB_FLAVORS: { type: string; label: string }[] = [
${list(dbFlavors)}
];

/** Foundable religions (the Religions table, minus the pantheon). */
export const DB_RELIGIONS: { type: string; label: string }[] = [
${list(dbReligions)}
];

/** Civ unique abilities, labelled with the civilization that owns each. */
export const DB_TRAITS: { type: string; label: string; civ: string }[] = [
${list(dbTraits)}
];

export const DB_GAME_SPEEDS: { type: string; label: string }[] = [
${list(dbGameSpeeds)}
];

export const DB_HANDICAPS: { type: string; label: string }[] = [
${list(dbHandicaps)}
];

/** The full global-rules table (Defines), with each rule's shipped value. */
export const DB_DEFINES: { name: string; value: string }[] = [
${list(dbDefines)}
];

/**
 * The rules the game writes itself from PostDefines after every mod has loaded (CvDllDatabaseUtility.cpp 196-234:
 * \`INSERT OR REPLACE INTO Defines\`, each the number of a row it names), so a mod's value for one is overwritten.
 */
export const DB_POST_DEFINES: string[] = ${JSON.stringify(readTable('PostDefines').map((r) => r.Name))};

/** The range of the base rows' Flavor values per flavour table (median: the lower middle value). */
export const DB_FLAVOR_RANGES: Record<string, { min: number; max: number; median: number; rows: number }> = {
${Object.entries(dbFlavorRanges)
  .map(([t, r]) => `  ${t}: ${obj(r)},`)
  .join('\n')}
};

/**
 * What the base leaders (the playable civilizations' ${dbLeaderRanges.leaders}; no barbarian, no city-state) set: per personality
 * column (Leaders) and per attitude and goal (by its type), the smallest and largest value and how many leaders set it.
 */
export const DB_LEADER_RANGES: {
  leaders: number;
  Leaders: Record<string, { min: number; max: number; leaders: number }>;
  Leader_Flavors: Record<string, { min: number; max: number; leaders: number }>;
  Leader_MajorCivApproachBiases: Record<string, { min: number; max: number; leaders: number }>;
  Leader_MinorCivApproachBiases: Record<string, { min: number; max: number; leaders: number }>;
} = {
  leaders: ${dbLeaderRanges.leaders},
${['Leaders', 'Leader_Flavors', 'Leader_MajorCivApproachBiases', 'Leader_MinorCivApproachBiases']
  .map((t) => `  ${t}: {\n${Object.entries(dbLeaderRanges[t]).map(([k, r]) => `    ${k}: ${obj(r)},`).join('\n')}\n  },`)
  .join('\n')}
};

/**
 * Each unit class's default unit (UnitClasses.DefaultUnit), in the game's ID order: a unit upgrades to the first class of
 * its upgrade rows in this order (CvUnit.cpp 9025-9034, the loop breaks at the first), and a civilization with no unique
 * of the class gets its default unit.
 */
export const DB_UNIT_CLASS_DEFAULTS: Record<string, string> = ${JSON.stringify(Object.fromEntries([...unitClasses].sort((a, b) => num(a.ID) - num(b.ID)).map((c) => [c.Type, c.DefaultUnit])))};

/** Unit combat types (UnitCombatInfos): which promotions and bonuses apply to a unit. */
export const DB_UNIT_COMBATS: { type: string; label: string }[] = [
${list(dbUnitCombats)}
];

/** AI roles (UnitAIInfos): how the AI uses a unit. */
export const DB_UNIT_AIS: { type: string; label: string }[] = [
${list(dbUnitAis)}
];

/** Unit classes (UnitClasses), named after each class's default unit. */
export const DB_UNIT_CLASSES: { type: string; label: string; id: number; defaultUnit: string | null }[] = [
${list(dbUnitClasses)}
];

/** Special unit types (SpecialUnits): what a carrier or a city can hold. */
export const DB_SPECIAL_UNITS: { type: string; label: string }[] = [
${list(dbSpecialUnits)}
];

/** Projects (Projects): the Manhattan Project, the Apollo Program and the spaceship parts. */
export const DB_PROJECTS: { type: string; label: string }[] = [
${list(dbProjects)}
];

/** Victories (Victories). */
export const DB_VICTORIES: { type: string; label: string }[] = [
${list(dbVictories)}
];

/** World Congress resolutions (Resolutions), with what members vote on and what the proposer picks. */
export const DB_RESOLUTIONS: { type: string; label: string; voter: string; proposer: string }[] = [
${list(dbResolutions)}
];

/** World Congress special sessions (LeagueSpecialSessions), in the table's order, with the era that starts each. */
export const DB_LEAGUE_SESSIONS: { type: string; label: string; era: string }[] = [
${list(dbLeagueSessions)}
];

/** World Congress names (LeagueNames). */
export const DB_LEAGUE_NAMES: { type: string; label: string }[] = [
${list(dbLeagueNames)}
];

/** World Congress projects (LeagueProjects) and the city focus each is built through. */
export const DB_LEAGUE_PROJECTS: { type: string; label: string; process: string }[] = [
${list(dbLeagueProjects)}
];

/** World Congress project rewards (LeagueProjectRewards). */
export const DB_LEAGUE_REWARDS: { type: string; label: string }[] = [
${list(dbLeagueRewards)}
];

/** City-states (MinorCivilizations) and the text key of their name (also their capital's); their kind and colour are in baseRows.generated.ts. */
export const DB_CITY_STATES: { type: string; label: string; nameKey: string }[] = [
${list(dbCityStates)}
];


/** Great Works (GreatWorks); kind is the Great Work class (Art, Literature, Music, Artifact). */
export const DB_GREAT_WORKS: { type: string; label: string; kind: string; archaeologyOnly: boolean }[] = [
${list(dbGreatWorks)}
];

/** Work each builder adds a turn (Units.WorkRate): a Worker 100, a Great Person 1. */
export const DB_UNIT_WORK_RATES: Record<string, number> = ${JSON.stringify(dbUnitWorkRates)};

/** The units that may do each game build (Unit_Builds). */
export const DB_BUILD_UNITS: Record<string, string[]> = ${JSON.stringify(dbBuildUnits)};

/** Units whose names (Unit_UniqueNames) carry a Great Work: the only way they make one. */
export const DB_GREAT_WORK_UNITS: string[] = ${JSON.stringify(dbGreatWorkUnits)};

/** Build actions (Builds); improvement and route are what each makes, kill whether it uses up the unit. */
export const DB_BUILDS: { type: string; label: string; improvement: string | null; route: string | null; kill: boolean }[] = [
${list(dbBuilds)}
];

/**
 * The expansions or packs that define each gameplay Type the base game does not (docs/reference/civ5db/PackageTypes.tsv,
 * read from the game's files): "Brave New World expansion", "Gods & Kings or Brave New World expansion", …. A Type
 * not here is the base game's. Read by src/core/schema/catalog.ts typePackage for every kind of item a list or a setting
 * may name (a promotion, a religion, a Great Work, a build, a technology).
 */
export const DB_TYPE_PACKAGES: Record<string, string> = ${JSON.stringify(Object.fromEntries([...PACKAGE_TYPES.keys()].sort().map((t) => [t, packageLabelOf(t)])))};

/** The pictures of the unit panel's action buttons: each row of an action table that has one (its Type, words, atlas and index). */
export const DB_ACTION_BUTTONS: { type: string; label: string; atlas: string; index: number }[] = [
${list(dbActionButtons)}
];

/** What else a search finds an item by, by Type: another name players know it by, or the game's own name where the label is in clearer words. */
export const DB_OTHER_NAMES: Readonly<Record<string, string>> = {
${Object.entries(OTHER_NAMES).map(([type, name]) => `  ${type}: ${j(name)},`).join('\n')}
};

/** Routes (Routes): the road and the railroad. */
export const DB_ROUTES: { type: string; label: string }[] = [
${list(dbRoutes)}
];

/**
 * The rows of the game's fixed lists and setup tables that a change offers, by table:
 * yields, the unit panel's actions, map sizes, game options (\`shown\` at setup, \`ticked\` there at first), the timer
 * of timed turns, months, and the lake and river pages. Never new rows.
 */
export const DB_FIXED_ROWS: Record<string, { type: string; label: string; shown?: boolean; ticked?: boolean }[]> = {
${Object.entries(dbFixedRows)
  .map(([t, rows]) => `  ${t}: [\n${list(rows).replace(/^/gm, '  ')}\n  ],`)
  .join('\n')}
};

/** City focuses (Processes): what a city turns its production into; \`league\` for a World Congress project's (LeagueProjects.Process). */
export const DB_PROCESSES: { type: string; label: string; league: boolean }[] = [
${list(dbProcesses)}
];

/** Invisibility types (InvisibleInfos). */
export const DB_INVISIBLES: { type: string; label: string }[] = [
${list(dbInvisibles)}
];

/** Movement animation types (distinct MovementRates.Type, developer test rows left out). */
export const DB_MOVE_RATES: { type: string; label: string }[] = [
${list(dbMoveRates)}
];

/** Building classes (BuildingClasses), named after each class's default building. */
export const DB_BUILDING_CLASSES: { type: string; label: string }[] = [
${list(dbBuildingClasses)}
];

/** City and unit art styles (ArtStyleTypes). */
export const DB_ART_STYLES: { type: string; label: string }[] = [
${list(dbArtStyles)}
];

/** Era art prefixes (Eras.ArtPrefix), labelled with the era that uses each. */
export const DB_ERA_ART_PREFIXES: { type: string; label: string }[] = [
${list(dbEraArtPrefixes)}
];

/** Base building 3D models (Buildings.ArtDefineTag), labelled with the buildings that use each. */
export const DB_BUILDING_ART_TAGS: { type: string; label: string }[] = [
${list(dbBuildingArtTags)}
];

/** The engine art each building model comes with, from the game building whose model it is. */
export const DB_BUILDING_ART_PLACEMENT: Record<string, { DisplayPosition: number; ArtInfoCulturalVariation: number; ArtInfoEraVariation: number; ArtInfoRandomVariation: number }> = {
${Object.entries(dbBuildingArtPlacement).map(([tag, v]) => `  ${j(tag)}: ${obj(v)},`).join('\n')}
};

/** Improvement 3D models (Improvements.ArtDefineTag), labelled with the improvements that use each. */
export const DB_IMPROVEMENT_ART_TAGS: { type: string; label: string }[] = [
${list(dbImprovementArtTags)}
];

/** Unit 3D models (Units.UnitArtInfo), labelled with the units that use each. */
export const DB_UNIT_ART_TAGS: { type: string; label: string }[] = [
${list(dbUnitArtTags)}
];

/** Unit models whose art definition, or that of one of their era looks, carries an icon of its own. */
export const DB_UNIT_ART_WITH_ICON: readonly string[] = [
${dbUnitArtWithIcon.map((t) => `  ${j(t)},`).join('\n')}
];

/** The unit models the game has that no unit of its own names (ArtDefine_UnitInfos). */
export const DB_OTHER_UNIT_ART: readonly string[] = [
${dbOtherUnitArt.map((t) => `  ${j(t)},`).join('\n')}
];

/** The game resources' map models (Resources.ArtDefineTag), labelled with the resources that use each. */
export const DB_RESOURCE_ART_TAGS: { type: string; label: string }[] = [
${list(dbResourceArt.tags)}
];

/** The other three map models each resource model comes with. */
export const DB_RESOURCE_ART_SETS: Record<string, { AltArtDefineTag: string; ArtDefineTagHeavy: string; AltArtDefineTagHeavy: string }> = {
${Object.entries(dbResourceArt.sets).map(([tag, v]) => `  ${j(tag)}: ${obj(v)},`).join('\n')}
};

/** The city looks the game's city-states use, each with the city-states that have it. */
export const DB_CITY_STATE_LOOKS: { type: string; suffix: string; prefix: string; like: string }[] = [
${list(dbCityStateLooks)}
];

/**
 * Column headers of the gameplay tables the app lets users edit directly.
 * A column override naming a non-existent column aborts the whole update
 * file in-game, so these lists gate what the editor offers and accepts.
 */
export const DB_TABLE_COLUMNS: Record<string, string[]> = {
${Object.entries(tableColumnLists)
  .map(([t, cols]) => `  ${t}: ${JSON.stringify(cols)},`)
  .join('\n')}
};

/** Every column of the all-DLC Traits table (a non-existent column aborts the whole GameData XML file). */
export const DB_TRAITS_COLUMNS: string[] = DB_TABLE_COLUMNS.Traits ?? [];
`;

/* ------------------------------------------------------------------ */
/* Base rows (src/core/schema/baseRows.generated.ts)                   */

/*
 * The values a new item keeps from the row it is based on, so an editor can
 * show "Keep (2)" in a blank box and list what a copy keeps ("What it keeps
 * from the Market"). Two parts:
 *   - BASE_MAIN: the main row of every base item of the tables a component or
 *     a tweak copies, as the table's most common value per column ("usual")
 *     plus each row's values that differ from it. Text keys and art are left
 *     out: no box shows them.
 *   - BASE_CHILD: every child row of the tables the clone generators copy
 *     (read from src/core/schema/cloneCoverage.ts, the one list of them), by
 *     parent Type, without the parent column; also the improvement's own
 *     placement and yield lists and every table a tweak edits (BASE_ROWS_ONLY
 *     and TWEAK_CHILD_TABLES below), which no clone copies.
 */

const baseRowsPath = join(root, 'src', 'core', 'schema', 'baseRows.generated.ts');

const BASE_MAIN_TABLES = [
  'Units', 'Buildings', 'Technologies', 'Resources', 'Improvements', 'Eras', 'UnitPromotions',
  'Policies', 'Beliefs', 'GameSpeeds', 'HandicapInfos', 'Traits', 'Leaders', 'Builds',
  'Terrains', 'Features', 'Specialists', 'Projects', 'PolicyBranchTypes', 'MinorCivilizations',
  // A change to the game's civilizations (its city look and colour).
  'Civilizations',
  // A change to the road or railroad, and a city focus (Wealth, Research) new or changed.
  'Routes', 'Processes',
  // Ancient ruin rewards, and where a new map places each natural wonder, keyed by its feature
  // (BASE_MAIN_KEYS). (Not UnitCombatInfos: a unit type has no setting but its name, a text key, so its rows would hold
  // nothing.)
  'GoodyHuts', 'Natural_Wonder_Placement',
  // The game's encyclopedia pages, in table order (the order the encyclopedia gathers them),
  // with each one's section, place and advisor (docs/reference/game-code/encyclopedia-and-screens.md). Their words are game
  // text, not in this export.
  'Concepts',
  // The end-of-game ranks, keyed by their name's text key (BASE_MAIN_KEYS); the screen controls.
  'HistoricRankings', 'Commands', 'InterfaceModes', 'Controls', 'ReplayDataSets',
  // A change to a yield, a unit panel button, a map size, a game option or the timer of
  // timed turns.
  'Yields', 'Missions', 'Automates', 'Worlds', 'GameOptions', 'TurnTimers',
  // A victory and the World Congress's rows, new or changed (SmallAwards has no game row;
  // LeagueNames holds only a text key, which no box shows).
  'Victories', 'Resolutions', 'LeagueSpecialSessions', 'LeagueProjects', 'LeagueProjectRewards',
  // The rules the game sets after loading (PostDefines), keyed by name (BASE_MAIN_KEYS).
  'PostDefines',
  // The computer players' tables a change edits (docs/reference/game-code/setup-lists-and-strategies.md).
  // (Not AIGrandStrategies: a victory plan has no setting but its lists, so its rows would hold nothing.)
  'AIEconomicStrategies', 'AIMilitaryStrategies', 'AICityStrategies', 'CitySpecializations', 'TacticalMoves',
  'MultiUnitFormations', 'SpecialUnits',
  'MovementRates', 'FakeFeatures',
  // The game's pictures of each Great Work slot, kind of city-state and influence level, and an
  // influence level's marker (shown as "Keep (…)" on a change).
  'GreatWorkSlots', 'MinorCivTraits', 'MinorCivTraits_Status',
];

// Art and sound columns no box shows: tools/base-rows-skip.mjs (the base-rows test reads the same list).

/** A CSV cell as stored: '' is NULL, a number is a number, anything else text. */
const cell = (v) => (v === '' ? null : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v);

function readRaw(name) {
  const [header, ...rows] = readCsv(`${name}.csv`);
  return { header, rows: rows.filter((r) => r.length === header.length) };
}

function mostCommon(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = null;
  let n = -1;
  for (const [v, c] of counts) if (c > n) [best, n] = [v, c];
  return best;
}

const baseMain = {};
for (const table of BASE_MAIN_TABLES) {
  const { header, rows } = readRaw(table);
  // The movement export uses C float suffixes (1.3f). Keep numeric values for the editor and item view.
  if (table === 'MovementRates') {
    const roll = header.indexOf('CurveRoll');
    for (const row of rows) row[roll] = row[roll].replace(/f$/, '');
  }
  for (const key of baseKeyColumns(table)) if (!header.includes(key)) throw new Error(`${table}: no ${key} column to key its rows by`);
  const cols = header
    .map((h, i) => [h, i])
    .filter(([h, i]) => !skippedBaseColumn(table, h) && !rows.some((r) => r[i].startsWith('TXT_KEY_')));
  const usual = {};
  for (const [h, i] of cols) usual[h] = cell(mostCommon(rows.map((r) => r[i])));
  const byType = {};
  for (const r of rows) {
    const diff = {};
    for (const [h, i] of cols) {
      const v = cell(r[i]);
      if (v !== usual[h]) diff[h] = v;
    }
    byType[baseRowName(table, header, r)] = diff;
  }
  baseMain[table] = { usual, rows: byType };
}

// The copied child tables, read from the clone-coverage catalogue's fk('Column', [...]) lists.
// Lists of a game table hung on another of its columns (src/core/schema/listTables.ts): their rows are read from the
// game table by that column and written under the list's own name.
const listTablesSrc = readFileSync(join(root, 'src', 'core', 'schema', 'listTables.ts'), 'utf8');
const LIST_GAME_TABLES = Object.fromEntries(
  [...listTablesSrc.matchAll(/^\s+([A-Za-z_]+): \{ table: '([A-Za-z_]+)', parent: '([A-Za-z]+)' \},$/gm)].map((m) => [m[1], { table: m[2], parent: m[3] }])
);
if (Object.keys(LIST_GAME_TABLES).length < 2) throw new Error('listTables.ts: LIST_GAME_TABLES not found; has its form changed?');
const coverageSrc = readFileSync(join(root, 'src', 'core', 'schema', 'cloneCoverage.ts'), 'utf8');
const copiedTables = [];
for (const m of coverageSrc.matchAll(/fk\('([A-Za-z]+)',\s*\[([\s\S]*?)\]\)/g)) {
  for (const t of m[2].matchAll(/'([A-Za-z0-9_]+)'/g)) copiedTables.push({ table: t[1], parent: m[1] });
}
if (copiedTables.length < 100) throw new Error(`cloneCoverage.ts: found only ${copiedTables.length} copied tables; has its fk() form changed?`);

// Tables no clone copies whose game rows an editor still shows: the improvement's own placement and
// yield lists ("Use the Farm's terrains…", improvementData.ts) and every table a change to the game
// (tweak) edits (its change placement, CHANGE in src/core/schema/changeListPlacement.ts, from which tweaks.ts derives
// TWEAK_CHILD_TABLES), so a tweak lists the game's rows.
// The parent is each table's first column.
// BuildFeatures and Build_TechTimeChanges: a build's lists, shown for a new improvement's build and a change to a game build.
const BASE_ROWS_ONLY = ['Improvement_ValidTerrains', 'Improvement_ValidFeatures', 'Improvement_Yields', 'BuildFeatures', 'Build_TechTimeChanges'];
const tweaksSrc = readFileSync(join(root, 'src', 'core', 'schema', 'changeListPlacement.ts'), 'utf8');
const tweakBlock = /export const CHANGE[\s\S]*?\n};/.exec(tweaksSrc)?.[0];
if (!tweakBlock) throw new Error('changeListPlacement.ts: CHANGE not found; has its form changed?');
// Every table named in the block: \`table: 'X'\` entries and the names given to others([...]) (a quoted name with a CSV of
// its own; tab ids and fold words have none).
const tweakTables = [...new Set([...tweakBlock.matchAll(/'([A-Za-z0-9_]+)'/g)].map((m) => m[1]).filter((t) => t in LIST_GAME_TABLES || existsSync(join(dbDir, `${t}.csv`))))];
if (tweakTables.length < 10) throw new Error(`changeListPlacement.ts: found only ${tweakTables.length} tweak tables`);
for (const table of [...BASE_ROWS_ONLY, ...tweakTables]) {
  if (copiedTables.some((c) => c.table === table)) continue;
  const parent = LIST_GAME_TABLES[table]?.parent ?? readRaw(table).header[0];
  if (!/Type$/.test(parent)) throw new Error(`${table}: first column ${parent} is not a Type column`);
  copiedTables.push({ table, parent });
}

/**
 * The prefix most text keys of a column share ("TXT_KEY_CITY_NAME_" of most of the 1,663 city names), written once
 * instead of on every row: a value with it is stored without it, any other with KEY_PREFIX_MISS before it, and
 * baseRows.ts puts it back. Only a column whose values are all text keys, and only when it saves more than 1,000 bytes.
 */
const KEY_PREFIX_MISS = '~';
function keyPrefix(values) {
  const keys = values.filter((v) => v !== '');
  if (keys.length < 2 || !keys.every((v) => v.startsWith('TXT_KEY_') && !v.startsWith(KEY_PREFIX_MISS))) return null;
  const saved = new Map();
  for (const k of keys) {
    for (let i = 'TXT_KEY_'.length; i < k.length; i++) if (k[i] === '_') saved.set(k.slice(0, i + 1), (saved.get(k.slice(0, i + 1)) ?? 0) + i + 1);
  }
  let best = null;
  let most = 0;
  for (const [prefix, bytes] of saved) {
    const misses = keys.filter((k) => !k.startsWith(prefix)).length;
    if (bytes - misses > most) [best, most] = [prefix, bytes - misses];
  }
  return most > 1000 ? best : null;
}
const stripped = (value, prefix) => (value.startsWith(prefix) ? value.slice(prefix.length) : `${KEY_PREFIX_MISS}${value}`);

const baseChild = {};
for (const { table, parent } of copiedTables) {
  const list = LIST_GAME_TABLES[table];
  if (list && list.parent !== parent) throw new Error(`${table}: copied by ${parent}, but listTables.ts hangs it on ${list.parent}`);
  const { header, rows } = readRaw(list?.table ?? table);
  const at = header.indexOf(parent);
  if (at < 0) throw new Error(`${table} has no ${parent} column`);
  const columns = header.filter((_, i) => i !== at);
  const strip = {};
  for (const [i, h] of header.entries()) {
    if (i === at) continue;
    const prefix = keyPrefix(rows.map((r) => r[i]));
    if (prefix) strip[h] = prefix;
  }
  const byParent = {};
  for (const r of rows) {
    (byParent[r[at]] ??= []).push(
      header.flatMap((h, i) => (i === at ? [] : [strip[h] && r[i] !== '' ? stripped(r[i], strip[h]) : cell(r[i])]))
    );
  }
  baseChild[table] = { parent, columns, ...(Object.keys(strip).length ? { strip } : {}), rows: byParent };
}

const jsonLine = (v) => JSON.stringify(v);
const baseRowsOut = `/**
 * GENERATED from docs/reference/civ5db by tools/generate-civ5db.mjs — do not edit.
 * Refresh with: npm run gen:civ5db   (npm run check:civ5db fails when out of date)
 *
 * What a new item keeps from the base row it is based on. Read it through
 * ./baseRows.ts (baseRow, baseChildRows, inheritedChildRows), not directly.
 */

export type BaseCell = string | number | null;

/**
 * The main row of every base item, by table and Type: "usual" is the table's most
 * common value per column (null = empty), "rows" each item's values that differ
 * from it. Text keys and art are left out.
 */
export const BASE_MAIN: Record<string, { usual: Record<string, BaseCell>; rows: Record<string, Record<string, BaseCell>> }> = {
${Object.entries(baseMain)
  .map(
    ([t, { usual, rows }]) =>
      `  ${t}: {\n    usual: ${jsonLine(usual)},\n    rows: {\n${Object.entries(rows)
        .map(([type, r]) => `      ${type}: ${jsonLine(r)},`)
        .join('\n')}\n    },\n  },`
  )
  .join('\n')}
};

/**
 * Every row of each copied child table (and of the tables a tweak or the improvement editor shows), by parent Type,
 * without the parent column. \`strip\`: the prefix most text keys of a column share, left off each value that has it;
 * a value without it starts with "${KEY_PREFIX_MISS}".
 */
export const BASE_CHILD: Record<string, { parent: string; columns: string[]; strip?: Record<string, string>; rows: Record<string, BaseCell[][]> }> = {
${Object.entries(baseChild)
  .map(
    ([t, { parent, columns, strip, rows }]) =>
      `  ${t}: {\n    parent: ${jsonLine(parent)},\n    columns: ${jsonLine(columns)},\n${strip ? `    strip: ${jsonLine(strip)},\n` : ''}    rows: {${Object.keys(rows).length ? '\n' : ''}${Object.entries(rows)
        .map(([p, r]) => `      ${p}: ${jsonLine(r)},\n`)
        .join('')}${Object.keys(rows).length ? '    ' : ''}},\n  },`
  )
  .join('\n')}
};
`;

// Each table's share of baseRows.generated.ts against its budget (a bigger
// table means bloat crept in); the budgets, and how to add or raise one, are in tools/base-rows-budget.mjs.
// The game's text keys (written by tools/extract-civ5-text-keys.mjs from an installed game, not from the export)
// have a budget of their own, in tools/game-text-keys.mjs; checked here too, as their file is generated data.
const budgetProblems = [...checkBaseRowsBudget(baseRowsOut), ...checkGameTextKeysBudget(readFileSync(join(root, GAME_TEXT_KEYS_FILE), 'utf8'))];
if (budgetProblems.length) {
  for (const p of budgetProblems) console.error(p);
  process.exit(1);
}

/* ------------------------------------------------------------------ */
/* Every table's columns                                               */

// src/core/gameTables.generated.ts: every table of the export and its columns, one allow-list for the guided media
// presets, the table browser and SQL generation.
const gameTablesPath = join(root, 'src', 'core', 'gameTables.generated.ts');
const gameTablesOut = (() => {
  const lines = [];
  for (const file of readdirSync(dbDir).filter((f) => f.endsWith('.csv')).sort()) {
    const name = file.slice(0, -4);
    const columns = readCsv(file)[0].filter(Boolean);
    if (![name, ...columns].every((c) => /^\w+$/.test(c))) throw new Error(`${file}: a table or column name that is not a plain word`);
    lines.push(`  ${name}: ${JSON.stringify(columns)},`);
  }
  return '// Generated by tools/generate-civ5db.mjs\n' +
    `export const gameTables: Readonly<Record<string, readonly string[]>> = {\n${lines.join('\n')}\n};\n`;
})();

// Names as the app writes them: curly apostrophes and British spelling (King Solomon’s Mines, Embarkation with Defence).
const appSpelling = (text) =>
  text.replace(/\blabel: "(?:[^"\\]|\\.)*"/g, (l) => l.replace(/'/g, '’').replace(/Defense/g, 'Defence').replace(/Offense/g, 'Offence'));
const outputs = [
  [outPath, appSpelling(out), 'src/core/schema/civ5db.generated.ts'],
  [baseRowsPath, baseRowsOut, 'src/core/schema/baseRows.generated.ts'],
  [gameTablesPath, gameTablesOut, 'src/core/gameTables.generated.ts'],
];

{
  // The label changes the game's files made, against the pinned list (see LABEL_CHANGES).
  const pinnedPath = join(dbDir, 'PackageLabelChanges.tsv');
  const pinned = readFileSync(pinnedPath, 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  const now = [...new Set(LABEL_CHANGES)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const added = now.filter((l) => !pinned.includes(l));
  const gone = pinned.filter((l) => !now.includes(l));
  if (added.length || gone.length) {
    console.error(
      `The packages read from the game's files changed labels other than ${pinnedPath} pins:\n` +
        added.map((l) => `  new:  ${l}`).join('\n') +
        (added.length && gone.length ? '\n' : '') +
        gone.map((l) => `  gone: ${l}`).join('\n') +
        '\nCheck each against the game and edit the file.'
    );
    process.exit(1);
  }
}

if (process.argv.includes('--check')) {
  let stale = false;
  for (const [path, text, name] of outputs) {
    let existing = '';
    try {
      existing = readFileSync(path, 'utf8');
    } catch {
      /* missing counts as out of date */
    }
    if (existing !== text) {
      console.error(`${name} is out of date; run: npm run gen:civ5db`);
      stale = true;
    } else console.log(`${name.split('/').pop()} is up to date (${Buffer.byteLength(text)} bytes).`);
  }
  if (stale) process.exit(1);
} else {
  for (const [path, text] of outputs) writeFileSync(path, text);
  console.log(
    `Wrote ${outPath}: ${dbUnits.length} units, ${dbBuildings.length} buildings, ` +
      `${dbPromotions.length} promotions, ${dbTechnologies.length} technologies, ${dbCivilizations.length} civilizations, ` +
      `${dbPolicies.length} policies, ${dbBeliefs.length} beliefs, ${dbResources.length} resources, ` +
      `${dbImprovements.length} improvements, ${dbFeatures.length} features, ${dbFlavors.length} flavors, ` +
      `${dbReligions.length} religions, ${dbTraits.length} traits, ${dbDefines.length} defines, ` +
      `columns for ${TWEAKABLE_TABLES.length} tables.`
  );
  console.log(
    `Wrote ${baseRowsPath}: ${BASE_MAIN_TABLES.length} main tables, ${copiedTables.length} child tables, ${Buffer.byteLength(baseRowsOut)} bytes (budget ${BASE_ROWS_TOTAL_BUDGET}, tools/base-rows-budget.mjs).`
  );
}
