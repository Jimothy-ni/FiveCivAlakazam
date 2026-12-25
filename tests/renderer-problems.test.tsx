// @vitest-environment jsdom
/**
 * Problems are shown where they are fixed: a badge on each component in the
 * side list, a summary at the top of its editor, a button from the blocked
 * Export to the first error, and an Open button on each problem in the rail.
 * All four read the one shared analysis, so they must agree with validation.
 */
import { describe, it, expect } from 'vitest';
import { newProject, newUnit, newCivilization, newImprovement } from '../src/core/factory';
import { analyzeProject } from '../src/core/analyze';
import { chooseOption, click, fakeAnimationFrames, mountApp as mount, nextFrame, typeInto, wait } from './support/renderer';

const heading = (c: HTMLElement) => c.querySelector('.editor h1')?.textContent;
const rows = (c: HTMLElement) => Array.from(c.querySelectorAll('.fc-side section .rj-browse-list button')) as HTMLButtonElement[];

/** A project with an error on a component: a civilization with no name blocks export. */
function brokenProject() {
  const project = newProject('Problems', 'Tester');
  const unit = newUnit('Scout Rider');
  const civ = newCivilization('');
  project.components.push(unit, civ);
  return { project, unit, civ };
}

describe('problems where you work', () => {
  it('agrees with validation in the side list, the editor and the Export line', async () => {
    const { project, civ } = brokenProject();
    const issues = analyzeProject(project).allIssues;
    const civErrors = issues.filter((i) => i.componentId === civ.id && i.severity === 'error').length;
    expect(civErrors).toBeGreaterThan(0); // the fixture must really be broken

    const c = await mount(project);
    // Side list: the civ row carries its error count.
    const civRow = rows(c)[1]!;
    expect(civRow.querySelector('.rj-badge.rj-bad')?.textContent).toBe(`${civErrors} ${civErrors === 1 ? 'error' : 'errors'}`);

    // Export is blocked and offers the way to the first error.
    const show = Array.from(c.querySelectorAll('.fc-export .rj-text-btn'))[0] as HTMLButtonElement;
    expect(c.querySelector('.fc-export .rj-btn:not(.rj-text-btn)')!.hasAttribute('disabled')).toBe(true);
    await click(show);
    const first = issues.find((i) => i.severity === 'error')!;
    expect(heading(c)).toBe(first.componentId === null ? 'Mod properties' : 'Civilization');

    // The open editor lists exactly its own problems at the top.
    await click(civRow);
    const notice = c.querySelector('.editor .rj-notice.rj-bad')!;
    expect(notice).not.toBeNull();
    expect(notice.querySelectorAll('li')).toHaveLength(issues.filter((i) => i.componentId === civ.id).length);
  });

  it('opens a problem\'s component from the preview rail', async () => {
    const { project, civ } = brokenProject();
    const c = await mount(project);
    await click(rows(c)[0]!); // open the unit
    expect(heading(c)).toMatch(/ · Unit$/);
    const open = Array.from(c.querySelectorAll('.fc-issues .rj-text-btn')).find((b) => b.textContent === `Open ${civ.name.trim() || 'Unnamed'}`)!;
    expect(open).toBeTruthy();
    fakeAnimationFrames(); // focus moves on the next frame
    await click(open);
    expect(heading(c)).toMatch(/Civilization$/);
    // The pressed button is gone; focus lands on the box the problem is about.
    await nextFrame();
    await wait(50);
    expect(document.activeElement).toBe(c.querySelector('[data-field="name"] input'));
    // A problem of the component already open offers no Open button.
    const ownIssueButtons = Array.from(c.querySelectorAll('.fc-issues .rj-text-btn')).filter((b) => b.textContent === 'Open Unnamed');
    expect(ownIssueButtons).toHaveLength(0);
  });
});

describe('side list and editor conveniences', () => {
  it('searches the list by name or kind once it is long, and says when nothing matches', async () => {
    const project = newProject('Many', 'Tester');
    for (let i = 0; i < 9; i++) project.components.push(newUnit(`Rider ${i}`));
    project.components.push(newCivilization('Atlantis'));
    const c = await mount(project);
    const box = c.querySelector('.fc-side input[aria-label="Find in your mod"]') as HTMLInputElement;
    expect(box).not.toBeNull();
    const type = (text: string) => typeInto(box, text);
    await type('atlántis'); // accents and case are ignored
    expect(rows(c).map((r) => r.querySelector('.fc-nav-name')!.textContent)).toEqual(['Atlantis']);
    await type('civilization'); // the kind matches too
    expect(rows(c)).toHaveLength(1);
    await type('zzz');
    expect(c.querySelector('.fc-side .rj-empty')!.textContent).toMatch(/Nothing matches “zzz”\./);
  });

  it('has no search box for a short list', async () => {
    const { project } = brokenProject();
    const c = await mount(project);
    expect(c.querySelector('.fc-side input[aria-label="Find in your mod"]')).toBeNull();
  });

  it('duplicates the open component as a new one and opens it', async () => {
    const { project } = brokenProject();
    const c = await mount(project);
    await click(rows(c)[0]!); // the unit
    const dup = Array.from(c.querySelectorAll('.fc-delete button')).find((b) => b.textContent === 'Duplicate unit')!;
    await click(dup);
    expect(rows(c)).toHaveLength(3);
    expect((c.querySelector('.editor .rj-field input[type=text]') as HTMLInputElement).value).toBe('Scout Rider copy');
  });

  it('takes an improvement\'s build time in worker turns and writes hundredths to the mod', async () => {
    const project = newProject('Build time', 'Tester');
    project.components.push(newImprovement('Kelp Farm'));
    const c = await mount(project);
    await click(rows(c)[0]!);
    await click(Array.from(c.querySelectorAll('.editor .rj-tab')).find((t) => t.textContent === 'How it is built')!);
    const box = Array.from(c.querySelectorAll('.editor .rj-field')).find((f) => f.querySelector('.rj-name')?.textContent === 'Work needed (Worker turns)')!
      .querySelector('input') as HTMLInputElement;
    await typeInto(box, '5');
    expect(box.value).toBe('5');
    await click(Array.from(c.querySelectorAll('.fc-preview .rj-tab')).find((t) => t.textContent?.startsWith('Files'))!);
    const select = c.querySelector('.fc-preview select') as HTMLSelectElement;
    const sqlPath = Array.from(select.options).map((o) => o.value).find((v) => v.includes('Improvement_'))!;
    await chooseOption(select, sqlPath);
    expect(c.querySelector('.fc-file')!.textContent).toMatch(/'BUILD_[A-Z_]+', 'TXT_KEY_[A-Z_]+', 500,/);
  });
});
