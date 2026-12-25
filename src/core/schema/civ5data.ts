/**
 * Reference data about the Civilization V (Brave New World) gameplay database.
 *
 * PROVENANCE: from the base game's XML; every list below is compared with a
 * per-table CSV export of the all-DLC Civ5DebugDatabase.db checked in at
 * docs/reference/civ5db/ (what a table cannot show is in docs/civ5-notes.md). Entries
 * here feed UI dropdowns and SQL "borrow from existing" subselects.
 *
 * Bulk catalogs (every unit, building, promotion, … with cross-referenced
 * eras, unique-replacement and expansion/DLC info) are not here: they
 * are generated from the CSV export by tools/generate-civ5db.mjs into
 * ./civ5db.generated.ts. This file keeps only what a database cannot provide —
 * display labels with human context, curated subsets, and packaging facts.
 */

import { WORDS } from '../vocabulary';
import { DB_CITY_STATE_LOOKS, DB_FLAVORS, DB_LEADER_RANGES } from './civ5db.generated';

interface NamedType {
  type: string;
  label: string;
}

export const ERAS: NamedType[] = [
  { type: 'ERA_ANCIENT', label: 'Ancient' },
  { type: 'ERA_CLASSICAL', label: 'Classical' },
  { type: 'ERA_MEDIEVAL', label: 'Medieval' },
  { type: 'ERA_RENAISSANCE', label: 'Renaissance' },
  { type: 'ERA_INDUSTRIAL', label: 'Industrial' },
  { type: 'ERA_MODERN', label: 'Modern' },
  { type: 'ERA_POSTMODERN', label: 'Atomic' }, // yes, the Atomic era's type is ERA_POSTMODERN
  { type: 'ERA_FUTURE', label: 'Information' },
];

/**
 * All Brave New World technologies, in tech-tree order, with their era, their
 * square on the tree and the technologies each requires (Technology_PrereqTechs).
 * tests/technology-editor.test.tsx checks every entry against
 * docs/reference/civ5db.
 */
