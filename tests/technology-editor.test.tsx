// @vitest-environment jsdom
/**
 * The technology editor: four tabs, "Leads to" (a game technology now needs
 * this one), a new technology that opens with no warning, the era's cost
 * suggestion, the square's "Taken by" note, the discovery speech and "Units can
 * cross water", and the base tree data the editor reads, checked against the
 * CSVs.
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newProject, newTechnology, newTweak } from '../src/core/factory';
import { componentTypeName, normalizeTypePrefix } from '../src/core/ids';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { TECHNOLOGIES } from '../src/core/schema/civ5data';
import { ERA_TECH_SPANS, freeTechSpot, techSpeech } from '../src/core/schema/tableFields/technologies';
import type { ModComponent, ModProject, TechnologyComponent } from '../src/core/types';
import { parseCsv } from '../src/core/vendor/modules/csv';
import { buttonByText, chooseOption, click, mountApp } from './support/renderer';
import { pickEdit } from './support/lists';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const csv = (name: string) => {
  const [head = [], ...rows] = parseCsv(readFileSync(join(process.cwd(), 'docs/reference/civ5db', `${name}.csv`), 'utf8'));
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
};
const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Techs', 'T');
  p.components.push(...components);
  return p;
};
/** Its problems, but for the icon every new technology still needs. */
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id).filter((i) => i.field !== 'assets.icon');
const techXml = (p: ModProject) => generateMod(p).files.find((f) => f.path.startsWith('XML/Tech_'))!.content;

describe('base tree data', () => {
  it('TECHNOLOGIES holds every base technology with its square and what it requires', () => {
    const techs = csv('Technologies');
    const pre = csv('Technology_PrereqTechs');
    expect(TECHNOLOGIES.map((t) => t.type).sort()).toEqual(techs.map((t) => t.Type).sort());
    for (const t of TECHNOLOGIES) {
      const row = techs.find((r) => r.Type === t.type)!;
      expect([t.era, t.gridX, t.gridY], t.type).toEqual([row.Era, Number(row.GridX), Number(row.GridY)]);
      expect([...t.prereqs].sort(), t.type).toEqual(pre.filter((r) => r.TechType === t.type).map((r) => r.PrereqTech).sort());
    }
  });

  it('the discovery speech of every base technology is its own', () => {
    for (const row of csv('Technologies')) expect(techSpeech(row.Type!), row.Type).toEqual({ AudioIntro: row.AudioIntro, AudioIntroHeader: row.AudioIntroHeader });
  });

  it('the era spans are the CSV’s costs and columns', () => {
    const techs = csv('Technologies');
    for (const s of ERA_TECH_SPANS) {
      const mine = techs.filter((t) => t.Era === s.era);
      expect(s.minCost, s.era).toBe(Math.min(...mine.map((t) => Number(t.Cost))));
      expect(s.maxCost, s.era).toBe(Math.max(...mine.map((t) => Number(t.Cost))));
      expect(s.minX, s.era).toBe(Math.min(...mine.map((t) => Number(t.GridX))));
      expect(s.maxX, s.era).toBe(Math.max(...mine.map((t) => Number(t.GridX))));
    }
    expect(ERA_TECH_SPANS.find((s) => s.era === 'ERA_MODERN')!.midCost).toBe(3600);
  });
});

