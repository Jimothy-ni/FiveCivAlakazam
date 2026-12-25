/**
 * A game speed's calendar: stretching to the total it already has changes
 * nothing and repeated stretches are stable; a calendar whose dates the game's whole numbers cannot hold is refused;
 * settings another mod adds to a step stay on it through edits.
 */

import { describe, expect, it } from 'vitest';
import { newGameSpeed, newProject } from '../src/core/factory';
import { calendar, itemCalendar, rowsOf, stepsOf, stretchSteps, type CalendarStep } from '../src/core/schema/gameSpeedCalendar';
import { validateProject } from '../src/core/validate';
import type { GameSpeedComponent, ModProject } from '../src/core/types';

const plain = (steps: readonly CalendarStep[]) => steps.map((s) => ({ months: s.months, turns: s.turns }));

describe('stretching to a total', () => {
  const odd = [
    { turns: 99, months: 12 },
    { turns: 1, months: 1 },
  ];

  it('to the total it has keeps the calendar exactly, both ways', () => {
    for (const keep of ['months', 'years'] as const) {
      const out = stretchSteps(odd, 100, keep)!;
      expect(plain(out.steps), keep).toEqual(odd);
      expect(out.drift).toBe(0);
    }
  });

  it('shares turns in proportion, giving a step its one turn only where it needs it', () => {
    // 99:1 of 200 is 198:2 exactly; reserving a turn first would have given 197:3.
    expect(stretchSteps(odd, 200, 'months')!.steps.map((s) => s.turns)).toEqual([198, 2]);
    // A step too small for a share still keeps one turn.
    expect(stretchSteps([{ turns: 1000, months: 1 }, { turns: 1, months: 1 }], 10, 'months')!.steps.map((s) => s.turns)).toEqual([9, 1]);
    expect(stretchSteps(odd, 1, 'months')).toBeUndefined();
  });

  it('stretching twice to one total gives what stretching once gave', () => {
    const standard = [
      { months: 480, turns: 75 },
      { months: 300, turns: 60 },
      { months: 240, turns: 25 },
      { months: 120, turns: 50 },
      { months: 60, turns: 60 },
      { months: 24, turns: 50 },
      { months: 12, turns: 120 },
      { months: 6, turns: 60 },
    ];
    for (const keep of ['months', 'years'] as const) {
      for (const total of [333, 500, 1000]) {
        const once = stretchSteps(standard, total, keep)!.steps;
        expect(calendar(once).turns).toBe(total);
        expect(plain(stretchSteps(once, total, keep)!.steps), `${keep} ${total}`).toEqual(plain(once));
      }
    }
  });
});

describe('dates the game can hold', () => {
  const speedWith = (steps: CalendarStep[]): { p: ModProject; c: GameSpeedComponent } => {
    const c = { ...newGameSpeed('Endless'), row: { new: 'GAMESPEED_STANDARD' } } as GameSpeedComponent;
    const p = newProject('Speeds', 'Test');
    p.components.push(c);
    const { start } = itemCalendar(c, p, '');
    c.lists = { GameSpeed_Turns: { removed: start.map((r) => ({ Place: r.Place! })), added: rowsOf(steps) } };
    return { p, c };
  };
  const calendarErrors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error' && /calendar|whole numbers/.test(i.message));

  it('refuses a step whose months times turns is beyond the game’s whole numbers', () => {
    const { p } = speedWith([{ months: 50000, turns: 50000 }]);
    const [e] = calendarErrors(p);
    expect(e?.message).toMatch(/2,147,483,647/);
    expect(e?.message).toMatch(/Make the months per turn or the turns smaller/);
  });

  it('refuses one number beyond them, and a total built up over many steps', () => {
    expect(calendarErrors(speedWith([{ months: 2147483648, turns: 1 }]).p)).not.toEqual([]);
    expect(calendarErrors(speedWith(Array.from({ length: 5 }, () => ({ months: 1000000, turns: 500 }))).p)).not.toEqual([]);
  });

  it('accepts a long calendar within them (control)', () => {
    expect(calendarErrors(speedWith([{ months: 12, turns: 100000 }]).p)).toEqual([]);
  });
});

describe('another mod’s settings on a step', () => {
  const rows = [
    { Place: 1, MonthIncrement: 12, TurnsPerIncrement: 99, Bonus: 5 },
    { Place: 2, MonthIncrement: 1, TurnsPerIncrement: 1, Bonus: 7 },
  ];

  it('are read with the step and written back on it', () => {
    const steps = stepsOf(rows);
    expect(rowsOf(steps)).toEqual(rows);
    // Inserting a step before the first renumbers the places; each step keeps its own.
    expect(rowsOf([{ months: 6, turns: 3 }, ...steps])).toEqual([{ Place: 1, MonthIncrement: 6, TurnsPerIncrement: 3 }, { ...rows[0], Place: 2 }, { ...rows[1], Place: 3 }]);
  });

  it('stay on each step through a stretch; both parts of a split step keep them', () => {
    const steps = stepsOf(rows);
    for (const keep of ['months', 'years'] as const) {
      const out = stretchSteps(steps, 150, keep)!.steps;
      expect(out[0]!.extra).toEqual({ Bonus: 5 });
      expect(out.slice(1).every((s) => s.extra?.Bonus === 7)).toBe(true);
    }
    // 3 turns of 10 months stretched to 4 keeping years: 30 months over 4 turns is 2 turns of 8 and 2 of 7.
    const split = stretchSteps([{ months: 10, turns: 3, extra: { Bonus: 9 } }], 4, 'years')!.steps;
    expect(split.length).toBe(2);
    expect(split.every((s) => s.extra?.Bonus === 9)).toBe(true);
  });
});