export const TECHNOLOGIES: (NamedType & { era: string; gridX: number; gridY: number; prereqs: string[] })[] = [
  { type: 'TECH_AGRICULTURE', label: 'Agriculture', era: 'ERA_ANCIENT', gridX: 0, gridY: 5, prereqs: [] },
  { type: 'TECH_POTTERY', label: 'Pottery', era: 'ERA_ANCIENT', gridX: 1, gridY: 1, prereqs: ['TECH_AGRICULTURE'] },
  { type: 'TECH_ANIMAL_HUSBANDRY', label: 'Animal Husbandry', era: 'ERA_ANCIENT', gridX: 1, gridY: 4, prereqs: ['TECH_AGRICULTURE'] },
  { type: 'TECH_ARCHERY', label: 'Archery', era: 'ERA_ANCIENT', gridX: 1, gridY: 6, prereqs: ['TECH_AGRICULTURE'] },
  { type: 'TECH_MINING', label: 'Mining', era: 'ERA_ANCIENT', gridX: 1, gridY: 8, prereqs: ['TECH_AGRICULTURE'] },
  { type: 'TECH_SAILING', label: 'Sailing', era: 'ERA_ANCIENT', gridX: 2, gridY: 0, prereqs: ['TECH_POTTERY'] },
  { type: 'TECH_CALENDAR', label: 'Calendar', era: 'ERA_ANCIENT', gridX: 2, gridY: 1, prereqs: ['TECH_POTTERY'] },
  { type: 'TECH_WRITING', label: 'Writing', era: 'ERA_ANCIENT', gridX: 2, gridY: 2, prereqs: ['TECH_POTTERY'] },
  { type: 'TECH_TRAPPING', label: 'Trapping', era: 'ERA_ANCIENT', gridX: 2, gridY: 4, prereqs: ['TECH_ANIMAL_HUSBANDRY'] },
  { type: 'TECH_THE_WHEEL', label: 'The Wheel', era: 'ERA_ANCIENT', gridX: 2, gridY: 6, prereqs: ['TECH_ANIMAL_HUSBANDRY', 'TECH_ARCHERY'] },
  { type: 'TECH_MASONRY', label: 'Masonry', era: 'ERA_ANCIENT', gridX: 2, gridY: 8, prereqs: ['TECH_MINING'] },
  { type: 'TECH_BRONZE_WORKING', label: 'Bronze Working', era: 'ERA_ANCIENT', gridX: 2, gridY: 9, prereqs: ['TECH_MINING'] },
  { type: 'TECH_OPTICS', label: 'Optics', era: 'ERA_CLASSICAL', gridX: 3, gridY: 0, prereqs: ['TECH_SAILING'] },
  { type: 'TECH_HORSEBACK_RIDING', label: 'Horseback Riding', era: 'ERA_CLASSICAL', gridX: 3, gridY: 4, prereqs: ['TECH_THE_WHEEL', 'TECH_TRAPPING'] },
  { type: 'TECH_MATHEMATICS', label: 'Mathematics', era: 'ERA_CLASSICAL', gridX: 3, gridY: 6, prereqs: ['TECH_THE_WHEEL'] },
  { type: 'TECH_CONSTRUCTION', label: 'Construction', era: 'ERA_CLASSICAL', gridX: 3, gridY: 8, prereqs: ['TECH_MASONRY', 'TECH_THE_WHEEL'] },
  { type: 'TECH_PHILOSOPHY', label: 'Philosophy', era: 'ERA_CLASSICAL', gridX: 4, gridY: 1, prereqs: ['TECH_CALENDAR', 'TECH_WRITING'] },
  { type: 'TECH_DRAMA', label: 'Drama and Poetry', era: 'ERA_CLASSICAL', gridX: 4, gridY: 2, prereqs: ['TECH_WRITING'] },
  { type: 'TECH_CURRENCY', label: 'Currency', era: 'ERA_CLASSICAL', gridX: 4, gridY: 6, prereqs: ['TECH_MATHEMATICS'] },
  { type: 'TECH_ENGINEERING', label: 'Engineering', era: 'ERA_CLASSICAL', gridX: 4, gridY: 7, prereqs: ['TECH_MATHEMATICS', 'TECH_CONSTRUCTION'] },
  { type: 'TECH_IRON_WORKING', label: 'Iron Working', era: 'ERA_CLASSICAL', gridX: 4, gridY: 9, prereqs: ['TECH_BRONZE_WORKING'] },
  { type: 'TECH_THEOLOGY', label: 'Theology', era: 'ERA_MEDIEVAL', gridX: 5, gridY: 1, prereqs: ['TECH_PHILOSOPHY', 'TECH_DRAMA'] },
  { type: 'TECH_CIVIL_SERVICE', label: 'Civil Service', era: 'ERA_MEDIEVAL', gridX: 5, gridY: 4, prereqs: ['TECH_DRAMA', 'TECH_HORSEBACK_RIDING', 'TECH_CURRENCY'] },
  { type: 'TECH_GUILDS', label: 'Guilds', era: 'ERA_MEDIEVAL', gridX: 5, gridY: 6, prereqs: ['TECH_CURRENCY'] },
  { type: 'TECH_METAL_CASTING', label: 'Metal Casting', era: 'ERA_MEDIEVAL', gridX: 5, gridY: 8, prereqs: ['TECH_ENGINEERING', 'TECH_IRON_WORKING'] },
  { type: 'TECH_COMPASS', label: 'Compass', era: 'ERA_MEDIEVAL', gridX: 6, gridY: 0, prereqs: ['TECH_OPTICS', 'TECH_THEOLOGY'] },
  { type: 'TECH_EDUCATION', label: 'Education', era: 'ERA_MEDIEVAL', gridX: 6, gridY: 2, prereqs: ['TECH_THEOLOGY', 'TECH_CIVIL_SERVICE'] },
  { type: 'TECH_CHIVALRY', label: 'Chivalry', era: 'ERA_MEDIEVAL', gridX: 6, gridY: 5, prereqs: ['TECH_CIVIL_SERVICE', 'TECH_GUILDS'] },
  { type: 'TECH_MACHINERY', label: 'Machinery', era: 'ERA_MEDIEVAL', gridX: 6, gridY: 7, prereqs: ['TECH_ENGINEERING', 'TECH_GUILDS'] },
  { type: 'TECH_PHYSICS', label: 'Physics', era: 'ERA_MEDIEVAL', gridX: 6, gridY: 8, prereqs: ['TECH_METAL_CASTING'] },
  { type: 'TECH_STEEL', label: 'Steel', era: 'ERA_MEDIEVAL', gridX: 6, gridY: 9, prereqs: ['TECH_METAL_CASTING'] },
  { type: 'TECH_ASTRONOMY', label: 'Astronomy', era: 'ERA_RENAISSANCE', gridX: 7, gridY: 1, prereqs: ['TECH_COMPASS', 'TECH_EDUCATION'] },
  { type: 'TECH_ACOUSTICS', label: 'Acoustics', era: 'ERA_RENAISSANCE', gridX: 7, gridY: 3, prereqs: ['TECH_EDUCATION'] },
  { type: 'TECH_BANKING', label: 'Banking', era: 'ERA_RENAISSANCE', gridX: 7, gridY: 5, prereqs: ['TECH_EDUCATION', 'TECH_CHIVALRY'] },
  { type: 'TECH_PRINTING_PRESS', label: 'Printing Press', era: 'ERA_RENAISSANCE', gridX: 7, gridY: 7, prereqs: ['TECH_MACHINERY', 'TECH_PHYSICS', 'TECH_CHIVALRY'] },
  { type: 'TECH_GUNPOWDER', label: 'Gunpowder', era: 'ERA_RENAISSANCE', gridX: 7, gridY: 9, prereqs: ['TECH_PHYSICS', 'TECH_STEEL'] },
  { type: 'TECH_NAVIGATION', label: 'Navigation', era: 'ERA_RENAISSANCE', gridX: 8, gridY: 1, prereqs: ['TECH_ASTRONOMY'] },
  { type: 'TECH_ARCHITECTURE', label: 'Architecture', era: 'ERA_RENAISSANCE', gridX: 8, gridY: 3, prereqs: ['TECH_ACOUSTICS', 'TECH_BANKING'] },
  { type: 'TECH_ECONOMICS', label: 'Economics', era: 'ERA_RENAISSANCE', gridX: 8, gridY: 5, prereqs: ['TECH_BANKING', 'TECH_PRINTING_PRESS'] },
  { type: 'TECH_METALLURGY', label: 'Metallurgy', era: 'ERA_RENAISSANCE', gridX: 8, gridY: 8, prereqs: ['TECH_GUNPOWDER', 'TECH_PRINTING_PRESS'] },
  { type: 'TECH_CHEMISTRY', label: 'Chemistry', era: 'ERA_RENAISSANCE', gridX: 8, gridY: 9, prereqs: ['TECH_GUNPOWDER'] },
  { type: 'TECH_ARCHAEOLOGY', label: 'Archaeology', era: 'ERA_INDUSTRIAL', gridX: 9, gridY: 1, prereqs: ['TECH_NAVIGATION', 'TECH_ARCHITECTURE'] },
  { type: 'TECH_SCIENTIFIC_THEORY', label: 'Scientific Theory', era: 'ERA_INDUSTRIAL', gridX: 9, gridY: 3, prereqs: ['TECH_ECONOMICS', 'TECH_ARCHITECTURE'] },
  { type: 'TECH_INDUSTRIALIZATION', label: 'Industrialization', era: 'ERA_INDUSTRIAL', gridX: 9, gridY: 5, prereqs: ['TECH_ECONOMICS'] },
  { type: 'TECH_RIFLING', label: 'Rifling', era: 'ERA_INDUSTRIAL', gridX: 9, gridY: 6, prereqs: ['TECH_ECONOMICS', 'TECH_METALLURGY'] },
  { type: 'TECH_MILITARY_SCIENCE', label: 'Military Science', era: 'ERA_INDUSTRIAL', gridX: 9, gridY: 8, prereqs: ['TECH_CHEMISTRY', 'TECH_METALLURGY'] },
  { type: 'TECH_FERTILIZER', label: 'Fertilizer', era: 'ERA_INDUSTRIAL', gridX: 9, gridY: 9, prereqs: ['TECH_CHEMISTRY'] },
  { type: 'TECH_BIOLOGY', label: 'Biology', era: 'ERA_INDUSTRIAL', gridX: 10, gridY: 1, prereqs: ['TECH_ARCHAEOLOGY', 'TECH_SCIENTIFIC_THEORY'] },
  { type: 'TECH_ELECTRICITY', label: 'Electricity', era: 'ERA_INDUSTRIAL', gridX: 10, gridY: 2, prereqs: ['TECH_SCIENTIFIC_THEORY'] },
  { type: 'TECH_STEAM_POWER', label: 'Steam Power', era: 'ERA_INDUSTRIAL', gridX: 10, gridY: 5, prereqs: ['TECH_RIFLING', 'TECH_INDUSTRIALIZATION', 'TECH_SCIENTIFIC_THEORY'] },
  { type: 'TECH_DYNAMITE', label: 'Dynamite', era: 'ERA_INDUSTRIAL', gridX: 10, gridY: 8, prereqs: ['TECH_FERTILIZER', 'TECH_MILITARY_SCIENCE'] },
  { type: 'TECH_REFRIGERATION', label: 'Refrigeration', era: 'ERA_MODERN', gridX: 11, gridY: 1, prereqs: ['TECH_ELECTRICITY', 'TECH_BIOLOGY'] },
  { type: 'TECH_RADIO', label: 'Radio', era: 'ERA_MODERN', gridX: 11, gridY: 2, prereqs: ['TECH_ELECTRICITY'] },
  { type: 'TECH_REPLACEABLE_PARTS', label: 'Replaceable Parts', era: 'ERA_MODERN', gridX: 11, gridY: 3, prereqs: ['TECH_STEAM_POWER', 'TECH_ELECTRICITY'] },
  { type: 'TECH_FLIGHT', label: 'Flight', era: 'ERA_MODERN', gridX: 11, gridY: 5, prereqs: ['TECH_STEAM_POWER'] },
  { type: 'TECH_RAILROAD', label: 'Railroad', era: 'ERA_MODERN', gridX: 11, gridY: 7, prereqs: ['TECH_STEAM_POWER', 'TECH_DYNAMITE'] },
  { type: 'TECH_PLASTIC', label: 'Plastics', era: 'ERA_MODERN', gridX: 12, gridY: 2, prereqs: ['TECH_RADIO', 'TECH_REPLACEABLE_PARTS'] },
  { type: 'TECH_ELECTRONICS', label: 'Electronics', era: 'ERA_MODERN', gridX: 12, gridY: 4, prereqs: ['TECH_REPLACEABLE_PARTS', 'TECH_FLIGHT'] },
  { type: 'TECH_BALLISTICS', label: 'Ballistics', era: 'ERA_MODERN', gridX: 12, gridY: 5, prereqs: ['TECH_RAILROAD', 'TECH_FLIGHT'] },
  { type: 'TECH_COMBUSTION', label: 'Combustion', era: 'ERA_MODERN', gridX: 12, gridY: 7, prereqs: ['TECH_RAILROAD'] },
  { type: 'TECH_PENICILIN', label: 'Penicillin', era: 'ERA_POSTMODERN', gridX: 13, gridY: 1, prereqs: ['TECH_REFRIGERATION', 'TECH_PLASTIC'] },
  { type: 'TECH_ATOMIC_THEORY', label: 'Atomic Theory', era: 'ERA_POSTMODERN', gridX: 13, gridY: 3, prereqs: ['TECH_PLASTIC', 'TECH_ELECTRONICS'] },
  { type: 'TECH_RADAR', label: 'Radar', era: 'ERA_POSTMODERN', gridX: 13, gridY: 5, prereqs: ['TECH_ELECTRONICS', 'TECH_BALLISTICS'] },
  { type: 'TECH_COMBINED_ARMS', label: 'Combined Arms', era: 'ERA_POSTMODERN', gridX: 13, gridY: 7, prereqs: ['TECH_BALLISTICS', 'TECH_COMBUSTION'] },
  { type: 'TECH_ECOLOGY', label: 'Ecology', era: 'ERA_POSTMODERN', gridX: 14, gridY: 1, prereqs: ['TECH_ATOMIC_THEORY', 'TECH_PENICILIN'] },
  { type: 'TECH_NUCLEAR_FISSION', label: 'Nuclear Fission', era: 'ERA_POSTMODERN', gridX: 14, gridY: 3, prereqs: ['TECH_ATOMIC_THEORY', 'TECH_RADAR'] },
  { type: 'TECH_ROCKETRY', label: 'Rocketry', era: 'ERA_POSTMODERN', gridX: 14, gridY: 5, prereqs: ['TECH_RADAR'] },
  { type: 'TECH_COMPUTERS', label: 'Computers', era: 'ERA_POSTMODERN', gridX: 14, gridY: 7, prereqs: ['TECH_RADAR', 'TECH_COMBINED_ARMS'] },
  { type: 'TECH_TELECOM', label: 'Telecommunications', era: 'ERA_FUTURE', gridX: 15, gridY: 1, prereqs: ['TECH_ECOLOGY'] },
  { type: 'TECH_MOBILE_TACTICS', label: 'Mobile Tactics', era: 'ERA_FUTURE', gridX: 15, gridY: 2, prereqs: ['TECH_ECOLOGY', 'TECH_NUCLEAR_FISSION'] },
  { type: 'TECH_ADVANCED_BALLISTICS', label: 'Advanced Ballistics', era: 'ERA_FUTURE', gridX: 15, gridY: 4, prereqs: ['TECH_NUCLEAR_FISSION', 'TECH_ROCKETRY'] },
  { type: 'TECH_SATELLITES', label: 'Satellites', era: 'ERA_FUTURE', gridX: 15, gridY: 5, prereqs: ['TECH_ROCKETRY'] },
  { type: 'TECH_ROBOTICS', label: 'Robotics', era: 'ERA_FUTURE', gridX: 15, gridY: 6, prereqs: ['TECH_ROCKETRY', 'TECH_COMPUTERS'] },
  { type: 'TECH_LASERS', label: 'Lasers', era: 'ERA_FUTURE', gridX: 15, gridY: 7, prereqs: ['TECH_COMPUTERS'] },
  { type: 'TECH_INTERNET', label: 'The Internet', era: 'ERA_FUTURE', gridX: 16, gridY: 0, prereqs: ['TECH_TELECOM'] },
  { type: 'TECH_GLOBALIZATION', label: 'Globalization', era: 'ERA_FUTURE', gridX: 16, gridY: 1, prereqs: ['TECH_TELECOM'] },
  { type: 'TECH_PARTICLE_PHYSICS', label: 'Particle Physics', era: 'ERA_FUTURE', gridX: 16, gridY: 2, prereqs: ['TECH_TELECOM', 'TECH_MOBILE_TACTICS', 'TECH_ADVANCED_BALLISTICS'] },
  { type: 'TECH_NUCLEAR_FUSION', label: 'Nuclear Fusion', era: 'ERA_FUTURE', gridX: 16, gridY: 5, prereqs: ['TECH_ADVANCED_BALLISTICS', 'TECH_SATELLITES', 'TECH_ROBOTICS'] },
  { type: 'TECH_NANOTECHNOLOGY', label: 'Nanotechnology', era: 'ERA_FUTURE', gridX: 16, gridY: 6, prereqs: ['TECH_ROBOTICS'] },
  { type: 'TECH_STEALTH', label: 'Stealth', era: 'ERA_FUTURE', gridX: 16, gridY: 7, prereqs: ['TECH_ROBOTICS', 'TECH_LASERS'] },
  { type: 'TECH_FUTURE_TECH', label: 'Future Tech', era: 'ERA_FUTURE', gridX: 17, gridY: 4, prereqs: ['TECH_INTERNET', 'TECH_GLOBALIZATION', 'TECH_PARTICLE_PHYSICS', 'TECH_NUCLEAR_FUSION', 'TECH_NANOTECHNOLOGY', 'TECH_STEALTH'] },
];

