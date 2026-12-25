// @vitest-environment jsdom
/**
 * The era editor: no warning on every era any more (an explain line instead), a
 * warning only when no technology belongs to the era, four tabs, and "Add a technology
 * to this era". The generated SQL on the real Eras table is in
 * tests/techs-eras-cloned-core.test.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { newEra, newProject, newTechnology } from '../src/core/factory';
import { componentTypeName } from '../src/core/ids';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import type { ModComponent, ModProject, TechnologyComponent } from '../src/core/types';
import { buttonByText, click, mountApp } from './support/renderer';
import { isNew } from '../src/core/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Eras', 'T');
  p.components.push(...components);
  return p;
};

describe('an era’s problems', () => {
  it('a fresh era with a technology has no warning; the preview says where it goes', () => {
    const era = newEra('Space Age');
    const tech = newTechnology('Orbital Lore', componentTypeName('era', era, ''));
    const p = projectOf(era, tech);
    expect(validateProject(p).filter((i) => i.componentId === era.id)).toEqual([]);
    const g = generateMod(p);
    expect(g.warnings.filter((w) => w.componentId === era.id)).toEqual([]);
    expect(g.explain.find((e) => e.title === 'Era: Space Age')!.details.join(' ')).toMatch(/comes after the Information era/);
  });

  it('an era no technology belongs to warns, on its technology list', () => {
    const era = newEra('Space Age');
    const issues = validateProject(projectOf(era)).filter((i) => i.componentId === era.id);
    expect(issues).toEqual([expect.objectContaining({ severity: 'warning', field: 'eraTechs' })]);
    expect(issues[0]!.message).toMatch(/has no technologies, so no one can reach it/);
  });
});

const editorTabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
const tab = async (c: HTMLElement, name: string) => click(editorTabs(c).find((t) => t.textContent?.startsWith(name))!);

async function mount(components: ModComponent[], open: string) {
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(projectOf(...components), { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(open))!);
  return { c, saveProject };
}
async function savedProject(saveProject: ReturnType<typeof vi.fn>): Promise<ModProject> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  return saveProject.mock.calls.at(-1)![1] as ModProject;
}

describe('the era editor', () => {
  it('has four tabs by goal, and the research cost under "Starting a game here"', async () => {
    const { c } = await mount([newEra('Space Age')], 'Space Age');
    // Basics carries the warning that no technology belongs to it yet.
    expect(editorTabs(c).map((t) => t.textContent)).toEqual(['Basics 1 to do', 'While players are in it', 'Starting a game here', 'More settings']);
    await tab(c, 'Starting a game here');
    const box = c.querySelector<HTMLInputElement>('.editor [data-field="ResearchPercent"] input')!;
    expect(box.placeholder).toBe('Keep (5)');
  });

  it('"Add a technology to this era" makes one after the base tree and opens it', async () => {
    const { c, saveProject } = await mount([newEra('Space Age')], 'Space Age');
    await click(buttonByText(c.querySelector('.editor')!, /Add a technology to this era/)!);
    const p = await savedProject(saveProject);
    const tech = p.components.find((x) => isNew(x, 'technology')) as TechnologyComponent;
    expect(tech.columns.Era).toBe(componentTypeName('era', p.components[0]!, ''));
    expect(tech.columns.GridX).toBeGreaterThanOrEqual(18);
    expect(tech.lists?.Technology_PrereqTechs?.added).toEqual([{ PrereqTech: 'TECH_FUTURE_TECH' }]);
    // The new technology's editor is open, and the era has no warning left.
    expect(c.querySelector('.editor h1, .editor h2')?.textContent ?? '').toMatch(/Technology/);
    expect(validateProject(p).filter((i) => i.componentId === p.components[0]!.id)).toEqual([]);
  });
});