describe('a new technology', () => {
  it('opens with no warning: a free square of its era, the era’s cost, the technology to its left required', () => {
    // Ancient, so a beginner's first technology requires no Modern one.
    const t = newTechnology('Aerodynamics');
    expect(t.columns.Era).toBe('ERA_ANCIENT');
    expect(t.columns.Cost).toBe(ERA_TECH_SPANS.find((s) => s.era === 'ERA_ANCIENT')!.midCost);
    expect(t.columns.GridX).toBe(2);
    const modern = newTechnology('Aerodynamics', 'ERA_MODERN');
    expect(modern.columns.Cost).toBe(3600);
    expect(modern.columns.GridX).toBe(12);
    expect(t.lists?.Technology_PrereqTechs?.added).toHaveLength(1);
    const p = projectOf(t);
    expect(issuesOf(p, t.id)).toEqual([]);
    expect(generateMod(p).warnings.filter((w) => w.componentId === t.id)).toEqual([]);
  });

  it('a second one takes another free square', () => {
    const a = newTechnology('A');
    const b = newTechnology('B', 'ERA_MODERN', new Set([`${a.columns.GridX},${a.columns.GridY}`]));
    expect(`${b.columns.GridX},${b.columns.GridY}`).not.toBe(`${a.columns.GridX},${a.columns.GridY}`);
    expect(issuesOf(projectOf(a, b), b.id)).toEqual([]);
  });

  it('every base era gets a free square and a technology to require', () => {
    for (const s of ERA_TECH_SPANS) {
      const t = newTechnology('X', s.era);
      expect(issuesOf(projectOf(t), t.id), s.era).toEqual([]);
    }
    // An era this mod adds: column 18, after the newest technology.
    expect(freeTechSpot('ERA_MINE_SPACE')).toMatchObject({ gridX: 18, prereq: 'TECH_FUTURE_TECH' });
  });
});