/** Base-game civilizations paired with their leader, for "borrow art from" pickers. */
export const BASE_CIVILIZATIONS: { civ: string; leader: string; label: string }[] = [
  { civ: 'CIVILIZATION_AMERICA', leader: 'LEADER_WASHINGTON', label: 'America (Washington)' },
  { civ: 'CIVILIZATION_ARABIA', leader: 'LEADER_HARUN_AL_RASHID', label: 'Arabia (Harun al-Rashid)' },
  { civ: 'CIVILIZATION_ASSYRIA', leader: 'LEADER_ASHURBANIPAL', label: 'Assyria (Ashurbanipal)' },
  { civ: 'CIVILIZATION_AUSTRIA', leader: 'LEADER_MARIA', label: 'Austria (Maria Theresa)' },
  { civ: 'CIVILIZATION_AZTEC', leader: 'LEADER_MONTEZUMA', label: 'Aztecs (Montezuma)' },
  { civ: 'CIVILIZATION_BABYLON', leader: 'LEADER_NEBUCHADNEZZAR', label: 'Babylon (Nebuchadnezzar II)' },
  { civ: 'CIVILIZATION_BRAZIL', leader: 'LEADER_PEDRO', label: 'Brazil (Pedro II)' },
  { civ: 'CIVILIZATION_BYZANTIUM', leader: 'LEADER_THEODORA', label: 'Byzantium (Theodora)' },
  { civ: 'CIVILIZATION_CARTHAGE', leader: 'LEADER_DIDO', label: 'Carthage (Dido)' },
  { civ: 'CIVILIZATION_CELTS', leader: 'LEADER_BOUDICCA', label: 'Celts (Boudicca)' },
  { civ: 'CIVILIZATION_CHINA', leader: 'LEADER_WU_ZETIAN', label: 'China (Wu Zetian)' },
  { civ: 'CIVILIZATION_DENMARK', leader: 'LEADER_HARALD', label: 'Denmark (Harald Bluetooth)' },
  { civ: 'CIVILIZATION_EGYPT', leader: 'LEADER_RAMESSES', label: 'Egypt (Ramesses II)' },
  { civ: 'CIVILIZATION_ENGLAND', leader: 'LEADER_ELIZABETH', label: 'England (Elizabeth)' },
  { civ: 'CIVILIZATION_ETHIOPIA', leader: 'LEADER_SELASSIE', label: 'Ethiopia (Haile Selassie)' },
  { civ: 'CIVILIZATION_FRANCE', leader: 'LEADER_NAPOLEON', label: 'France (Napoleon)' },
  { civ: 'CIVILIZATION_GERMANY', leader: 'LEADER_BISMARCK', label: 'Germany (Bismarck)' },
  { civ: 'CIVILIZATION_GREECE', leader: 'LEADER_ALEXANDER', label: 'Greece (Alexander)' },
  { civ: 'CIVILIZATION_HUNS', leader: 'LEADER_ATTILA', label: 'Huns (Attila)' },
  { civ: 'CIVILIZATION_INCA', leader: 'LEADER_PACHACUTI', label: 'Inca (Pachacuti)' },
  { civ: 'CIVILIZATION_INDIA', leader: 'LEADER_GANDHI', label: 'India (Gandhi)' },
  { civ: 'CIVILIZATION_INDONESIA', leader: 'LEADER_GAJAH_MADA', label: 'Indonesia (Gajah Mada)' },
  { civ: 'CIVILIZATION_IROQUOIS', leader: 'LEADER_HIAWATHA', label: 'Iroquois (Hiawatha)' },
  { civ: 'CIVILIZATION_JAPAN', leader: 'LEADER_ODA_NOBUNAGA', label: 'Japan (Oda Nobunaga)' },
  { civ: 'CIVILIZATION_KOREA', leader: 'LEADER_SEJONG', label: 'Korea (Sejong)' },
  { civ: 'CIVILIZATION_MAYA', leader: 'LEADER_PACAL', label: 'Maya (Pacal)' },
  { civ: 'CIVILIZATION_MONGOL', leader: 'LEADER_GENGHIS_KHAN', label: 'Mongolia (Genghis Khan)' },
  { civ: 'CIVILIZATION_MOROCCO', leader: 'LEADER_AHMAD_ALMANSUR', label: 'Morocco (Ahmad al-Mansur)' },
  { civ: 'CIVILIZATION_NETHERLANDS', leader: 'LEADER_WILLIAM', label: 'Netherlands (William)' },
  { civ: 'CIVILIZATION_OTTOMAN', leader: 'LEADER_SULEIMAN', label: 'Ottomans (Suleiman)' },
  { civ: 'CIVILIZATION_PERSIA', leader: 'LEADER_DARIUS', label: 'Persia (Darius I)' },
  { civ: 'CIVILIZATION_POLAND', leader: 'LEADER_CASIMIR', label: 'Poland (Casimir III)' },
  { civ: 'CIVILIZATION_POLYNESIA', leader: 'LEADER_KAMEHAMEHA', label: 'Polynesia (Kamehameha)' },
  { civ: 'CIVILIZATION_PORTUGAL', leader: 'LEADER_MARIA_I', label: 'Portugal (Maria I)' },
  { civ: 'CIVILIZATION_ROME', leader: 'LEADER_AUGUSTUS', label: 'Rome (Augustus Caesar)' },
  { civ: 'CIVILIZATION_RUSSIA', leader: 'LEADER_CATHERINE', label: 'Russia (Catherine)' },
  { civ: 'CIVILIZATION_SHOSHONE', leader: 'LEADER_POCATELLO', label: 'Shoshone (Pocatello)' },
  { civ: 'CIVILIZATION_SIAM', leader: 'LEADER_RAMKHAMHAENG', label: 'Siam (Ramkhamhaeng)' },
  { civ: 'CIVILIZATION_SONGHAI', leader: 'LEADER_ASKIA', label: 'Songhai (Askia)' },
  { civ: 'CIVILIZATION_SPAIN', leader: 'LEADER_ISABELLA', label: 'Spain (Isabella)' },
  { civ: 'CIVILIZATION_SWEDEN', leader: 'LEADER_GUSTAVUS_ADOLPHUS', label: 'Sweden (Gustavus Adolphus)' },
  { civ: 'CIVILIZATION_VENICE', leader: 'LEADER_ENRICO_DANDOLO', label: 'Venice (Enrico Dandolo)' },
  { civ: 'CIVILIZATION_ZULU', leader: 'LEADER_SHAKA', label: 'Zulus (Shaka)' },
];

