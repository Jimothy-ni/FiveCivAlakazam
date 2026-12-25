/**
 * Game speed numbers the game divides by: a scan of every division by a
 * game speed's number in the game's code found four that 5CAM lets a mod bring to 0, each refused on the speed itself.
 * - OpinionDurationPercent: CvDiplomacyAI.cpp 21481, 21499, 21518, 21546, 21854 (rule × this percent).
 * - DealDuration: CvDealAI.cpp 1146 (gold per turn from a value, over the deal's turns); 1464 (Standard's, for every speed).
 * - TrainPercent: CvGame.cpp 7624-7630 (the "Who is winning" turns × this percent, then turns % that).
 * - GameSpeed_Turns: CvGame.cpp 308-316, the expected length, divided by at CvTechClasses.cpp 1521.
 * Guarded and left alone: CvPlayer.cpp 8904/8920 (max(1, TrainPercent)), CvGame.cpp 10066 (city-state elections).
 */

import { describe, expect, it } from 'vitest';
import { newGameSpeed, newProject, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import type { ModComponent, ModProject } from '../src/core/types';
import { baseChildRows } from '../src/core/schema/baseRows';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Speeds', 'Test');
  p.components.push(...components);
  return p;
};
const errorsOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id && i.severity === 'error').map((i) => [i.field, i.message]);
const speed = (columns: Record<string, number>) => {
  const s = newGameSpeed('Blitz');
  s.columns = { ...s.columns, ...columns };
  return s;
};

describe('a game speed number the game divides by', () => {
  it('a new speed that leaves them as its base has no such error', () => {
    const s = speed({});
    expect(errorsOf(projectOf(s), s.id).filter(([f]) => ['OpinionDurationPercent', 'DealDuration', 'TrainPercent'].includes(String(f)))).toEqual([]);
  });

  it('how long leaders remember at 0 is refused', () => {
    const s = speed({ OpinionDurationPercent: 0 });
    expect(errorsOf(projectOf(s), s.id)).toContainEqual(['OpinionDurationPercent', expect.stringMatching(/is 0, but leaders divide by it whenever they form an opinion of another leader, so the game would stop working\. Use 1 or more\./)]);
    const ok = speed({ OpinionDurationPercent: 1 });
    expect(errorsOf(projectOf(ok), ok.id).filter(([f]) => f === 'OpinionDurationPercent')).toEqual([]);
  });

  it('a trade deal length of 0 is refused, and on a change to Standard speed it says what else breaks', () => {
    const s = speed({ DealDuration: 0 });
    expect(errorsOf(projectOf(s), s.id)).toContainEqual(['DealDuration', expect.stringMatching(/divide by a deal’s turns when they work out gold per turn in a trade, so the game would stop working\. Use 1 or more\./)]);
    const standard = newTweak('Standard');
    standard.area = 'gameSpeed';
    standard.row = { existing: 'GAMESPEED_STANDARD' };
    standard.columns = { DealDuration: 0 };
    const said = errorsOf(projectOf(standard), standard.id).filter(([f]) => f === 'DealDuration');
    expect(said).toHaveLength(1);
    expect(said[0]![1]).toMatch(/At Standard speed this would happen at every speed/);
  });

  it('a unit cost that cuts the "Who is winning" turns to 0 is refused, by the mod’s own turns or the game’s 25', () => {
    // The game's 25: 3% gives 0 turns, 4% gives 1.
    const low = speed({ TrainPercent: 3 });
    expect(errorsOf(projectOf(low), low.id)).toContainEqual(['TrainPercent', expect.stringMatching(/is 3%, which cuts the 25 turns between “Who is winning” screens to 0.+Use at least 4%/)]);
    const four = speed({ TrainPercent: 4 });
    expect(errorsOf(projectOf(four), four.id).filter(([f]) => f === 'TrainPercent')).toEqual([]);
    // The mod's own 2 turns: 40% gives 0.
    const rules = newTweak('Rules');
    rules.area = 'defines';
    rules.row = { existing: '' };
    rules.columns = { PROGRESS_POPUP_TURN_FREQUENCY: 2 };
    const forty = speed({ TrainPercent: 40 });
    expect(errorsOf(projectOf(rules, forty), forty.id)).toContainEqual(['TrainPercent', expect.stringMatching(/is 40%, which cuts the 2 turns .+ to 0.+Use at least 50%/)]);
    // The rule itself is not blamed: the speed is where it is set.
    expect(errorsOf(projectOf(rules, forty), rules.id)).toEqual([]);
  });

  it('a calendar with no turns is refused', () => {
    // A change to Standard speed that takes out every step of its calendar.
    const s = newTweak('Standard');
    s.area = 'gameSpeed';
    s.row = { existing: 'GAMESPEED_STANDARD' };
    s.lists = { GameSpeed_Turns: { removed: baseChildRows('GameSpeed_Turns', 'GAMESPEED_STANDARD').map((r) => ({ Place: r.Place! })) } };
    expect(errorsOf(projectOf(s), s.id).filter(([, m]) => /calendar has no turns/.test(String(m)))).toHaveLength(1);
    const kept = speed({});
    expect(errorsOf(projectOf(kept), kept.id).filter(([, m]) => /calendar has no turns/.test(String(m)))).toEqual([]);
  });
});
