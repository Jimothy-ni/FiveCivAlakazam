/**
 * Helpers for the cloned-kind editor tests (policy, belief, game speed,
 * difficulty): mount the app on one component, switch tabs, find a field by its
 * key, save and read back.
 */
import { vi, expect } from 'vitest';
import { act } from 'react';
import { newProject } from '../../src/core/factory';
import type { ModComponent, ModProject } from '../../src/core/types';
import type { FiveCamApi } from '../../src/preload/api';
import { buttonByText, click, mountApp } from './renderer';

export const editorTabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
export const tabNames = (c: HTMLElement) => editorTabs(c).map((t) => t.textContent?.replace(/ \d+ (?:(?:warning|error|problem)s?|to do)$/, ''));
export const tab = async (c: HTMLElement, name: string) => click(editorTabs(c).find((t) => t.textContent?.startsWith(name))!);
/**
 * The box keyed `key` in the open editor, matched exactly: jsdom's attribute selector matches a value in any case
 * (`[data-field="cost"]` finds `Cost`), which once let tests keep keys the app no longer gives.
 */
export const field = (c: ParentNode, key: string) =>
  [...c.querySelectorAll<HTMLElement>(`.editor [data-field="${key}"]`)].find((e) => e.getAttribute('data-field') === key) ?? null;

export async function mountOn(components: ModComponent[], open: string, bridge: Partial<FiveCamApi> = {}) {
  const project = newProject('P5', 'T');
  project.components.push(...components);
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject, ...bridge });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(open))!);
  return { c, saveProject };
}

export async function savedComponent<T extends ModComponent>(saveProject: ReturnType<typeof vi.fn>, name: string): Promise<T> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  const p = saveProject.mock.calls.at(-1)![1] as ModProject;
  return p.components.find((x) => x.name === name) as T;
}

export async function pickOption(input: HTMLInputElement, label: string) {
  await act(async () => { input.focus(); input.click(); });
  const opt = Array.from(input.closest('.fc-combobox')!.querySelectorAll('[role=option]')).find((o) => o.textContent === label);
  expect(opt, `option ${label}`).toBeTruthy();
  await act(async () => {
    opt!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}