/** The tables whose base-leader ranges are measured (DB_LEADER_RANGES): a leader's personality columns, goals and attitudes. */
export type LeaderRangeTable = 'Leaders' | 'Leader_Flavors' | 'Leader_MajorCivApproachBiases' | 'Leader_MinorCivApproachBiases';

/**
 * What the game's own leaders (the playable civilizations' 43; no barbarian, no city-state) set for one personality column,
 * goal or attitude: the smallest and largest value and how many of them set it, measured from the game's data by
 * tools/generate-civ5db.mjs. Undefined for one no game leader sets (a goal of this mod's own).
 */
export function baseLeaderRange(table: LeaderRangeTable, key: string): { min: number; max: number; leaders: number } | undefined {
  return DB_LEADER_RANGES[table][key];
}

/** "Base leaders use 2 to 8." ("Every base leader has 5." when they agree); '' for one no game leader sets. */
export function baseLeaderRangeWords(table: LeaderRangeTable, key: string): string {
  const r = baseLeaderRange(table, key);
  if (!r) return '';
  return r.min === r.max ? `Every leader of the game has ${r.min}.` : `The game’s leaders use ${r.min} to ${r.max}.`;
}

/** The span of a whole list (every goal, every attitude, the given personality columns) among the game's leaders. */
export function baseLeaderSpan(table: LeaderRangeTable, keys?: readonly string[]): { min: number; max: number } {
  const ranges = Object.entries(DB_LEADER_RANGES[table]).filter(([k]) => !keys || keys.includes(k)).map(([, r]) => r);
  return { min: Math.min(...ranges.map((r) => r.min)), max: Math.max(...ranges.map((r) => r.max)) };
}

/** Each entry with its base leaders' range after its hint. */
function withBaseRanges<T extends { type: string; hint: string }>(table: LeaderRangeTable, entries: T[]): T[] {
  return entries.map((e) => ({ ...e, hint: [e.hint, baseLeaderRangeWords(table, e.type)].filter(Boolean).join(' ') }));
}

/**
 * The AI's diplomatic stances toward other major civilizations
 * (Leader_MajorCivApproachBiases). A higher bias makes the leader lean toward
 * that stance; ~5 is neutral. Used to author a leader's diplomatic temperament
 * without touching Lua — purely an AI-behaviour knob.
 */
export const MAJOR_CIV_APPROACHES: { type: string; label: string; hint: string }[] = withBaseRanges('Leader_MajorCivApproachBiases', [
  { type: 'MAJOR_CIV_APPROACH_WAR', label: 'War', hint: 'Plans to attack.' },
  { type: 'MAJOR_CIV_APPROACH_HOSTILE', label: 'Hostile', hint: 'Unfriendly, but not at war.' },
  { type: 'MAJOR_CIV_APPROACH_DECEPTIVE', label: 'Deceptive', hint: 'Acts friendly while planning against you.' },
  { type: 'MAJOR_CIV_APPROACH_GUARDED', label: 'Guarded', hint: 'Wary and defensive.' },
  { type: 'MAJOR_CIV_APPROACH_AFRAID', label: 'Afraid', hint: 'Gives in to stronger civilizations.' },
  { type: 'MAJOR_CIV_APPROACH_FRIENDLY', label: 'Friendly', hint: 'Seeks good relations.' },
  { type: 'MAJOR_CIV_APPROACH_NEUTRAL', label: 'Neutral', hint: 'No strong feeling either way.' },
]);

/** The AI's stances toward city-states (Leader_MinorCivApproachBiases). */
export const MINOR_CIV_APPROACHES: { type: string; label: string; hint: string }[] = withBaseRanges('Leader_MinorCivApproachBiases', [
  { type: 'MINOR_CIV_APPROACH_IGNORE', label: 'Ignore', hint: 'Leaves them alone.' },
  { type: 'MINOR_CIV_APPROACH_FRIENDLY', label: 'Friendly', hint: 'Courts them with gifts.' },
  { type: 'MINOR_CIV_APPROACH_PROTECTIVE', label: 'Protective', hint: 'Defends them.' },
  { type: 'MINOR_CIV_APPROACH_CONQUEST', label: 'Conquest', hint: 'Captures them.' },
  { type: 'MINOR_CIV_APPROACH_BULLY', label: 'Bully', hint: 'Demands tribute from them.' },
]);

