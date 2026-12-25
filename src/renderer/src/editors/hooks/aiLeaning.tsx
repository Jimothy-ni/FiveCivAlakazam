/**
 * A leaning of every computer player's hooks (its layout is data, src/core/schema/editorLayout.ts):
 * "Who leans this way", one choice of three (src/core/schema/aiLeanings.ts), with the chosen one's words under it.
 */

import type { AiLeaningComponent, AiLeaningWho } from '../../../../core/types';
import { fieldLabel } from '../../../../core/schema/fieldLabels';
import { AI_LEANING_WHO } from '../../../../core/schema/aiLeanings';
import { useTechOptions } from '../shared';
import { Field, Select } from '../../ui';
import type { Hook } from './index';
import { Terms } from '../../terms';

const L = (key: string) => fieldLabel('aiLeaning', key) ?? { label: key };

export const hooks: Readonly<Record<string, Hook>> = {
  // Placed boxes need the live technology list, including the project's own. A fresh
  // strategy has nothing behind a blank, so all three choices can be reset to None.
  'aiLeaning.tech': { useBox: () => ({ options: useTechOptions(), allowEmpty: 'None' }) },
  'aiLeaning.advisor': { useBox: () => ({ allowEmpty: 'None' }) },
  'aiLeaning.who': {
    render: (p) => {
      const c = p.component as AiLeaningComponent;
      const chosen = AI_LEANING_WHO.find((w) => w.value === c.ext.who);
      return (
        <Field label={L('ext.who').label} fieldKey="ext.who" hint={L('ext.who').hint}>
          <Select
            value={chosen?.value ?? ''}
            allowEmpty={chosen ? undefined : 'Choose…'}
            options={AI_LEANING_WHO.map((w) => ({ value: w.value, label: w.label }))}
            onChange={(v) => v && p.update({ ext: { ...c.ext, who: v as AiLeaningWho } })}
          />
          {chosen && <span className="rj-note"><Terms>{chosen.hint}</Terms></span>}
        </Field>
      );
    },
  },
};
