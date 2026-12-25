// @vitest-environment jsdom
/**
 * The Welcome page's suggested mod name is selected when the box gets focus,
 * so a beginner who starts typing replaces "My first mod" instead of adding to it.
 * The two app switches carry their own short names.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertFolderFreeForNewProject } from '../src/main/projectFiles';
import { buttonByText, click, mountApp, unmountAll } from './support/renderer';

afterEach(() => unmountAll());

describe('welcome name box', () => {
  it('selects the suggested name on focus', async () => {
    await mountApp(null);
    const box = [...document.querySelectorAll('input')].find((i) => (i as HTMLInputElement).value === 'My first mod') as HTMLInputElement;
    expect(box).toBeTruthy();
    box.focus();
    expect(box.selectionStart).toBe(0);
    expect(box.selectionEnd).toBe('My first mod'.length);
  });
});

describe('welcome version', () => {
  it('shows the version from package.json, so two copies of the app can be told apart', async () => {
    const { readFileSync } = await import('node:fs');
    const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    const c = await mountApp(null);
    expect(c.textContent).toContain(`Version ${version.replace("-", ".")}`);
  });
});

describe('a new project in a folder that cannot take one', () => {
  it('says why and what to do in the message itself, not under Technical details', async () => {
    // The real refusals of the main process, for a folder with files, a project and a project's backup copy.
    const refusals: string[] = [];
    for (const name of ['notes.txt', 'project.5cam.json', 'project.5cam.json.bak']) {
      const dir = await mkdtemp(join(tmpdir(), '5cam-new-'));
      await writeFile(join(dir, name), '{}');
      refusals.push(await assertFolderFreeForNewProject(dir).then(() => '', (e: Error) => e.message));
      await rm(dir, { recursive: true });
    }
    for (const refusal of refusals) {
      const c = await mountApp(null, { createProject: () => Promise.reject(new Error(refusal)) });
      await click(buttonByText(c, /^Create project/)!);
      const notice = c.querySelector('.rj-notice.rj-bad')!;
      expect(notice.textContent).toContain(`The project could not be created. ${refusal}`);
      expect(notice.querySelector('details')).toBeNull();
      await unmountAll();
      document.body.replaceChildren();
    }
    expect(refusals[0]).toMatch(/already has files in it \(notes\.txt\)\. Choose an empty folder/);
  });

  it('keeps any other failure under Technical details', async () => {
    const c = await mountApp(null, { createProject: () => Promise.reject(new Error('EACCES: permission denied')) });
    await click(buttonByText(c, /^Create project/)!);
    const notice = c.querySelector('.rj-notice.rj-bad')!;
    expect(notice.querySelector('strong')!.parentElement!.textContent).toBe('The project could not be created.');
    expect(notice.querySelector('details')!.textContent).toContain('EACCES');
  });
});