/**
 * The leader personality boxes (Leaders columns), with what each means to a
 * player and base leaders that show its range. Every example is listed in
 * the CITED array of ./tableFields/traits.ts, so tests/cited-values.test.ts
 * checks it against docs/reference/civ5db/Leaders.csv. Base leaders use 1 to
 * 9; 5 is typical.
 */
export const PERSONALITY_FIELDS: {
  column: string;
  /** The new leader's starting value (6 or 5 on the game's 1–10 scale), written while its box is not set. */
  start: number;
  label: string;
  hint: string;
  /** Set when the game never uses it (ColumnNoEffect). */
  noEffect?: string;
  examples: { leader: string; value: number }[];
}[] = [
  { column: 'VictoryCompetitiveness', start: 6, label: 'Victory competitiveness', hint: 'How hard it works against anyone close to winning. Gandhi 2, Shaka 8.', examples: [{ leader: 'LEADER_GANDHI', value: 2 }, { leader: 'LEADER_SHAKA', value: 8 }] },
  { column: 'WonderCompetitiveness', start: 6, label: 'Wonder competitiveness', hint: 'How much it resents you building wonders it wants. Ramesses 9.', examples: [{ leader: 'LEADER_RAMESSES', value: 9 }] },
  { column: 'MinorCivCompetitiveness', start: 5, label: 'City-state competitiveness', hint: 'How much it resents you befriending the city-states it wants. Maria Theresa 8.', examples: [{ leader: 'LEADER_MARIA', value: 8 }] },
  { column: 'Boldness', start: 6, label: 'Boldness', hint: /* CvGrandStrategyAI.cpp 408, CvMilitaryAI.cpp 2177, CvSiteEvaluationClasses.cpp 662, CvDealAI.cpp 324 */ 'Higher: more conquest, more units, fewer demands met.\nIt also settles closer to rivals. Napoleon 9, Gandhi 2.', examples: [{ leader: 'LEADER_NAPOLEON', value: 9 }, { leader: 'LEADER_GANDHI', value: 2 }] },
  { column: 'DiploBalance', start: 6, label: `Diplomatic balance ${WORDS.noEffectTag}`, /* CvDiplomacyAI.cpp 1800 stores it; only the log (24061) reads it */ hint: 'The game stores it and never uses it: no leader teams up because of it. Bismarck 8.', noEffect: 'the game stores it and never uses it', examples: [{ leader: 'LEADER_BISMARCK', value: 8 }] },
  { column: 'WarmongerHate', start: 6, label: 'Warmonger hate', hint: 'How much it dislikes civilizations that conquer cities. Montezuma 1, Haile Selassie 8.', examples: [{ leader: 'LEADER_MONTEZUMA', value: 1 }, { leader: 'LEADER_SELASSIE', value: 8 }] },
  { column: 'DenounceWillingness', start: 5, label: 'Willingness to denounce', hint: 'How readily it publicly condemns others. Shaka 8.', examples: [{ leader: 'LEADER_SHAKA', value: 8 }] },
  { column: 'DoFWillingness', start: 6, label: 'Willingness to befriend', hint: 'How readily it offers friendship. Gandhi 8, Montezuma 3.', examples: [{ leader: 'LEADER_GANDHI', value: 8 }, { leader: 'LEADER_MONTEZUMA', value: 3 }] },
  { column: 'Loyalty', start: 6, label: 'Loyalty', hint: 'How likely it is to stay loyal to its friends. Shaka 8, Napoleon 3.', examples: [{ leader: 'LEADER_SHAKA', value: 8 }, { leader: 'LEADER_NAPOLEON', value: 3 }] },
  { column: 'Neediness', start: 5, label: 'Neediness', hint: 'How much it expects from its friends. Haile Selassie 7.', examples: [{ leader: 'LEADER_SELASSIE', value: 7 }] },
  { column: 'Forgiveness', start: 5, label: 'Forgiveness', hint: /* CvDiplomacyAI.cpp 19722, its only use */ 'Towards a friend who will not denounce someone it dislikes.\nNothing else uses it: how long it remembers other things is fixed. Theodora 7, Darius 3.', examples: [{ leader: 'LEADER_THEODORA', value: 7 }, { leader: 'LEADER_DARIUS', value: 3 }] },
  { column: 'Chattiness', start: 5, label: 'Chattiness', hint: 'How often it contacts you. Theodora 8.', examples: [{ leader: 'LEADER_THEODORA', value: 8 }] },
  { column: 'Meanness', start: 5, label: 'Meanness', hint: /* CvDiplomacyAI.cpp 14168, 14236, 14498, 14583 */ 'Higher: more sharp words, not more demands.\nThey come after you befriend its enemy or denounce its friend; it gloats when it does the same to you. Shaka 8, Gandhi 3.', examples: [{ leader: 'LEADER_SHAKA', value: 8 }, { leader: 'LEADER_GANDHI', value: 3 }] },
];

/**
 * Featured free promotions for the unit editor, with effect summaries a
 * type name can't carry. A curated subset of DB_PROMOTIONS (the full
 * 214-entry catalog in ./civ5db.generated.ts), which the editor offers
 * under "all promotions".
 */
export const COMMON_PROMOTIONS: NamedType[] = [
  { type: 'PROMOTION_DRILL_1', label: 'Drill I (+rough terrain combat)' },
  { type: 'PROMOTION_SHOCK_1', label: 'Shock I (+open terrain combat)' },
  { type: 'PROMOTION_ACCURACY_1', label: 'Accuracy I (+ranged attack on open terrain)' },
  { type: 'PROMOTION_BARRAGE_1', label: 'Barrage I (+ranged attack on rough terrain)' },
  { type: 'PROMOTION_COVER_1', label: 'Cover I (+defence against ranged)' },
  { type: 'PROMOTION_MEDIC', label: 'Medic (heals adjacent units)' },
  { type: 'PROMOTION_SCOUTING_1', label: 'Scouting I (+1 sight)' },
  { type: 'PROMOTION_MOBILITY', label: 'Mobility (+1 movement)' },
  { type: 'PROMOTION_AMPHIBIOUS', label: 'Amphibious (no attack penalty from sea/river)' },
  { type: 'PROMOTION_MARCH', label: 'March (heal every turn)' },
  { type: 'PROMOTION_BLITZ', label: 'Blitz (extra attacks)' },
  { type: 'PROMOTION_IGNORE_TERRAIN_COST', label: 'Ignore terrain cost' },
];

/**
 * Icon atlas size sets. Each new icon is emitted at every size the game's UI
 * may request; missing sizes show up as missing-texture pink in game.
 *
 * Colour atlases have 256/128/80/64/48/45/32 and alpha atlases
 * 256/128/80/64/48/32/24/16: the game's own sizes and a few more. Leader
 * portraits have the sizes of the colour atlas.
 */
export const ATLAS_SIZES = {
  /** Civ color icons, leader portraits, unit/building icons. */
  standard: [256, 128, 80, 64, 48, 45, 32],
  /**
   * Technology icons. The tech tree screen requests 214px: the game's own tech
   * atlases (e.g. TECH_ATLAS_DLC_07) have
   * 256/214/128/80/64/45 — and notably no 32.
   */
  tech: [256, 214, 128, 80, 64, 45],
  /** Civ "alpha" symbol (white silhouette) icons. */
  alpha: [256, 128, 80, 64, 48, 32, 24, 16],
  /** A religion's symbol (white on transparent), the sizes of the game's RELIGION_ATLAS_WHITE (IconTextureAtlases). */
  religion: [128, 80, 64, 48, 32, 24, 16],
  /**
   * A game civilization's own symbol (a change): every size of the game's symbol atlases but 45 (only Brave New World's
   * has it, so no screen asks for it), and no 256 (none has it): a symbol alone is a 5x5 grid, 1280 px across at 256.
   */
  symbol: [128, 80, 64, 48, 32, 24, 16],
  /** A game policy's own icon once adopted (a change): the game's adopted-policy atlases hold 64 only. */
  adopted: [64],
  /** Unit flag symbols (white-on-transparent, shown on the unit's map flag). */
  unitFlag: [32],
};

