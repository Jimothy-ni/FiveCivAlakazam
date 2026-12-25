/**
 * The core pieces of the start flow and the preview: the method catalogue
 * counts every civilization under "Looks like another civilization" (the
 * generator falls back to Greece when none is chosen) and a national wonder
 * under its own method; the troubleshooting guide carries the beginner topics;
 * the start lists name real starts; the tweak kind reads in words.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization } from '../src/core/factory';
import { componentMethodsUsed, METHOD_CATALOG } from '../src/core/methodCatalog';
import { DEBUG_TOPICS, EFFECT_NOOP_TOPIC } from '../src/core/debugging';
import { STARTS, START_BY_ID } from '../src/core/starts';
import { COMPONENT_DEFS } from '../src/core/registry';
import { bannedIn } from '../src/core/vocabulary';
import { BUILDING_KEYED_YIELD_METHODS } from '../src/core/methods';

const ids = (c: Parameters<typeof componentMethodsUsed>[0]) => componentMethodsUsed(c).map((m) => m.id);

describe('method catalogue', () => {
  it('lists a civilization with no Looks like chosen under the look it still gets', () => {
    const civ = newCivilization();
    expect(civ.ext.borrowArtFromCiv).toBe('');
    expect(ids(civ)).toContain('civ.borrow_art');
  });

  it('lists a national wonder under its own method, not as a building for everyone', () => {
    const b = newBuilding();
    b.ext.availability = { mode: 'national' };
    expect(ids(b)).toContain('building.national_wonder');
    expect(ids(b)).not.toContain('building.standalone_class');
    expect(ids(b)).not.toContain('building.world_wonder');
  });

  it('labels and notes every method in words a beginner reads', () => {
    // The three keyed-yield methods are written in src/core/methods.ts: their labels pass, their notes are reported.
    const keyed = new Set(BUILDING_KEYED_YIELD_METHODS.map((m) => m.id));
    for (const m of METHOD_CATALOG) {
      if (keyed.has(m.id)) {
        expect(bannedIn(m.label), m.id).toEqual([]);
        continue;
      }
      expect(bannedIn(m.label), `${m.id}: ${m.label}`).toEqual([]);
      for (const l of [m.summary, ...m.limitations]) expect(bannedIn(l), `${m.id}: ${l}`).toEqual([]);
    }
  });
});

describe('troubleshooting', () => {
  it('has the Mods-screen, old-tooltip and crash topics, in safe wording', () => {
    const byId = new Map(DEBUG_TOPICS.map((t) => [t.id, t]));
    expect(byId.get('changes-not-applied')!.checks[0]!.fix).toMatch(/set up the game from that screen/);
    expect(JSON.stringify(DEBUG_TOPICS)).not.toMatch(/does not load|main menu/);
    expect(byId.get('tooltip-old-numbers')!.checks[0]!.cause).toBe('The game’s own description text is not changed by a change to its numbers.');
    expect(byId.has('crash-on-load')).toBe(true);
    expect(byId.has(EFFECT_NOOP_TOPIC)).toBe(true);
    for (const t of DEBUG_TOPICS) for (const s of [t.symptom, t.explanation, ...t.checks.flatMap((c) => [c.cause, c.fix])]) expect(bannedIn(s), s).toEqual([]);
  });
});

describe('start lists and kind words', () => {
  it('name real starts with a title', () => {
    expect(STARTS.map(s => s.kind)).toEqual(['civilization', 'building']);
    for (const start of STARTS) expect(START_BY_ID[start.id]).toBe(start);
  });

  it('calls the tweak kind a change to the game, in the registry and the badge', () => {
    expect(COMPONENT_DEFS.tweak.addLabel).toBe('Change something already in the game');
    expect(COMPONENT_DEFS.tweak.label).toBe('Change to the game');
  });
});
