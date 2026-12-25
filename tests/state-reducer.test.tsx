// @vitest-environment jsdom
/**
 * The renderer must fold frozen identities (component dbNames and the
 * project's baselined `frozenTypePrefix`) into its state, otherwise the
 * prefix-lock guard stays dormant until the project is reopened. Identities are
 * frozen at export (not on the save timer); the export's frozen copy comes back
 * and the `adoptFrozenIds` action takes its identities. (The old `freezeIds`
 * action, which nothing dispatched any more, is gone.)
 */

import { describe, it, expect } from 'vitest';
import { reducer, isDirty, type AppState } from '../src/renderer/src/state';
import { newProject, newCivilization } from '../src/core/factory';
import { freezeDatabaseIds } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';
import { namesEdit } from './support/lists';

const CLEAN = { editRevision: 0, savedRevision: 0, saving: false, saveError: null, savedAt: null, session: 1, closing: false, notice: null };

function stateWithContent(): AppState {
  const project = newProject('Otterland', 'A');
  project.properties.typePrefix = 'mfm';
  const civ = newCivilization('Otter Shore');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['London']) };
  project.components.push(civ);
  // One unsaved edit (editRevision 1 > savedRevision 0).
  return { projectDir: '/tmp/x', project, selection: 'properties', ...CLEAN, editRevision: 1 };
}

/** What an export does: freeze the project, and the renderer adopts the frozen copy. */
const adoptExport = (s: AppState): AppState => reducer(s, { type: 'adoptFrozenIds', exported: freezeDatabaseIds(s.project!), session: s.session });

describe('adopting the identities an export froze', () => {
  it('baselines the prefix and freezes component ids into renderer state', () => {
    const next = adoptExport(stateWithContent());
    expect(next.project!.properties.frozenTypePrefix).toBe('MFM'); // normalised
    expect(next.project!.components[0]!.dbName).toBe('OTTER_SHORE');
    expect(isDirty(next)).toBe(true);
    // An edit that must be saved at once, not after the autosave delay.
    expect(next.flushRevision).toBe(next.editRevision);
  });

  it('is idempotent: adopting again returns the same state', () => {
    const once = adoptExport(stateWithContent());
    expect(adoptExport(once)).toBe(once);
  });

  it('so a later prefix change is caught instead of silently re-baselining', () => {
    const frozen = adoptExport(stateWithContent()).project!;
    expect(frozen.properties.frozenTypePrefix).toBe('MFM');
    // A subsequent change to typePrefix differs from the recorded baseline,
    // which validateProject flags as an error (details in prefix-and-file-shape).
    const changed = { ...frozen, properties: { ...frozen.properties, typePrefix: 'xy' } };
    expect(validateProject(changed).some((i) => i.severity === 'error' && /prefix/i.test(i.message))).toBe(true);
    // Without the freeze there is no baseline, so the same change goes unnoticed.
    const unfrozen = stateWithContent().project!;
    const changedUnfrozen = { ...unfrozen, properties: { ...unfrozen.properties, typePrefix: 'xy' } };
    expect(validateProject(changedUnfrozen).some((i) => i.severity === 'error' && /prefix/i.test(i.message))).toBe(false);
  });

  it('leaves a contentless project untouched', () => {
    const empty: AppState = { projectDir: '/tmp/x', project: newProject('Empty', 'A'), selection: 'properties', ...CLEAN, editRevision: 1 };
    const next = adoptExport(empty);
    expect(next).toBe(empty); // nothing to freeze yet
    expect(next.project!.properties.frozenTypePrefix).toBeUndefined();
  });

  it("ignores another project's export (the session changed while it ran)", () => {
    const s = stateWithContent();
    const other = newProject('Other', 'A');
    other.properties.typePrefix = 'zz';
    other.components.push(newCivilization('Otter Shore'));
    other.components[0]!.id = s.project!.components[0]!.id;
    const next = reducer(s, { type: 'adoptFrozenIds', exported: freezeDatabaseIds(other), session: s.session - 1 });
    expect(next).toBe(s);
  });
});

describe('revision-safe save lifecycle', () => {
  it('a stale save completion cannot clear a newer edit (the autosave race)', () => {
    // An edit is in flight at revision 1; while the save runs, a second edit
    // lands (revision 2). The first save then completes for revision 1.
    let state = stateWithContent(); // editRevision 1
    state = reducer(state, { type: 'saveStarted' });
    state = reducer(state, { type: 'updateComponent', id: state.project!.components[0]!.id, patch: { name: 'Stuart England' } });
    expect(state.editRevision).toBe(2);

    state = reducer(state, { type: 'markSaved', revision: 1 });

    // The watermark only advanced to revision 1, so revision 2 is still unsaved.
    expect(state.savedRevision).toBe(1);
    expect(isDirty(state)).toBe(true);
    expect(state.saving).toBe(false);
  });

  it('marks the project saved once the current revision is written', () => {
    let state = stateWithContent(); // editRevision 1
    state = reducer(state, { type: 'markSaved', revision: 1 });
    expect(isDirty(state)).toBe(false);
    expect(state.saveError).toBeNull();
  });

  it('a failed save keeps the work dirty and records the error', () => {
    let state = stateWithContent();
    state = reducer(state, { type: 'saveFailed', error: 'disk full' });
    expect(isDirty(state)).toBe(true);
    expect(state.savedRevision).toBe(0);
    expect(state.saveError).toBe('disk full');
  });

  it('retry re-arms autosave and clears the stale error', () => {
    let state = reducer(stateWithContent(), { type: 'saveFailed', error: 'disk full' });
    state = reducer(state, { type: 'retrySave' });
    expect(state.saveError).toBeNull();
    expect(state.editRevision).toBe(2); // bumped so the debounce effect runs again
    expect(isDirty(state)).toBe(true);
  });

  it('an edit clears a stale save error', () => {
    let state = reducer(stateWithContent(), { type: 'saveFailed', error: 'disk full' });
    state = reducer(state, { type: 'setProperties', properties: { teaser: 'x' } });
    expect(state.saveError).toBeNull();
  });
});