/**
 * The stat columns per change area, shown as boxes on the Basics tab of the
 * "Change something already in the game" editor, in this order. Only the
 * columns: their words (label, hint, limits, scale) are the column's own, from
 * the one word source (tableFields `columnWords`: the table's groups, its
 * featured columns' `words`, or tableFields/changeOnly.ts), so a new item's box
 * and a change's say the same; a column with no words fails at
 * load. Unique abilities and leaders have none: their typed groups
 * (tableFields/traits.ts, tableFields/leaders.ts) hold every column.
 */
export const TWEAK_QUICK_FIELDS: Partial<Record<string, readonly string[]>> = {
  unit: ['Combat', 'RangedCombat', 'Range', 'Moves', 'Cost'],
  building: ['Cost', 'GoldMaintenance', 'Happiness', 'Defense'],
  technology: ['Cost'],
  // The score an end-of-game rank needs.
  historicRanking: ['LeaderScore'],
  policy: ['GreatPeopleRateModifier', 'WonderProductionModifier'],
  belief: ['HappinessPerCity', 'WonderProductionModifier', 'CityGrowthModifier'],
  resource: ['Happiness'],
  improvement: ['DefenseModifier', 'PillageGold'],
  promotion: ['CombatPercent', 'CityAttack', 'MovesChange', 'VisibilityChange'],
  era: ['ResearchPercent', 'GrowthPercent', 'TrainPercent', 'ConstructPercent', 'StartingGold'],
  gameSpeed: ['GrowthPercent', 'TrainPercent', 'ConstructPercent', 'ResearchPercent', 'CulturePercent', 'GoldenAgePercent'],
  handicap: ['HappinessDefault', 'ResearchPercent', 'BarbarianBonus', 'AIBarbarianBonus'],
  // docs/reference/game-code/projects.md P10.
  project: ['Cost'],
  specialist: ['GreatPeopleRateChange', 'CulturePerTurn'],
  // CvPlot::getBuildTime, CvPlayer::getBuildCost; docs/reference/game-code/.
  build: ['Time', 'Cost', 'CostIncreasePerImprovement'],
  feature: ['Movement', 'Defense', 'InBorderHappiness'],
  // docs/reference/game-code/religions-great-works-routes.md, Part 8: tiles per move and upkeep; the speed
  // limit and the Advanced Start price are in a fold of their own (tweaks.ts).
  route: ['Movement', 'GoldMaintenance'],
  // docs/reference/game-code/setup-lists-and-strategies.md: a yield's tile rules, a map size's
  // setup and costs, the timer of timed turns; their other boxes are in folds of their own (tweaks.ts).
  yield: ['HillsChange', 'LakeChange', 'CityChange', 'MinCity'],
  worldSize: ['DefaultPlayers', 'DefaultMinorCivs'],
  turnTimer: ['BaseTime', 'CityResource', 'UnitResource'],
};

/** The headings the common rules are grouped under in the Global rules tab. */
type DefineGroup = 'Cities' | 'Growth and happiness' | 'Combat' | 'Culture and policies' | 'Religion' | 'Gold' | 'The game';

/**
 * Featured global rules (Defines table): the rules "A few to start with" shows first, each with its heading and, for a rule
 * the game stores in hundredths, the scale the box takes it in (the box takes whole points). Their words are in the one
 * word source of the rules, defineWords.ts RULE_WORDS. Names verified against
 * docs/reference/civ5db/Defines.csv and test-locked against DB_DEFINES; every value a hint states is in the CITED array
 * of ./childTables/tweaks.ts. The editor offers the rest of the 1,700-row table by goal.
 */
export const COMMON_DEFINES: { name: string; group: DefineGroup; scale?: number; fraction?: boolean }[] = [
  { name: 'MIN_CITY_RANGE', group: 'Cities' },
  { name: 'INITIAL_CITY_POPULATION', group: 'Cities' },
  { name: 'CITY_STRENGTH_DEFAULT', group: 'Cities', scale: 100 },
  { name: 'MAX_CITY_HIT_POINTS', group: 'Cities' },
  { name: 'CITY_HIT_POINTS_HEALED_PER_TURN', group: 'Cities' },
  { name: 'CITY_ATTACK_RANGE', group: 'Cities' },
  { name: 'BASE_CITY_GROWTH_THRESHOLD', group: 'Growth and happiness' },
  { name: 'CITY_GROWTH_MULTIPLIER', group: 'Growth and happiness', fraction: true },
  { name: 'CITY_GROWTH_EXPONENT', group: 'Growth and happiness', fraction: true },
  { name: 'FOOD_CONSUMPTION_PER_POPULATION', group: 'Growth and happiness' },
  { name: 'UNHAPPINESS_PER_CITY', group: 'Growth and happiness' },
  { name: 'UNHAPPINESS_PER_POPULATION', group: 'Growth and happiness' },
  { name: 'GOLDEN_AGE_LENGTH', group: 'Growth and happiness' },
  { name: 'GOLDEN_AGE_BASE_THRESHOLD_HAPPINESS', group: 'Growth and happiness' },
  { name: 'HAPPINESS_PER_NATURAL_WONDER', group: 'Growth and happiness' },
  { name: 'MAX_HIT_POINTS', group: 'Combat' },
  { name: 'BARBARIAN_MAX_XP_VALUE', group: 'Combat' },
  { name: 'GREAT_GENERALS_THRESHOLD', group: 'Combat' },
  { name: 'EMBARKED_UNIT_MOVEMENT', group: 'Combat' },
  { name: 'BASE_POLICY_COST', group: 'Culture and policies' },
  { name: 'POLICY_COST_EXPONENT', group: 'Culture and policies', fraction: true },
  { name: 'CULTURE_COST_FIRST_PLOT', group: 'Culture and policies' },
  { name: 'RELIGION_MIN_FAITH_FIRST_PANTHEON', group: 'Religion' },
  { name: 'RELIGION_MIN_FAITH_FIRST_PROPHET', group: 'Religion' },
  { name: 'GOLD_PURCHASE_GOLD_PER_PRODUCTION', group: 'Gold' },
  { name: 'PLOT_BASE_COST', group: 'Gold' },
  { name: 'START_YEAR', group: 'The game' },
];

export const YIELD_TYPES: NamedType[] = [
  { type: 'YIELD_FOOD', label: 'Food' },
  { type: 'YIELD_PRODUCTION', label: 'Production' },
  { type: 'YIELD_GOLD', label: 'Gold' },
  { type: 'YIELD_SCIENCE', label: 'Science' },
  { type: 'YIELD_CULTURE', label: 'Culture' },
  { type: 'YIELD_FAITH', label: 'Faith' },
];

/**
 * The values of Units.CivilianAttackPriority (no table of its own; these are
 * the three the base units use: 15 High, 7 Low, 1 High early in the game).
 */
export const CIVILIAN_ATTACK_PRIORITIES: NamedType[] = [
  { type: 'CIVILIAN_ATTACK_PRIORITY_HIGH', label: 'High' },
  { type: 'CIVILIAN_ATTACK_PRIORITY_HIGH_EARLY_GAME_ONLY', label: 'High, early in the game only' },
  { type: 'CIVILIAN_ATTACK_PRIORITY_LOW', label: 'Low' },
];

