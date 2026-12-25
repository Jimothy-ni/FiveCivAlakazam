// @vitest-environment jsdom
/**
 * The analysis is deferred, so for a render after a delete it can still name
 * the deleted component. Buttons built from it (the preview's "Open X", the
 * side list's "Show it") must never open an editor for a component that is
 * gone. Here the analysis always carries one such stale error, as it does in
 * that moment.
 */
import { describe, expect, it, vi } from 'vitest';
import { newProject, newUnit } from '../src/core/factory';
import { canOpen } from '../src/renderer/src/analysis';
import { EXPORT_BLOCKED_ID } from '../src/renderer/src/Sidebar';
import { click, mountApp, waitForFrame } from './support/renderer';

vi.mock('../src/core/analyze', async (importOriginal) => {
  const m = await importOriginal<typeof import('../src/core/analyze')>();
  return {
    ...m,
    analyzeProject: (p: Parameters<typeof m.analyzeProject>[0]) => {
      const a = m.analyzeProject(p);
      const stale = { severity: 'error' as const, componentId: 'deleted-id', message: '“Ghost”: it was deleted a moment ago.' };
      return { ...a, allIssues: [stale, ...a.allIssues] };
    },
  };
});

describe('a component the analysis still names after its delete', () => {
  it('gets no Open button in the preview, and Show it skips it', async () => {
    const project = newProject('Stale', 'T');
    project.components.push(newUnit('Raider'));
    const c = await mountApp(project);
    const ghost = Array.from(c.querySelectorAll('.fc-issues li')).find((li) => /Ghost/.test(li.textContent ?? ''))!;
    expect(ghost).toBeDefined();
    expect(ghost.querySelector('button')).toBeNull();

    await click(c.querySelector<HTMLButtonElement>(`#${EXPORT_BLOCKED_ID}`)!);
    await waitForFrame();
    // Not an editor for nothing: the heading names something that exists.
    expect(document.getElementById('editor-heading')).not.toBeNull();
    expect(c.querySelector('.fc-side [aria-current]')).not.toBeNull();
  });

  it('canOpen accepts Mod properties and live components only', () => {
    const project = newProject('Stale', 'T');
    const unit = newUnit('Raider');
    project.components.push(unit);
    expect(canOpen(project, null)).toBe(true);
    expect(canOpen(project, 'properties')).toBe(true);
    expect(canOpen(project, unit.id)).toBe(true);
    expect(canOpen(project, 'deleted-id')).toBe(false);
  });
});
