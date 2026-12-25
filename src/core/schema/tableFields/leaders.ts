/**
 * The Leaders table's friendly fields, for a change to a game leader's AI
 * personality (the tweak editor; a new civilization's leader has its own
 * controls on the civilization editor's AI behaviour tab).
 *
 * The personality boxes are civ5data's PERSONALITY_FIELDS, so a tweak and the
 * civilization editor use the same words; their examples are cited in
 * ./traits.ts. The leader's AI priorities and attitudes are child tables
 * (childTables/tweaks.ts), shown on the "AI priorities and attitudes" tab. Its
 * leader picture and portrait are imported as pictures (areas.ts), not set here.
 */

import { joinHints } from '../../hintParts';
import { baseLeaderRangeWords, baseLeaderSpan, PERSONALITY_FIELDS } from '../civ5data';
import { TAB_NAMES } from '../../vocabulary';
import type { TableFields } from './types';

/** The span of the game's own leaders' personality numbers, measured (DB_LEADER_RANGES). */
const PERSONALITY_SPAN = baseLeaderSpan('Leaders', PERSONALITY_FIELDS.map((p) => p.column));
/** The personality boxes' intro, for a change to a game leader (a new civilization's leader has its own, on the AI behaviour tab). */
const PERSONALITY_INTRO = `How a computer player plays this leader. The game’s leaders use ${PERSONALITY_SPAN.min} to ${PERSONALITY_SPAN.max}; 5 is typical.`;

/** The tweak editor's tabs for a leader. */
const LEADER_TABS = { basics: 'basics', ai: 'ai' } as const;

export const LEADERS_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description'],
  hidden: [
    // docs/reference/game-code/other-settings.md, "Settings outside the guided editors".
    { column: 'Civilopedia', reason: /* CvInfos.cpp 52 */ 'No screen shows it: the leader’s page in the Civilopedia is made from other texts.' },
    {
      column: 'CivilopediaTag',
      reason:
        /* CivilopediaScreen.lua 4008-4080 */ 'Which Civilopedia page the leader has. A new leader gets a page of its own. A changed game leader keeps the game’s page, which 5CAM cannot rewrite.',
    },
    { column: 'ArtDefineTag', reason: 'The leader screen’s art: set by importing a still picture under “Leader picture” instead (the scene file is written by 5CAM).' },
    { column: 'PortraitIndex', reason: 'The leader portrait: set by importing a picture under “Portrait” (a change) or “Leader portrait” (a new civilization) instead (5CAM writes where the game finds it).' },
    { column: 'IconAtlas', reason: 'The leader portrait: set by importing a picture under “Portrait” (a change) or “Leader portrait” (a new civilization) instead (5CAM writes where the game finds it).' },
    { column: 'PackageID', reason: 'Which download the leader comes with; never changed.' },
    { column: 'WorkAgainstWillingness', reason: /* CvInfos.cpp 5541-5564 */ 'Never read: the game uses the leader’s other personality numbers, but not “work against” or “work with” others.' },
    { column: 'WorkWithWillingness', reason: /* CvInfos.cpp 5541-5564 */ 'Never read: the game uses the leader’s other personality numbers, but not “work against” or “work with” others.' },
  ],
  tabs: [
    { id: LEADER_TABS.basics, label: TAB_NAMES.basics },
    { id: LEADER_TABS.ai, label: 'Goals and attitudes' },
  ],
  groups: [
    {
      id: 'personality',
      label: 'Personality',
      tab: LEADER_TABS.basics,
      fold: 'open',
      intro: PERSONALITY_INTRO,
      // Each box says what the game's own leaders use for it (DB_LEADER_RANGES; a value outside is warned about).
      numbers: PERSONALITY_FIELDS.map((p) => ({ column: p.column, label: p.label, hint: joinHints(p.hint, baseLeaderRangeWords('Leaders', p.column)), min: 0, max: 12, ...(p.noEffect ? { noEffect: p.noEffect } : {}) })),
    },
  ],
};
