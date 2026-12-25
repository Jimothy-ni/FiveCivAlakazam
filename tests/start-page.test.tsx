// @vitest-environment jsdom
/** The start page: a new project's folder shown before it is made; the zip's folder; the export message and the box in use. */
import { act } from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { projectFolderName } from '../src/core/exportNames';
import { newProject } from '../src/core/factory';
import type { NewProjectPlace, ZipPlace } from '../src/preload/api';
import { buttonByText, click, mountApp, typeInto, wait } from './support/renderer';

const settle = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });
const card = (c: HTMLElement) => c.querySelector<HTMLElement>('[aria-labelledby="new-project"]')!;
const nameBox = (c: HTMLElement) => card(c).querySelector('input')!;

describe('a new project’s folder on the start page', () => {
  it('shows the whole path as the name is typed, says when a number was added, and sends back what it showed', async () => {
    const createProject = vi.fn(() => Promise.resolve(null));
    const newProjectFolder = (name: string): Promise<NewProjectPlace> =>
      Promise.resolve({ parent: '/m', folder: `/m/${name}${name === 'Tide' ? ' 2' : ''}`, ...(name === 'Tide' ? { taken: 'Tide' } : {}) });
    const c = await mountApp(null, { newProjectFolder, createProject });
    await settle();
    expect(card(c).querySelector('code')!.textContent).toBe('/m/My first mod');
    expect(card(c).querySelector('.fc-new-folder [role=status]')!.textContent).toBe('');
    await typeInto(nameBox(c), 'Tide');
    await settle();
    expect(card(c).querySelector('code')!.textContent).toBe('/m/Tide 2');
    expect(card(c).querySelector('.fc-new-folder [role=status]')!.textContent).toBe('“Tide” is there already and stays as it is, so this one gets a number.');
    await click(buttonByText(c, 'Create project')!);
    expect(createProject).toHaveBeenCalledWith('Tide', 'Anonymous', '/m/Tide 2', false, {});
  });

  it('a late answer about an earlier name never replaces the newer one', async () => {
    const answers = new Map<string, (p: NewProjectPlace) => void>();
    const c = await mountApp(null, { newProjectFolder: (name) => new Promise((resolve) => answers.set(name, resolve)) });
    await typeInto(nameBox(c), 'New');
    await act(async () => answers.get('New')!({ parent: '/m', folder: '/m/New' }));
    await act(async () => answers.get('My first mod')!({ parent: '/m', folder: '/m/My first mod' }));
    expect(card(c).querySelector('code')!.textContent).toBe('/m/New');
  });

  it('“Change place…” picks another place; cancelled, nothing changes; a refused one says why', async () => {
    let home = '/m';
    const chooseProjectsHome = vi.fn()
      .mockResolvedValueOnce(false)
      .mockImplementationOnce(() => { home = '/other'; return Promise.resolve(true); })
      .mockRejectedValueOnce(new Error('“/p” is the folder of a project. Choose the folder it lies in: 5CAM makes a folder for the new project there.'));
    const c = await mountApp(null, { chooseProjectsHome, newProjectFolder: (name) => Promise.resolve({ parent: home, folder: `${home}/${name}` }) });
    await settle();
    const path = () => card(c).querySelector('code')!.textContent;
    const change = () => click(buttonByText(card(c), 'Change place…')!);
    await change();
    expect(path()).toBe('/m/My first mod');
    await change();
    await settle();
    expect(path()).toBe('/other/My first mod');
    await change();
    await settle();
    expect(c.querySelector('.rj-notice.rj-bad')!.textContent).toContain('That folder cannot be used. “/p” is the folder of a project.');
  });

  it('the folder can be named; what it becomes and the path are shown, and it follows the mod again when asked', async () => {
    const createProject = vi.fn(() => Promise.resolve(null));
    const c = await mountApp(null, { createProject, newProjectFolder: (name, wishes) => Promise.resolve({ parent: '/m', folder: `/m/${projectFolderName(wishes?.called || name)}` }) });
    await settle();
    const path = () => card(c).querySelector('code')!.textContent;
    await click(buttonByText(card(c), 'Change name')!);
    const box = card(c).querySelector<HTMLInputElement>('.fc-new-folder input')!;
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe('My first mod');
    await typeInto(box, 'a/b');
    await settle();
    expect(path()).toBe('/m/a_b');
    expect(card(c).querySelector('.fc-new-folder .rj-note')!.textContent).toBe('Not every computer can have a folder called “a/b”, so it becomes “a_b”.');
    await typeInto(nameBox(c), 'Tide');
    await settle();
    expect(path()).toBe('/m/a_b');
    await click(buttonByText(c, 'Create project')!);
    expect(createProject).toHaveBeenLastCalledWith('Tide', 'Anonymous', '/m/a_b', false, { called: 'a/b' });
    // Emptied, it is named after the mod.
    await typeInto(box, '');
    await settle();
    expect(path()).toBe('/m/Tide');
    await typeInto(box, 'x');
    await click(buttonByText(card(c), 'Name it after the mod')!);
    await settle();
    expect(path()).toBe('/m/Tide');
    expect(card(c).querySelector('.fc-new-folder input')).toBeNull();
    expect(document.activeElement).toBe(buttonByText(card(c), 'Change name'));
  });

  it('an empty folder one chose can be used itself, only when that is said', async () => {
    const createProject = vi.fn(() => Promise.resolve(null));
    const c = await mountApp(null, {
      createProject,
      newProjectFolder: (name, wishes) => Promise.resolve({ parent: '/m/mine', folder: wishes?.itself ? '/m/mine' : `/m/mine/${name}`, empty: true, ...(wishes?.itself ? { itself: true } : {}) }),
      chooseProjectsHome: () => Promise.resolve(true),
    });
    await settle();
    const path = () => card(c).querySelector('code')!.textContent;
    const box = () => card(c).querySelector<HTMLInputElement>('[type=checkbox]')!;
    expect(path()).toBe('/m/mine/My first mod');
    expect(box().closest('label')!.textContent).toBe('Put the project in “mine” itself: it is empty');
    await click(box());
    await settle();
    expect(path()).toBe('/m/mine');
    expect(buttonByText(card(c), 'Change name')).toBeUndefined();
    await click(buttonByText(c, 'Create project')!);
    expect(createProject).toHaveBeenLastCalledWith('My first mod', 'Anonymous', '/m/mine', false, { itself: true });
    // Another place: asked anew.
    await click(buttonByText(card(c), 'Change place…')!);
    await settle();
    expect(box().checked).toBe(false);
    expect(path()).toBe('/m/mine/My first mod');
  });

  it('a chosen folder that is not there is said, nothing can be made, and one press looks again or takes another', async () => {
    let there = false;
    let agreed = false;
    const chooseProjectsHome = vi.fn((instead?: boolean) => { agreed = !!instead; return Promise.resolve(true); });
    const c = await mountApp(null, {
      chooseProjectsHome,
      newProjectFolder: (name) => Promise.resolve(there ? { parent: '/usb', folder: `/usb/${name}` } : agreed ? { parent: '/docs', folder: `/docs/${name}` } : { chosen: '/usb', why: 'The folder is not there now.', instead: '/docs' }),
    });
    await settle();
    const notice = () => card(c).querySelector('.rj-notice.rj-warn');
    const create = () => buttonByText(c, 'Create project') as HTMLButtonElement;
    expect(notice()!.textContent).toContain('The folder is not there now.');
    expect(card(c).querySelector('code')!.textContent).toBe('');
    expect(create().disabled).toBe(true);
    there = true;
    await click(buttonByText(card(c), 'Look again')!);
    await settle();
    expect(notice()).toBeNull();
    expect(card(c).querySelector('code')!.textContent).toBe('/usb/My first mod');
    there = false;
    await typeInto(nameBox(c), 'Tide');
    await settle();
    await click(buttonByText(card(c), 'Use “/docs” this time')!);
    await settle();
    expect(chooseProjectsHome).toHaveBeenLastCalledWith(true);
    expect(card(c).querySelector('code')!.textContent).toBe('/docs/Tide');
    expect(create().disabled).toBe(false);
    expect(document.activeElement).toBe(buttonByText(card(c), 'Change place…'));
  });

  it('a name with nothing to see in it says why no project can be created', async () => {
    const c = await mountApp(null);
    await typeInto(nameBox(c), '\u3164');
    expect((buttonByText(c, 'Create project') as HTMLButtonElement).disabled).toBe(true);
    expect(document.getElementById(nameBox(c).getAttribute('aria-describedby')!)!.textContent).toMatch(/^Nothing in this name can be seen\./);
  });

  it('a refusal in the example’s dialog is said there, and the folder is worked out again', async () => {
    let taken = false;
    const c = await mountApp(null, {
      newProjectFolder: (name) => Promise.resolve({ parent: '/m', folder: `/m/${name}${taken ? ' 2' : ''}` }),
      createProject: () => { taken = true; return Promise.reject(new Error('The folder this project was to go in has changed since it was shown, so nothing was made.')); },
    });
    await click(c.querySelector('[data-example="north-pole"] button:not(.rj-help)')!);
    const dialog = c.querySelector('dialog')!;
    await settle();
    await click(buttonByText(dialog, 'Create project')!);
    await settle();
    expect(dialog.querySelector('.rj-notice.rj-bad')!.textContent).toContain('nothing was made');
    expect(dialog.querySelector('code')!.textContent).toBe('/m/The North Pole 2');
    await click(buttonByText(dialog, 'Cancel')!);
    expect(c.querySelector('dialog')).toBeNull();
    expect(c.querySelector('.rj-notice.rj-bad')).toBeNull();
    expect(document.activeElement).toBe(c.querySelector('[data-example="north-pole"] button:not(.rj-help)'));
  });

  it('with no projects says what will be listed, and Open project folder… is there', async () => {
    const c = await mountApp(null);
    expect(c.querySelector('.fc-recent .rj-empty')!.textContent).toMatch(/^The projects you make or open are listed here\./);
    expect(buttonByText(c, 'Open project folder…')).toBeDefined();
    expect(c.querySelector('.fc-recent li')).toBeNull();
  });
});

