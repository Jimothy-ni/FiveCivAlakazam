// @vitest-environment jsdom
/**
 * A new item's typed boxes are columns of its own row (`changes`, project format 9). The editors keep
 * their boxes, now over the column and in its words (columnWords); a value a box cannot draw is said and can be
 * removed, with focus kept on the box; a building only given free keeps its cost box's value, unwritten.
 */
import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newBuilding, newCivilization, newImprovement, newProject, newTechnology, newUnit } from '../src/core/factory';
import { columnWords } from '../src/core/schema/tableFields';
import type { CivilizationComponent, ModComponent, ModProject } from '../src/core/types';
import { generateMod } from '../src/core/generate';
import { itemView, viewContext } from '../src/core/itemView';
import { buttonByText, click, mountApp, typeInto } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const editorTabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
const tab = async (c: HTMLElement, name: string) => click(editorTabs(c).find((t) => t.textContent?.startsWith(name))!);
const field = (c: ParentNode, key: string) => c.querySelector<HTMLElement>(`.editor [data-field="${key}"]`);

async function mount(components: ModComponent[], open: string) {
  const project = newProject('Columns', 'T');
  project.components.push(...components);
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(open))!);
  return { c, saveProject };
}
async function saved(saveProject: ReturnType<typeof vi.fn>, id: string): Promise<ModComponent> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  const p = saveProject.mock.calls.at(-1)![1] as ModProject;
  return p.components.find((x) => x.id === id)!;
}

describe('a new item’s boxes are columns of its own row', () => {
  it('a unit’s strength box writes Combat in its changes, in the column’s words', async () => {
    const u = newUnit('Raider');
    const { c, saveProject } = await mount([u], 'Raider');
    const box = field(c, 'Combat')!;
    expect(box.textContent).toContain(columnWords('Units', 'Combat')!.spec.label);
    await typeInto(box.querySelector('input')!, '17');
    expect((await saved(saveProject, u.id)).columns).toEqual({ Combat: 17 });
  });

  it('a value a box cannot draw is said, and Remove takes it away with focus kept on the box', async () => {
    const u = newUnit('Odd');
    u.columns = { Combat: 'abc', Moves: 3 };
    const { c, saveProject } = await mount([u], 'Odd');
    const box = field(c, 'Combat')!;
    expect(box.textContent).toContain('Holds “abc”, which this box cannot show.');
    await click(box.querySelector('button[aria-label="Remove the value of Combat strength"]')!);
    expect(document.activeElement).toBe(field(c, 'Combat')!.querySelector('input'));
    expect(field(c, 'Combat')!.textContent).not.toContain('Holds');
    expect((await saved(saveProject, u.id)).columns).toEqual({ Moves: 3 });
  });

  it('a building’s free building is a kind of building (its class), and this mod’s own kinds are offered', async () => {
    const hall = newBuilding('Walrus Hall');
    const b = newBuilding('Gate');
    const { c } = await mount([hall, b], 'Gate');
    await tab(c, 'Empire and one-time effects');
    const box = field(c, 'FreeBuilding')!;
    expect(box.textContent).toContain(columnWords('Buildings', 'FreeBuilding')!.spec.label);
    const input = box.querySelector<HTMLInputElement>('.fc-combobox input')!;
    await typeInto(input, 'walrus');
    expect(Array.from(box.querySelectorAll('.fc-picker-list .rj-item')).map((o) => o.textContent)).toEqual(['Walrus Hall (this mod)']);
  });

  it('a building only given free keeps its cost box’s value, written as -1 (nobody can pay it)', () => {
    const b = newBuilding('Gift');
    b.ext.availability = { mode: 'freeOnly' };
    b.columns = { Cost: 80 };
    const project = newProject('M', 'T');
    project.components.push(b);
    expect(itemView(b, viewContext(project, '')).get('Cost')).toBe(-1);
    const sql = String(generateMod(project).files.find((f) => f.path.startsWith('SQL/Building_'))!.content);
    expect(sql).toMatch(/Cost = -1/);
    expect(sql).not.toMatch(/Cost = 80/);
  });

  it('a leader’s personality box shows its starting value and writes Leaders.<column>', async () => {
    const civ = newCivilization('Folk');
    civ.lists = { Civilization_CityNames: { added: [{ CityName: 'Capital' }] } };
    const { c, saveProject } = await mount([civ], 'Folk');
    await tab(c, 'Computer player');
    const fold = c.querySelector<HTMLDetailsElement>('.editor details[data-field="Leaders"]')!;
    await act(async () => {
      fold.open = true;
    });
    const box = field(c, 'Leaders.Boldness')!.querySelector('input')!;
    expect(box.value).toBe('6');
    await typeInto(box, '9');
    expect(((await saved(saveProject, civ.id)) as CivilizationComponent).ext.leader.columns).toEqual({ Boldness: 9 });
  });

  it('a technology starts with its four columns set; "Also on hills" is a column that also writes the hills row', () => {
    expect(Object.keys(newTechnology('T').columns).sort()).toEqual(['Cost', 'Era', 'GridX', 'GridY']);
    const imp = newImprovement('Terrace');
    imp.columns = { HillsMakesValid: 1 };
    const project = newProject('M', 'T');
    project.components.push(imp);
    const sql = String(generateMod(project).files.find((f) => f.path.startsWith('SQL/Improvement_'))!.content);
    expect(sql).toContain("INSERT INTO Improvement_ValidTerrains (ImprovementType, TerrainType) VALUES ('IMPROVEMENT_TERRACE', 'TERRAIN_HILL');");
  });
});
