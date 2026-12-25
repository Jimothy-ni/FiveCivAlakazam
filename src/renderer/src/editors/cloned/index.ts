/** Every cloned kind's hooks (../hooks registers them with the shell). */

import type { Hook } from '../hooks';
import { hooks as promotion } from './promotion';
import { hooks as policy } from './policy';
import { hooks as belief } from './belief';
import { hooks as gameSpeed } from './gameSpeed';
import { hooks as handicap } from './handicap';
import { hooks as project } from './project';
import { hooks as cityState } from './cityState';

export const hooks: Record<string, Hook> = { ...promotion, ...policy, ...belief, ...gameSpeed, ...handicap, ...project, ...cityState };
