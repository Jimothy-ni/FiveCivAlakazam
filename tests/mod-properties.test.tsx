// @vitest-environment jsdom
/**
 * Mod properties: three parts with Advanced folded, the identifier prefix
 * filled in from the mod's name, and another mod picked from its .modinfo
 * instead of typing its id.
 */
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { defaultTypePrefix, newProject, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import type { ModProject } from '../src/core/types';
import type { ModinfoInspection } from '../src/core/inspect';
import { boxName, buttonByText, click, mountApp } from './support/renderer';

const field = (c: Element, name: string) =>
  Array.from(c.querySelectorAll('.rj-field')).find((f) => boxName(f) === name) as HTMLElement | undefined;
const openProperties = async (c: HTMLElement) => click(Array.from(c.querySelectorAll('button')).find((b) => b.textContent?.includes('Mod properties'))!);
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 1200));
  });

describe('the identifier prefix', () => {
  it('is made from the name: initials of several words, the first three letters of one', () => {
    expect(defaultTypePrefix('My First Mod')).toBe('MFM');
    expect(defaultTypePrefix('Atlantis')).toBe('ATL');
    expect(defaultTypePrefix('2 Fast')).toBe('M2F');
    expect(defaultTypePrefix('!!!')).toBe('');
  });

  it('keeps a new unit called "Warrior" clear of the game’s Warrior', () => {
    const p = newProject('My First Mod', 'Me', { typePrefix: defaultTypePrefix('My First Mod') });
    p.components.push(newUnit('Warrior'));
    expect(validateProject(p).filter((i) => /already exists in the base game|base game/i.test(i.message) && i.severity === 'error')).toEqual([]);
    const bare = newProject('My First Mod', 'Me');
    bare.components.push(newUnit('Warrior'));
    expect(validateProject(bare).some((i) => i.severity === 'error' && i.field === 'name')).toBe(true);
  });
});

describe('the page', () => {
  it('has About your mod and Compatibility open and Advanced folded', async () => {
    const c = await mountApp(newProject('Props', 'T'));
    await openProperties(c);
    const headings = Array.from(c.querySelectorAll('.editor h2')).map((h) => h.textContent);
    expect(headings).toEqual(expect.arrayContaining(['About your mod', 'Compatibility']));
    expect(field(c, 'One-line summary')).toBeTruthy();
    expect(field(c, 'Your name (author)')).toBeTruthy();
    const advanced = Array.from(c.querySelectorAll('details')).find((d) => d.querySelector('summary')?.textContent?.startsWith('Advanced'))!;
    expect(advanced.open).toBe(false);
    // The id is not the first thing a beginner meets.
    expect(c.querySelector('.editor')!.textContent).not.toMatch(/GUID/);
  });

  it('“Choose an installed mod…” fills the id and title from the picked .modinfo', async () => {
    const saves: ModProject[] = [];
    const p = newProject('Props', 'T');
    p.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: '', title: '' }];
    const inspection = { id: '{1a2b3c4d-0000-4000-8000-00000000abcd}', name: 'Wider World', version: 3 } as unknown as ModinfoInspection;
    const c = await mountApp(p, {
      inspectMod: () => Promise.resolve({ file: '/mods/cp.modinfo', inspection }),
      detectModsFolders: () => Promise.resolve(['/home/me/MODS']),
      saveProject: (_d, project) => (saves.push(structuredClone(project)), Promise.resolve()),
    });
    await openProperties(c);
    expect(c.textContent).toContain('/home/me/MODS');
    await click(buttonByText(c, 'Choose an installed mod…')!);
    await act(async () => {
      await Promise.resolve();
    });
    await settle();
    const rel = saves.at(-1)!.properties.modRelationships![0]!;
    // The mod's own spelling of its id, braces taken off (game test G516 asks whether case matters).
    expect(rel.id).toBe('1a2b3c4d-0000-4000-8000-00000000abcd');
    expect(rel.title).toBe('Wider World');
    expect(Array.from(c.querySelectorAll('option')).map((o) => o.textContent)).toContain('Needs it');
  });

  it('a mod with no id in its .modinfo says so and changes nothing', async () => {
    const p = newProject('Props', 'T');
    p.properties.modRelationships = [{ relation: 'block', target: 'mod', id: '', title: '' }];
    const inspection = { id: null, name: 'Broken' } as unknown as ModinfoInspection;
    const c = await mountApp(p, { inspectMod: () => Promise.resolve({ file: '/mods/b.modinfo', inspection }) });
    await openProperties(c);
    await click(buttonByText(c, 'Choose an installed mod…')!);
    await act(async () => {
      await Promise.resolve();
    });
    expect(c.textContent).toContain('Broken does not record an id in its files');
  });
});
