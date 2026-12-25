// @vitest-environment jsdom
/**
 * An encyclopedia page's editor opens with its two tabs, its section, place and
 * advisor pickers in words, its place offering only pages of its section, and "Where it appears" showing the section
 * as the game lists it; a change to a game page shows the same boxes with its own words for a new title and text.
 */
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { newConcept, newTweak } from '../src/core/factory';
import type { ConceptComponent, TweakComponent } from '../src/core/types';
import { field, mountOn, tab, tabNames } from './support/clonedEditor';
import { openIntro, unmountAll } from './support/renderer';
import { moreOf } from './support/popover';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const text = (c: HTMLElement) => c.querySelector('.editor')!.textContent ?? '';
/** A picker's choices, as its list shows them once it has focus. */
async function optionsOf(el: Element): Promise<string[]> {
  // A short list is a plain select; a longer one a combobox whose list shows once it has focus.
  const select = el.querySelector('select');
  if (select) return Array.from(select.options).map((o) => o.textContent ?? '');
  const input = el.querySelector('input')!;
  await act(async () => { input.focus(); input.click(); });
  const out = Array.from(input.closest('.fc-combobox')!.querySelectorAll('[role=option]')).map((o) => o.textContent ?? '');
  await act(async () => input.blur());
  return out;
}