describe('where the zip to share goes', () => {
  it('is said under Export options, can be changed, and goes back to the build folder', async () => {
    window.localStorage.setItem('fivecam.exportProfile', 'zip-release');
    let place: ZipPlace = { dir: '/usb', there: false };
    const chooseZipFolder = vi.fn((toBuild?: boolean) => Promise.resolve((place = { dir: toBuild ? null : '/desk', there: true })));
    const c = await mountApp(newProject('M', 'T'), { zipFolder: () => Promise.resolve(place), chooseZipFolder });
    await settle();
    const line = () => c.querySelector('.fc-export-folder')!;
    expect(line().textContent).toContain('The .zip goes into /usb');
    expect(line().querySelector('.rj-warn')!.textContent).toBe('That folder is not there now. The next export asks where the .zip goes.');
    await click(buttonByText(line(), 'Change…')!);
    expect(line().querySelector('.fc-note')!.textContent).toBe('The .zip goes into /desk');
    expect(line().querySelector('.rj-warn')).toBeNull();
    await click(buttonByText(line(), 'Use the build folder')!);
    expect(line().querySelector('.fc-note')!.textContent).toBe('The .zip goes into the project’s build folder, beside the mod.');
    expect(document.activeElement).toBe(buttonByText(line(), 'Change…'));
  });

  it('“Open folder” shows the zip, which the export was made for', async () => {
    window.localStorage.setItem('fivecam.exportProfile', 'zip-release');
    const showFolder = vi.fn(() => Promise.resolve());
    const c = await mountApp(newProject('M', 'T'), { showFolder, exportMod: () => Promise.resolve({ modDir: '/p/build/M (v 1)', zipPath: '/desk/M (v 1).zip', zipApart: true, fileCount: 3, warnings: [], explain: [] }) });
    await click(c.querySelector('.fc-export .rj-btn')!);
    await settle();
    expect(c.querySelector('.fc-toast .rj-words')!.textContent).toBe('Export done. Send “M (v 1).zip” to whoever should have the mod. What to tell them is under Details.');
    await click(buttonByText(c.querySelector('.fc-toast')!, 'Open folder')!);
    expect(showFolder).toHaveBeenCalledWith('/desk/M (v 1).zip');
  });
});

