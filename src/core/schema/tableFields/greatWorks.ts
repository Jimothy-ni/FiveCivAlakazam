/**
 * The GreatWorks table's friendly fields: a new Great Work, written fresh. Its kind, where an
 * artifact is dug up and its era, and whether a writing is found only by archaeologists are boxes of its row; the app
 * writes its identity, name, words, picture and sound (MANAGED_COLUMNS). Every hint is from the game's code
 * (docs/reference/game-code/religions-great-works-routes.md, Parts 2 and 3, W4-W10); the base values they cite are in CITED.
 * No change area: the game's own works are never renamed or removed (W2).
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, ColumnChoices, TableFields } from './types';
import { f, pick } from './build';
import { DIG_SITE_KINDS, OFFERED_GREAT_WORK_KINDS } from '../greatWorks';
import { ERAS } from '../civ5data';

/** The editor's one tab. */
export const GREAT_WORK_TABS = { basics: 'basics' } as const;

/** The kinds a new one may be: writing, music, artifact and painting. */
export const GREAT_WORK_KIND_CHOICES: ColumnChoices = { options: OFFERED_GREAT_WORK_KINDS.map((k) => ({ value: k.type, label: k.label })) };

/** The kinds of dig site an artifact is found at. */
const DIG_SITE_CHOICES: ColumnChoices = { options: DIG_SITE_KINDS.map((k) => ({ value: k.type, label: k.label })) };

/** The game's eras, for an artifact's (the editor marks the ones only some games have dig sites of). */
const ARTIFACT_ERA_CHOICES: ColumnChoices = { options: ERAS.map((e) => ({ value: e.type, label: e.label })) };

export const GREAT_WORKS_FIELDS: TableFields = {
  // The app writes its identity, its name (Description), words (Quote) and picture (Image: a painting's own, else the
  // background of its kind) from its boxes.
  featured: ['ID', 'Type', 'Description', 'Quote', 'Image', 'Audio', 'GreatWorkClassType', 'ArtifactClassType', 'EraType', 'ArchaeologyOnly'],
  tabs: [{ id: GREAT_WORK_TABS.basics, label: TAB_NAMES.basics }],
  groups: [],
  words: {
    texts: [
      {
        ...pick(
          'GreatWorkClassType',
          'What kind',
          'Decides which slots it fits in: writing, music, or art for a painting or an artifact.\nThe Amphitheater has 1 writing slot, the Opera House 1 for music, the Museum 2 for art. Every Great Work gives the same, by default 2 culture and 2 tourism where it is kept; policies and themes add to it.',
          GREAT_WORK_KIND_CHOICES
        ),
        requiredWhy: 'a Great Work with no kind fits no slot, so nothing in a game could ever hold it',
      },
      pick(
        'ArtifactClassType',
        'Dug up at',
        'The kind of dig site archaeologists find it at.\nA dig site of that kind and era gives one of the artifacts made for both, at random.',
        DIG_SITE_CHOICES
      ),
      pick(
        'EraType',
        'From the era',
        'The era of the dig sites that give it.\nThe game has its own artifacts of every kind for the Ancient to the Renaissance era, so yours joins them there. For the Industrial era it has none of its own, so yours is found there instead of its general ones. With no era, yours joins those general ones. A tile records events only until someone learns the technology that reveals dig sites (Archaeology, an Industrial one), so most games have no dig sites of a later era: only a game started in a later era has them.',
        ARTIFACT_ERA_CHOICES
      ),
    ],
    flags: [
      f(
        'ArchaeologyOnly',
        'Found only by archaeologists',
        'Yes: it lies hidden and is found in only some games. No: a Great Writer or a building brings it.\nThe Rosetta Stone is hidden this way, at a dig site. Each such writing is found at most once in a game. Only a player who has finished the Exploration policies sees those dig sites.'
      ),
    ],
  },
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Buildings', type: 'BUILDING_AMPHITHEATER', column: 'GreatWorkCount', value: 1 },
  { table: 'Buildings', type: 'BUILDING_AMPHITHEATER', column: 'GreatWorkSlotType', value: 'GREAT_WORK_SLOT_LITERATURE' },
  { table: 'Buildings', type: 'BUILDING_OPERA_HOUSE', column: 'GreatWorkCount', value: 1 },
  { table: 'Buildings', type: 'BUILDING_OPERA_HOUSE', column: 'GreatWorkSlotType', value: 'GREAT_WORK_SLOT_MUSIC' },
  { table: 'Buildings', type: 'BUILDING_MUSEUM', column: 'GreatWorkCount', value: 2 },
  { table: 'Buildings', type: 'BUILDING_MUSEUM', column: 'GreatWorkSlotType', value: 'GREAT_WORK_SLOT_ART_ARTIFACT' },
  { table: 'GreatWorks', type: 'GREAT_WORK_ROSETTA', column: 'ArchaeologyOnly', value: 1 },
  { table: 'Defines', type: 'BASE_CULTURE_PER_GREAT_WORK', keyColumn: 'Name', column: 'Value', value: 2 },
  { table: 'Defines', type: 'BASE_TOURISM_PER_GREAT_WORK', keyColumn: 'Name', column: 'Value', value: 2 },
];