describe('the encyclopedia page editor', () => {
  it('opens with its intro, two tabs and its boxes in words', async () => {
    const page: ConceptComponent = { ...newConcept('Orchard Lore'), texts: { Summary: 'Apples.' } };
    const { c } = await mountOn([page], 'Orchard Lore');
    expect(tabNames(c)).toEqual(['Basics', 'Related pages']);
    expect(text(c)).toMatch(/Game Concepts/);
    await openIntro(c);
    expect(text(c)).toMatch(/a mod cannot add a section/);
    for (const key of ['name', 'CivilopediaHeaderType', 'InsertBefore', 'texts.Summary']) expect(field(c, key), key).toBeTruthy();
    expect(field(c, 'assets.icon')).toBeNull();
    const sections = await optionsOf(field(c, 'CivilopediaHeaderType')!);
    expect(sections).toContain('Cities');
    expect(sections).toContain('World Congress');
    expect(sections.join(' ')).not.toMatch(/HEADER_/);
    // Its place: only pages of Cities, in words, and "At the end of its section".
    const place = await optionsOf(field(c, 'InsertBefore')!);
    expect(place).toContain('At the end of its section');
    expect(place).toContain('Founding cities');
    expect(place).not.toContain('Combat');
    expect(place.join(' ')).not.toMatch(/CONCEPT_/);
    // Where it appears: last of Cities' 37, after the game's last page there.
    expect(text(c)).toMatch(/Where it appears/);
    expect(text(c)).toMatch(/Cities: page 37 of 37/);
    expect(text(c)).toMatch(/Orchard Lore \(this page\)/);
    await tab(c, 'Related pages');
    for (const key of ['Advisor', 'Concepts_RelatedConcept']) expect(field(c, key), key).toBeTruthy();
    expect(await optionsOf(field(c, 'Advisor')!)).toEqual(expect.arrayContaining(['Economic advisor', 'Science advisor']));
    expect(field(c, 'Concepts_RelatedConcept')!.textContent).toMatch(/advisor’s window/);
  });

  it('a place chosen before the section changed is shown by its name and section, never as a code', async () => {
    const page: ConceptComponent = { ...newConcept('Orchard Lore'), columns: { CivilopediaHeaderType: 'HEADER_COMBAT', Advisor: 'MILITARY', InsertBefore: 'CONCEPT_FOUNDING_CITIES' }, texts: { Summary: 'x' } };
    const { c } = await mountOn([page], 'Orchard Lore');
    const place = await optionsOf(field(c, 'InsertBefore')!);
    expect(place).toContain('Founding cities (in Cities)');
    expect(field(c, 'InsertBefore')!.querySelector('input')!.value).toBe('Founding cities (in Cities)');
    expect(text(c)).not.toMatch(/CONCEPT_/);
  });

  it('a change to a game page offers a new title and new text, the section and place, and the related pages', async () => {
    const t: TweakComponent = { ...newTweak('Cities page changes'), name: 'Cities page changes', area: 'concept', row: { existing: 'CONCEPT_CITIES' } };
    const { c } = await mountOn([t], 'Cities page changes');
    for (const key of ['texts.Description', 'texts.Summary', 'CivilopediaHeaderType', 'InsertBefore']) expect(field(c, key), key).toBeTruthy();
    expect(field(c, 'texts.Description')!.textContent).toMatch(/New title/);
    expect(field(c, 'texts.Summary')!.textContent).toMatch(/New text/);
    expect(field(c, 'texts.Summary')!.textContent).not.toMatch(/tooltip/);
    expect(tabNames(c)).toContain('Related pages');
    await tab(c, 'Related pages');
    const related = field(c, 'Concepts_RelatedConcept')!;
    expect(related.textContent).toMatch(/Founding cities/);
    expect(related.textContent).not.toMatch(/CONCEPT_/);
  });

  it('a change to an end-of-game rank shows its score, a new name and a new quote, in words', async () => {
    const t: TweakComponent = { ...newTweak('Rank 2 changes'), name: 'Rank 2 changes', area: 'historicRanking', row: { existing: 'TXT_KEY_DQ_LEADER_NAME_2' } };
    const { c } = await mountOn([t], 'Rank 2 changes');
    for (const key of ['LeaderScore', 'texts.HistoricLeader', 'texts.LeaderQuote']) expect(field(c, key), key).toBeTruthy();
    expect(field(c, 'LeaderScore')!.textContent).toMatch(/Score needed/);
    expect(await moreOf(field(c, 'LeaderScore')!)).toMatch(/would never be given/);
    expect(field(c, 'texts.HistoricLeader')!.textContent).toMatch(/New name/);
    expect(field(c, 'texts.LeaderQuote')!.textContent).toMatch(/New quote/);
    expect(text(c)).not.toMatch(/description text is not changed/);
    expect(text(c)).not.toMatch(/TXT_KEY/);
  });

  it('a change’s place picker offers only its section’s pages, never itself, and shows where it appears', async () => {
    const t: TweakComponent = { ...newTweak('Cities page changes'), name: 'Cities page changes', area: 'concept', row: { existing: 'CONCEPT_CITIES' } };
    const { c } = await mountOn([t], 'Cities page changes');
    const place = await optionsOf(field(c, 'InsertBefore')!);
    expect(place).toContain('Where the game puts it');
    expect(place).toContain('Founding cities');
    expect(place).not.toContain('Cities');
    expect(place).not.toContain('Combat');
    expect(text(c)).toMatch(/Where it appears/);
    expect(text(c)).toMatch(/Cities: page 1 of 36/);
  });

  it('a related row never offers the page itself nor a page already listed; a mirrored row is named in words', async () => {
    const alpha: ConceptComponent = { ...newConcept('Alpha Page'), texts: { Summary: 'x' }, lists: { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_BETA_PAGE' }] } } };
    const beta: ConceptComponent = { ...newConcept('Beta Page'), texts: { Summary: 'x' }, lists: { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_CITIES' }, {}] } } };
    const { c } = await mountOn([alpha, beta], 'Beta Page');
    await tab(c, 'Related pages');
    const list = field(c, 'Concepts_RelatedConcept')!;
    expect(list.textContent).toContain('Also here, set by “Alpha Page”: Alpha Page');
    expect(list.textContent).not.toMatch(/CONCEPT_/);
    const second = list.querySelector('[data-field="Concepts_RelatedConcept#1"]')!;
    const offered = await optionsOf(second);
    expect(offered).not.toContain('Cities');
    expect(offered.some((o) => o.startsWith('Beta Page'))).toBe(false);
    expect(offered).toContain('Alpha Page (this mod)');
  });

  it('a change with no game page chosen says nothing about the game’s rows', async () => {
    const t: TweakComponent = { ...newTweak('Page change'), name: 'Page change', area: 'concept', row: { existing: '' } };
    const { c } = await mountOn([t], 'Page change');
    expect(text(c)).not.toMatch(/The game’s +has none/);
  });

  it('Go to on a related row’s problem lands on that row, not the first', async () => {
    const pg: ConceptComponent = { ...newConcept('Orchard Lore'), texts: { Summary: 'x' }, lists: { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_CITIES' }, { RelatedConcept: 'CONCEPT_NOT_A_PAGE' }] } } };
    const { c } = await mountOn([pg], 'Orchard Lore');
    const { issueField, focusField } = await import('../src/renderer/src/editors/shared/widgets');
    const { validateProject } = await import('../src/core/validate');
    const { newProject } = await import('../src/core/factory');
    const p = newProject('P', 'T');
    p.components.push(pg);
    const issue = validateProject(p).find((i) => i.componentId === pg.id && /neither the game nor this mod has/.test(i.message))!;
    expect(issue.row).toBe(1);
    await tab(c, 'Related pages');
    await act(async () => {
      focusField(issueField(issue)!);
      await new Promise((r) => setTimeout(r, 40));
    });
    const row = c.querySelector('[data-field="Concepts_RelatedConcept#1"]')!;
    expect(row.contains(document.activeElement)).toBe(true);
  });
});