/**
 * The base terrains a worked tile can be (from the Terrains table). Used by the
 * Building "yields from worked terrain" editor (Building_TerrainYieldChanges).
 * Mountains are omitted: they can't be worked, so a terrain-yield row on them
 * does nothing.
 */
export const TERRAIN_TYPES: (NamedType & { water?: true })[] = [
  { type: 'TERRAIN_GRASS', label: 'Grassland' },
  { type: 'TERRAIN_PLAINS', label: 'Plains' },
  { type: 'TERRAIN_DESERT', label: 'Desert' },
  { type: 'TERRAIN_TUNDRA', label: 'Tundra' },
  { type: 'TERRAIN_SNOW', label: 'Snow' },
  // Sea terrains: an improvement on them is a sea improvement, built from a boat
  // (the base Fishing Boats and Offshore Platform list only these two).
  { type: 'TERRAIN_COAST', label: 'Coast', water: true },
  { type: 'TERRAIN_OCEAN', label: 'Ocean', water: true },
];

/** The sea terrains of {@link TERRAIN_TYPES} (Coast, Ocean). */
export const WATER_TERRAINS: ReadonlySet<string> = new Set(TERRAIN_TYPES.filter((t) => t.water).map((t) => t.type));

/**
 * The great-person specialists a building can house or reward. Used by the
 * Building editor's specialist slots (Buildings.SpecialistType) and per-
 * specialist yields (Building_SpecialistYieldChanges). The unemployed
 * SPECIALIST_CITIZEN is omitted: buildings don't grant citizen slots.
 */
export const SPECIALIST_TYPES: NamedType[] = [
  { type: 'SPECIALIST_SCIENTIST', label: 'Scientist' },
  { type: 'SPECIALIST_MERCHANT', label: 'Merchant' },
  { type: 'SPECIALIST_ENGINEER', label: 'Engineer' },
  { type: 'SPECIALIST_ARTIST', label: 'Artist' },
  { type: 'SPECIALIST_WRITER', label: 'Writer' },
  { type: 'SPECIALIST_MUSICIAN', label: 'Musician' },
];

/**
 * The Great Work slot kinds a building can hold (Buildings.GreatWorkSlotType).
 * Used by the Building editor — the way the Museum holds Art, the Opera House
 * Music, and a Library-style building Writing.
 */
export const GREAT_WORK_SLOT_TYPES: NamedType[] = [
  { type: 'GREAT_WORK_SLOT_LITERATURE', label: 'Writing' },
  { type: 'GREAT_WORK_SLOT_ART_ARTIFACT', label: 'Art or Artifact' },
  { type: 'GREAT_WORK_SLOT_MUSIC', label: 'Music' },
];

/**
 * Resource classes (Resources.ResourceClassType) a custom resource can belong
 * to, named as the resource editor's "Kind of resource" choice names them (one
 * list: tweaks read it too). `hint` says what the kind does, with base
 * resources of that class (Resources.csv): Wheat bonus, Silk luxury, Iron and
 * Horses RESOURCECLASS_RUSH, Coal and Oil RESOURCECLASS_MODERN.
 */
export const RESOURCE_CLASSES: (NamedType & { hint: string })[] = [
  { type: 'RESOURCECLASS_BONUS', label: 'Bonus', hint: 'extra yields only (Wheat)' },
  { type: 'RESOURCECLASS_LUXURY', label: 'Luxury', hint: 'makes your empire happy (Silk)' },
  { type: 'RESOURCECLASS_RUSH', label: 'Strategic, early', hint: 'needed for some units (Iron, Horses)' },
  { type: 'RESOURCECLASS_MODERN', label: 'Strategic, late', hint: 'needed for later units and buildings (Coal, Oil)' },
];

/**
 * Start-bias region types (Civilization_Start_Region_Priority / _Avoid): broad
 * terrain regions a civ can prefer or avoid starting in. From the Regions table
 * (docs/reference/civ5db/Regions.csv), minus REGION_UNDEFINED and REGION_HYBRID,
 * which the map script uses for mixed land and no base civ asks for.
 */
export const REGION_TYPES: NamedType[] = [
  { type: 'REGION_GRASS', label: 'Grassland' },
  { type: 'REGION_PLAINS', label: 'Plains' },
  { type: 'REGION_DESERT', label: 'Desert' },
  { type: 'REGION_TUNDRA', label: 'Tundra' },
  { type: 'REGION_HILLS', label: 'Hills' },
  { type: 'REGION_FOREST', label: 'Forest' },
  { type: 'REGION_JUNGLE', label: 'Jungle' },
];

/** One-line guidance for the leader-flavour inputs (matches the generator's unset = 5). */
export const LEADER_FLAVOR_GUIDANCE = `How much a computer player cares about each goal: 0 ignores it, 10 is an obsession. A box left empty is written as 5. The game’s leaders use ${baseLeaderSpan('Leader_Flavors').min} to ${baseLeaderSpan('Leader_Flavors').max}; for example, Montezuma has Offence 9 and Darius 3. Each box says what the game’s leaders use for that goal.`;

/**
 * The AI strategy flavours most worth setting on a leader (Leader_Flavors
 * weights the AI's playstyle: how keen it is on offense, science, expansion,
 * and so on). Every base-game leader sets all 38 flavours in DB_FLAVORS but
 * Pocatello (four missing) and Harun al-Rashid (one); the measured range of each is
 * DB_LEADER_RANGES. The engine reads a flavour with no row as 0, "never"
 * (CvDatabaseUtility.cpp 218-249, and CvFlavorManager.cpp 454-458 leaves a 0
 * unrandomised). 5CAM therefore writes the full set for a custom leader: a flavour
 * left unset is written as 5, neutral. These are the
 * strategic dials shown first; the rest (trade-route, air and nuclear
 * flavours) are under "Other flavours".
 */
export const COMMON_LEADER_FLAVORS: { type: string; label: string; hint: string }[] = withBaseRanges('Leader_Flavors', [
  { type: 'FLAVOR_OFFENSE', label: 'Offence', hint: 'Attacking and conquest.' },
  { type: 'FLAVOR_DEFENSE', label: 'Defence', hint: 'Defending its cities: defensive units and walls.' },
  { type: 'FLAVOR_MILITARY_TRAINING', label: 'Military training', hint: 'Military buildings and promoting its units.' },
  { type: 'FLAVOR_EXPANSION', label: 'Expansion', hint: 'Founding new cities.' },
  { type: 'FLAVOR_GROWTH', label: 'Growth', hint: 'Food and bigger cities.' },
  { type: 'FLAVOR_PRODUCTION', label: 'Production', hint: 'Production and building things.' },
  { type: 'FLAVOR_GOLD', label: 'Gold', hint: 'Gold and trade.' },
  { type: 'FLAVOR_SCIENCE', label: 'Science', hint: 'Research.' },
  { type: 'FLAVOR_CULTURE', label: 'Culture', hint: 'Culture and social policies.' },
  { type: 'FLAVOR_HAPPINESS', label: 'Happiness', hint: 'Keeping its people content.' },
  { type: 'FLAVOR_RELIGION', label: 'Religion', hint: 'Faith and founding a religion.' },
  { type: 'FLAVOR_DIPLOMACY', label: 'Diplomacy', hint: 'City-states and the World Congress.' },
  { type: 'FLAVOR_ESPIONAGE', label: 'Espionage', hint: 'Spies.' },
  { type: 'FLAVOR_GREAT_PEOPLE', label: 'Great People', hint: 'Earning Great People.' },
  { type: 'FLAVOR_WONDER', label: 'Wonders', hint: 'Building world wonders.' },
  { type: 'FLAVOR_NAVAL', label: 'Naval', hint: 'Ships and power at sea.' },
]);