describe('the message over the editor', () => {
  it('scrolls the box in use out from under it, when focused and when typed in', async () => {
    const c = await mountApp(newProject('M', 'T'), { exportMod: () => Promise.resolve({ modDir: '/m', fileCount: 3, warnings: [], explain: [] }) });
    await click(c.querySelector('.fc-export .rj-btn')!);
    await settle();
    const main = c.querySelector<HTMLElement>('#main')!;
    main.style.overflowY = 'auto';
    const scrolled: number[] = [];
    main.scrollBy = ((to: ScrollToOptions) => scrolled.push(to.top!)) as typeof main.scrollBy;
    const at = (el: Element, top: number, bottom: number) => { el.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => '' }); };
    const box = main.querySelector<HTMLInputElement>('.editor input')!;
    at(main, 60, 700);
    at(c.querySelector('.fc-toast')!, 500, 680);
    at(box, 600, 636);
    await act(async () => { box.focus(); });
    await wait(40);
    expect(scrolled).toEqual([152]);
    await act(async () => { box.dispatchEvent(new Event('input', { bubbles: true })); });
    await wait(40);
    expect(scrolled).toEqual([152, 152]);
    // Clear of it, nothing moves; nor is a tall box pushed out above.
    at(box, 400, 436);
    await act(async () => { box.dispatchEvent(new Event('input', { bubbles: true })); });
    await wait(40);
    expect(scrolled).toHaveLength(2);
    at(box, 100, 690);
    await act(async () => { box.dispatchEvent(new Event('input', { bubbles: true })); });
    await wait(40);
    expect(scrolled.at(-1)).toBe(24);
  });
});

describe('what a control looks like says what it does', () => {
  const dir = join(process.cwd(), 'src/renderer/src');
  const sources = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx')).map((f) => [f, readFileSync(join(dir, f), 'utf8')] as const);
  it('Change, Remove and Undo are real buttons, never text', () => {
    const text = sources.flatMap(([f, s]) => [...s.matchAll(/<button\b(?:(?!<button\b)[^])*?<\/button>/g)].map((m) => m[0]).filter((b) => /rj-text-btn/.test(b) && /(?:>|'|aria-label=\{?[`"'])\s*(?:Change|Remove|Undo)\b/.test(b)).map((b) => `${f}: ${b.slice(0, 160)}`));
    expect(text).toEqual([]);
  });

  it('a drop-down shows its whole choice on more than one line, and a table keeps its words whole', () => {
    const css = readFileSync(join(dir, 'styles.css'), 'utf8');
    const rule = (selector: string) => css.slice(css.indexOf(`${selector} {`)).split('}')[0]!;
    expect(rule('.fc-app select:not([multiple], [size])')).toMatch(/appearance: base-select;[^]*height: auto;[^]*white-space: normal;/);
    expect(rule('.fc-app :is(.rj-table, .rj-table button)')).toContain('overflow-wrap: break-word;');
  });
});
