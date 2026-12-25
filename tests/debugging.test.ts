/**
 * The built-in debugging guide. The topics are well-formed, the effect-specific
 * no-op notes are sourced from the live method registry (so they can't drift),
 * and the rendered Markdown matches the committed docs/debugging.md (refresh
 * with UPDATE_DOCS=1).
 */

import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEBUG_TOPICS, effectNoopNotes, renderDebuggingGuide } from '../src/core/debugging';
import { METHOD_CATALOG } from '../src/core/methodCatalog';

/** The catalogue methods the debugging guide draws no-op notes from. */
const NOOP_METHODS = METHOD_CATALOG.filter((m) => m.componentKinds.length > 0 && !m.infrastructure);

const DOC_PATH = join(__dirname, '../docs/debugging.md');

describe('debugging guide', () => {
  it('has well-formed, uniquely-identified topics', () => {
    const ids = new Set<string>();
    for (const t of DEBUG_TOPICS) {
      expect(t.id).toMatch(/^[a-z][a-z-]*$/);
      expect(ids.has(t.id)).toBe(false);
      ids.add(t.id);
      expect(t.symptom.length).toBeGreaterThan(0);
      expect(t.explanation.length).toBeGreaterThan(0);
      expect(t.checks.length).toBeGreaterThan(0);
      for (const c of t.checks) {
        expect(c.cause.length).toBeGreaterThan(0);
        expect(c.fix.length).toBeGreaterThan(0);
      }
    }
  });

  it('derives effect-specific no-op notes from the method catalogue', () => {
    const notes = effectNoopNotes();
    // Every method once, and each note set exactly its method's own limitations (no drift).
    expect(notes.flatMap((n) => n.ids).sort()).toEqual(NOOP_METHODS.map((m) => m.id).sort());
    for (const n of notes) for (const id of n.ids) expect(n.notes, id).toEqual(NOOP_METHODS.find((m) => m.id === id)!.limitations);
  });

  it('says a note that many kinds share once', () => {
    const notes = effectNoopNotes();
    expect(notes.filter((n) => n.label.startsWith('Uses its own words'))).toHaveLength(1);
    expect(new Set(notes.map((n) => n.label)).size).toBe(notes.length);
  });

  it('quotes Database.log as the game writes it: its SQLite says “columns … are not unique”, not “UNIQUE constraint failed”', () => {
    const quoted = renderDebuggingGuide();
    expect(quoted).toContain('“columns Language, Tag are not unique”');
    expect(quoted).not.toMatch(/constraint failed/i);
  });

  it('docs/debugging.md matches the guide (run with UPDATE_DOCS=1 to refresh)', () => {
    const expected = renderDebuggingGuide();
    if (process.env.UPDATE_DOCS) {
      writeFileSync(DOC_PATH, expected);
      return;
    }
    expect(readFileSync(DOC_PATH, 'utf8')).toBe(expected);
  });
});