/** The game's American spellings, in the British the app uses everywhere (BANNED_VISIBLE). */
export function britishSpelling(text: string): string {
  return text.replace(/Defense/g, 'Defence').replace(/defense/g, 'defence').replace(/Offense/g, 'Offence').replace(/offense/g, 'offence');
}

/**
 * Every AI goal (the Flavors table) by the name the app shows: the label of
 * the leader's own boxes where there is one ("Offence", "Wonders"), else the
 * game's name in British spelling ("City Defence"). Pickers, a change to a
 * game leader's AI priorities and the preview all read this list, so the
 * "Offence" box and the "Offence" row agree.
 */
export const FLAVOR_NAMES: { type: string; label: string }[] = DB_FLAVORS.map((f) => ({
  type: f.type,
  label: COMMON_LEADER_FLAVORS.find((c) => c.type === f.type)?.label ?? britishSpelling(f.label),
}));

/**
 * Where a building may be placed: the boolean Buildings column of each rule and
 * a plain-English label. Used by the Building editor's placement requirements
 * (a coastal Harbor, a mountain-adjacent Machu Picchu). Each is a column of the
 * building's `columns` (format 9; `placementRules` and a `placement` list until
 * format 8), three-way: Require writes 1, Not required writes 0 (clearing a rule
 * the copied building had), absent keeps the copy's.
 */
export const BUILDING_PLACEMENTS: { column: string; label: string; hint: string }[] = [
  { column: 'Water', label: 'Coastal', hint: 'Only buildable in a city beside a body of water of at least 10 tiles.\nFor small lakes too, set “Smallest body of water that counts” below to 0.' },
  { column: 'River', label: 'On a river', hint: 'Only buildable in a city founded on a river.' },
  { column: 'FreshWater', label: 'Fresh water', hint: 'Only buildable in a city with fresh water: a river, lake or oasis.' },
  { column: 'NearbyMountainRequired', label: 'Mountain within 2 tiles', hint: 'Requires a mountain within 2 tiles of the city, inside your territory, like Machu Picchu.' },
];

/**
 * The looks a civilization's cities can take: the sets of art style, prefix and
 * suffix the game's civilizations use
 * (Civilizations.csv; docs/reference/game-code/civilization-starts.md C3-C4). Art only: the game's code
 * hands them to the game's drawing and nothing else. One pick sets all three.
 */
export const CITY_LOOKS: { id: string; label: string; type: string; prefix: string; suffix: string; like: string }[] = [
  { id: 'european', label: 'European', type: 'ARTSTYLE_EUROPEAN', prefix: 'EUROPEAN', suffix: '_EURO', like: 'England, France, Germany' },
  { id: 'european-south', label: 'Southern European', type: 'ARTSTYLE_EUROPEAN', prefix: 'EUROPEAN', suffix: '_MED', like: 'Spain' },
  { id: 'african', label: 'African and Middle Eastern', type: 'ARTSTYLE_MIDDLE_EAST', prefix: 'AFRICAN', suffix: '_AFRI', like: 'Arabia, Egypt, the Zulus' },
  { id: 'middle-east-old', label: 'Ancient Middle Eastern', type: 'ARTSTYLE_MIDDLE_EAST', prefix: 'MEDITERRANEAN', suffix: '_MED', like: 'Babylon, Assyria' },
  { id: 'asian', label: 'Asian', type: 'ARTSTYLE_ASIAN', prefix: 'ASIAN', suffix: '_ASIA', like: 'China, Japan, India' },
  { id: 'asian-med', label: 'Asian, Mediterranean variant', type: 'ARTSTYLE_ASIAN', prefix: 'ASIAN', suffix: '_MED', like: 'Mongolia' },
  { id: 'native-american', label: 'Native American', type: 'ARTSTYLE_SOUTH_AMERICA', prefix: 'AMERICAN', suffix: '_AMER', like: 'the Aztecs, the Inca, the Iroquois' },
  { id: 'greco-roman', label: 'Greek and Roman', type: 'ARTSTYLE_GRECO_ROMAN', prefix: 'MEDITERRANEAN', suffix: '_MED', like: 'Greece, Rome, Carthage' },
  { id: 'polynesian', label: 'Polynesian', type: 'ARTSTYLE_POLYNESIAN', prefix: 'ASIAN', suffix: '_MED', like: 'Polynesia' },
];

/** The one list of city looks a picker offers (a new civilization's and a change's): "European (like England, France, Germany)", with the columns each sets. */
export const CITY_LOOK_OPTIONS: { value: string; label: string; values: { ArtStyleType: string; ArtStyleSuffix: string; ArtStylePrefix: string } }[] = CITY_LOOKS.map((l) => ({
  value: l.id,
  label: `${l.label} (like ${l.like})`,
  values: { ArtStyleType: l.type, ArtStyleSuffix: l.suffix, ArtStylePrefix: l.prefix },
}));

/** The words of an art style and of a suffix's variant, for the city-states' own looks. */
const STYLE_WORDS: Readonly<Record<string, string>> = {
  ARTSTYLE_EUROPEAN: 'European',
  ARTSTYLE_MIDDLE_EAST: 'Middle Eastern',
  ARTSTYLE_ASIAN: 'Asian',
  ARTSTYLE_SOUTH_AMERICA: 'Native American',
  ARTSTYLE_GRECO_ROMAN: 'Greek and Roman',
  ARTSTYLE_POLYNESIAN: 'Polynesian',
};
const VARIANT_WORDS: Readonly<Record<string, string>> = { _EURO: 'European', _MED: 'Mediterranean', _ASIA: 'Asian', _AFRI: 'African', _AMER: 'Native American' };

/**
 * A city-state's city looks (engine art, CvDllMinorCivInfo.h 33-36): every civilization's, then the sets only
 * the game's city-states use (MinorCivilizations.csv: Jerusalem's Middle Eastern with the Asian variant, Vatican City's,
 * Zanzibar's), each named after the city-states that have it.
 */
export const CITY_STATE_LOOK_OPTIONS: typeof CITY_LOOK_OPTIONS = [
  ...CITY_LOOK_OPTIONS,
  ...DB_CITY_STATE_LOOKS.filter((l) => !CITY_LOOKS.some((c) => c.type === l.type && c.suffix === l.suffix && c.prefix === l.prefix)).map((l) => ({
    value: `city-state-${l.type.replace(/^ARTSTYLE_/, '').toLowerCase()}${l.suffix.toLowerCase()}`,
    label: `${STYLE_WORDS[l.type] ?? l.type}, ${VARIANT_WORDS[l.suffix] ?? l.suffix} variant (like ${l.like})`,
    values: { ArtStyleType: l.type, ArtStyleSuffix: l.suffix, ArtStylePrefix: l.prefix },
  })),
];

/** The columns a city look sets together. */
export const CITY_LOOK_COLUMNS = ['ArtStyleType', 'ArtStyleSuffix', 'ArtStylePrefix'] as const;

/** The city look a row's ArtStyle columns name (all three, as one of CITY_LOOKS), or undefined. */
export function cityLookOf(columns: Readonly<Record<string, unknown>>): (typeof CITY_LOOKS)[number] | undefined {
  return CITY_LOOKS.find((l) => columns.ArtStyleType === l.type && columns.ArtStyleSuffix === l.suffix && columns.ArtStylePrefix === l.prefix);
}

/** Resources.ResourceUsage by resource class, as every base resource of the class has it: a new resource's class sets it (generate/resource.ts). */
export const RESOURCE_USAGE_BY_CLASS: Record<string, number> = {
  RESOURCECLASS_BONUS: 0,
  RESOURCECLASS_RUSH: 1,
  RESOURCECLASS_MODERN: 1,
  RESOURCECLASS_LUXURY: 2,
};
