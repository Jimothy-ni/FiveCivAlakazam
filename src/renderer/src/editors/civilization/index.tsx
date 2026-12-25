/**
 * A new civilization's hooks (its layout is data, src/core/schema/editorLayout.ts): the parts of its
 * three linked edits that stay bespoke. Basics: its leader's name, "Looks like", its city look, colours, leader scene,
 * other columns, the capital note. Its unique ability (the ability's linked edit), uniques, names, starting spot and
 * AI behaviour (its leader's goals and attitudes) are one hook each, a tab of their own.
 */

import type { CivilizationComponent } from '../../../../core/types';
import type { Hook, HookProps } from '../hooks';
import { CapitalNote, CityLook, Colours, LeaderName, LeaderScene, LooksLike, LeaderMusic, morePicturesOpen, Music, OtherColumns, otherColumns } from './Basics';
import { Names } from './CitiesText';
import { AbilityTab, abilityFields } from './Ability';
import { AiBehaviourTab, AI_FIELDS } from './AiBehaviour';
import { StartingSpotTab, STARTING_SPOT_FIELDS } from './StartingSpot';
import { UniquesTab } from './Uniques';
import type { CivTabProps } from './common';

/** The shell's props as a civilization's tabs take them. */
const civ = (p: HookProps): CivTabProps => ({ component: p.component as CivilizationComponent, update: p.update as CivTabProps['update'], otherFields: p.otherModFields });

export const hooks: Record<string, Hook> = {
  'civilization.leaderName': { render: (p) => <LeaderName {...civ(p)} /> },
  'civilization.capitalNote': { render: (p) => <CapitalNote {...civ(p)} /> },
  'civilization.looksLike': { render: (p) => <LooksLike {...civ(p)} /> },
  'civilization.cityLook': { render: (p) => <CityLook {...civ(p)} /> },
  'civilization.colours': { render: (p) => <Colours {...civ(p)} /> },
  'civilization.morePictures': { when: (p) => morePicturesOpen(civ(p).component) },
  'civilization.leaderScene': { render: (p) => <LeaderScene {...civ(p)} /> },
  'civilization.music': { render: (p) => <Music {...civ(p)} /> },
  'civilization.leaderMusic': { render: (p) => <LeaderMusic {...civ(p)} /> },
  // Every column of its row it holds but its city look's and its music's (boxes of their own), so a problem about one leads here.
  'civilization.otherColumns': { render: (p) => <OtherColumns {...civ(p)} />, fields: (p) => otherColumns(civ(p).component, p.otherModFields) },
  'civilization.ability': { render: (p) => <AbilityTab {...civ(p)} />, fields: (p) => [...abilityFields(civ(p).component, p.otherModFields), 'ext.gameplayRules'] },
  'civilization.uniques': { render: (p) => <UniquesTab component={civ(p).component} /> },
  'civilization.names': { render: (p) => <Names {...civ(p)} /> },
  'civilization.start': { render: (p) => <StartingSpotTab key={p.component.id} {...civ(p)} />, fields: () => STARTING_SPOT_FIELDS },
  'civilization.ai': { render: (p) => <AiBehaviourTab {...civ(p)} />, fields: () => AI_FIELDS },
};