describe('Leads to', () => {
  it('writes a Technology_PrereqTechs row on the game technology', () => {
    const t = newTechnology('Steam Logic', 'ERA_INDUSTRIAL');
    t.columns = { ...t.columns, GridX: 9 };
    t.columns = { ...t.columns, GridY: 0 };
    t.lists = { ...t.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_SCIENTIFIC_THEORY']) };
    t.ext.leadsTo = ['TECH_ELECTRICITY'];
    const p = projectOf(t);
    expect(techXml(p)).toMatch(/<Row>\s*<TechType>TECH_ELECTRICITY<\/TechType>\s*<PrereqTech>TECH_STEAM_LOGIC<\/PrereqTech>\s*<\/Row>/);
    expect(issuesOf(p, t.id).filter((i) => i.field === 'ext.leadsTo')).toEqual([]);
    expect(generateMod(p).explain.find((e) => e.title === 'Technology: Steam Logic')!.details).toContain('Leads to: Electricity now also requires it.');
  });

  it('refuses a loop: a technology cannot lead to one it already needs', () => {
    const t = newTechnology('Late Bronze', 'ERA_MEDIEVAL');
    t.lists = { ...t.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_STEEL']) };
    t.ext.leadsTo = ['TECH_BRONZE_WORKING'];
    const e = issuesOf(projectOf(t), t.id).filter((i) => i.severity === 'error' && i.field === 'ext.leadsTo');
    expect(e).toHaveLength(1);
    expect(e[0]!.message).toMatch(/already needs Bronze Working first .*Steel needs Metal Casting needs Iron Working needs Bronze Working/);
  });

  it('refuses one in both lists, one of this mod, and warns on a backwards line', () => {
    const own = newTechnology('Own', 'ERA_MODERN');
    const t = newTechnology('Mixed', 'ERA_MODERN');
    const p = projectOf(own, t);
    t.ext.leadsTo = [String(t.lists!.Technology_PrereqTechs!.added![0]!.PrereqTech), componentTypeName('technology', own, normalizeTypePrefix(p.properties.typePrefix)), 'TECH_PLASTIC'];
    const issues = issuesOf(p, t.id).filter((i) => i.field === 'ext.leadsTo');
    expect(issues.some((i) => i.severity === 'error' && /both required by it and in “Leads to”/.test(i.message))).toBe(true);
    expect(issues.some((i) => i.severity === 'error' && /one of this mod’s technologies/.test(i.message))).toBe(true);
    // It requires a column-11 technology and leads to Plastics in column 12: one plain message that no column fits.
    const fit = issuesOf(p, t.id).filter((i) => i.severity === 'warning' && /no column fits it/.test(i.message));
    expect(fit.map((i) => i.field)).toEqual(['GridX']);
    // With nothing required, the backwards line is said on its own.
    const lone = newTechnology('Lone', 'ERA_MODERN');
    lone.lists = { ...lone.lists, Technology_PrereqTechs: pickEdit('PrereqTech', []) };
    lone.columns = { ...lone.columns, GridX: 13 };
    lone.ext.leadsTo = ['TECH_PLASTIC'];
    expect(issuesOf(projectOf(lone), lone.id).some((i) => i.field === 'ext.leadsTo' && /Plastics is in column 12, not to the right/.test(i.message))).toBe(true);
  });
});

const editorTabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
const tab = async (c: HTMLElement, name: string) => click(editorTabs(c).find((t) => t.textContent?.startsWith(name))!);
const field = (c: ParentNode, key: string) => c.querySelector<HTMLElement>(`.editor [data-field="${key}"]`);

async function mount(components: ModComponent[], open: string) {
  const project = projectOf(...components);
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject });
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
async function saved(saveProject: ReturnType<typeof vi.fn>, name: string): Promise<TechnologyComponent> {
  const p = await savedProject(saveProject);
  return p.components.find((x) => x.name === name) as TechnologyComponent;
}
async function pickOption(input: HTMLInputElement, label: string) {
  await act(async () => { input.focus(); input.click(); });
  const opt = Array.from(input.closest('.fc-combobox')!.querySelectorAll('[role=option]')).find((o) => o.textContent === label);
  expect(opt, `option ${label}`).toBeTruthy();
  await act(async () => {
    opt!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

describe('the technology editor', () => {
  it('has four tabs by goal', async () => {
    const { c } = await mount([newTechnology('Sky Lore')], 'Sky Lore');
    expect(editorTabs(c).map((t) => t.textContent)).toEqual(['Basics', 'What it unlocks', 'Text and art 1 to do', 'More settings']);
  });

  it('offers the era’s cost when the cost is outside it, and says who holds the square', async () => {
    const t = newTechnology('Sky Lore', 'ERA_MODERN');
    t.columns = { ...t.columns, Era: 'ERA_ANCIENT' };
    t.columns = { ...t.columns, GridX: 0 };
    t.columns = { ...t.columns, GridY: 5 }; // Agriculture's square
    const { c, saveProject } = await mount([t], 'Sky Lore');
    expect(field(c, 'GridX')!.closest('.editor')!.textContent).toMatch(/Taken by Agriculture/);
    await click(buttonByText(c.querySelector('.editor')!, /Use Ancient cost \(40\)/)!);
    expect((await saved(saveProject, 'Sky Lore')).columns.Cost).toBe(40);
    await click(buttonByText(c.querySelector('.editor')!, /Move to a free spot/)!);
    const moved = await saved(saveProject, 'Sky Lore');
    expect(`${moved.columns.GridX},${moved.columns.GridY}`).not.toBe('0,5');
    // Nothing is on the new square, but a Modern prerequisite is to its right: the note agrees with the column warning.
    expect(c.querySelector('.editor')!.textContent).toMatch(/Nothing else is on this square, but this column does not fit/);
  });

  it('“Move to a free spot” goes to the right of what it requires when it can', async () => {
    const [first, second] = [newTechnology('Sky Lore', 'ERA_T_SKY'), newTechnology('Star Lore', 'ERA_T_SKY')];
    second.lists = { Technology_PrereqTechs: pickEdit('PrereqTech', [componentTypeName('technology', first, normalizeTypePrefix(projectOf().properties.typePrefix))]) };
    const { c, saveProject } = await mount([first, second], 'Star Lore');
    await click(buttonByText(c.querySelector('.editor')!, /Move to a free spot/)!);
    expect((await saved(saveProject, 'Star Lore')).columns.GridX).toBe(19);
  });

  it('"Leads to" adds a game technology', async () => {
    const { c, saveProject } = await mount([newTechnology('Sky Lore')], 'Sky Lore');
    await pickOption(field(c, 'ext.leadsTo')!.querySelector('.fc-combobox input')!, 'Plastics');
    expect((await saved(saveProject, 'Sky Lore')).ext.leadsTo).toEqual(['TECH_PLASTIC']);
  });

  it('"Units can cross water" and the discovery speech write their columns', async () => {
    const { c, saveProject } = await mount([newTechnology('Sky Lore')], 'Sky Lore');
    await tab(c, 'What it unlocks');
    await chooseOption(field(c, 'AllowsEmbarking')!.querySelector('select')!, 'ocean');
    // (Its cost, era and square are its columns too, set from the start.)
    expect((await saved(saveProject, 'Sky Lore')).columns).toMatchObject({ EmbarkedAllWaterPassage: 1 });
    await tab(c, 'Text and art');
    await pickOption(field(c, 'AudioIntro')!.querySelector('.fc-combobox input')!, 'Penicillin');
    expect((await saved(saveProject, 'Sky Lore')).columns).toMatchObject({
      EmbarkedAllWaterPassage: 1,
      AudioIntro: 'AS2D_TECH_PENICLLIN',
      AudioIntroHeader: 'AS2D_HEADING_TECH_PENICLLIN',
    });
  });

  it.each(['TECH_MINING', null, undefined])('reuses the Warrior change that owns the prerequisite, or the last change if none owns it (prerequisite: %s)', async (prerequisite) => {
    const alreadySet = prerequisite !== undefined;
    const first = newTweak('Warrior strength');
    first.columns = alreadySet ? { Combat: 9, PrereqTech: prerequisite } : { Combat: 9 };
    const last = newTweak('Warrior cost');
    last.columns = { Cost: 50 };
    const { c, saveProject } = await mount([first, last, newTechnology('Sky Lore')], 'Sky Lore');
    await tab(c, 'What it unlocks');
    const box = field(c, 'makeNeed')!;
    await pickOption(box.querySelector('.fc-combobox input')!, 'Warrior');
    await click(buttonByText(box, 'Make it need this technology')!);
    const project = await savedProject(saveProject);
    expect(project.components).toHaveLength(3);
    const owner = alreadySet ? first : last;
    expect(c.querySelector('.fc-side [aria-current="true"]')?.textContent).toContain(owner.name);
    expect(project.components.find((x) => x.id === owner.id)).toMatchObject({
      name: owner.name,
      columns: { ...owner.columns, PrereqTech: 'TECH_SKY_LORE' },
    });
    const other = alreadySet ? last : first;
    expect(project.components.find((x) => x.id === other.id)?.columns).toEqual(other.columns);
  });

  it('creates a change for a building with no existing change', async () => {
    const { c, saveProject } = await mount([newTweak(), newTechnology('Sky Lore')], 'Sky Lore');
    await tab(c, 'What it unlocks');
    const box = field(c, 'makeNeed')!;
    await chooseOption(box.querySelector('select')!, 'building');
    await pickOption(box.querySelector('.fc-combobox input')!, 'Monument');
    await click(buttonByText(box, 'Make it need this technology')!);
    const project = await savedProject(saveProject);
    expect(project.components).toHaveLength(3);
    expect(project.components.at(-1)).toMatchObject({ area: 'building', row: { existing: 'BUILDING_MONUMENT' }, columns: { PrereqTech: 'TECH_SKY_LORE' } });
  });

  it('lists what this mod unlocks with it', async () => {
    const t = newTechnology('Sky Lore');
    const deeper = newTechnology('Deeper Lore');
    deeper.lists = { ...deeper.lists, Technology_PrereqTechs: pickEdit('PrereqTech', [componentTypeName('technology', t, '')]) };
    const { c } = await mount([t, deeper], 'Sky Lore');
    await tab(c, 'What it unlocks');
    expect(field(c, 'unlockedBy')!.textContent).toMatch(/Technology: Deeper Lore/);
  });

  it('keeps how much computer players want it as Technology_Flavors rows, with a note while there are none', async () => {
    const { c } = await mount([newTechnology('Sky Lore')], 'Sky Lore');
    await tab(c, 'More settings');
    expect(c.querySelector('.editor')!.textContent).toMatch(/with none they may ignore this technology/);
  });
});
