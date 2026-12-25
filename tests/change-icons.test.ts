/**
 * A change's own icons: every change area whose table has an icon atlas takes an icon of
 * its own (and a civilization's symbol, a unit's map flag), from one rule over the table's columns (areas.ts
 * `changeIcons`). Each written as a modder would: an IconTextureAtlases row per size the game's own atlases of that
 * column carry, and an UPDATE of the row's atlas and index. Measured on the real all-DLC export.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { buildMod, filledGrid } from '../src/core/build';
import { validateProject, packageNeeds } from '../src/core/validate';
import { areaAssets, ownIconColumns, strayParts } from '../src/core/schema/areas';
import { ATLAS_SIZES } from '../src/core/schema/civ5data';
import { TWEAK_TARGETS, tweakTargetInfo } from '../src/core/schema/tweaks';
import { areaLayout, allSlots } from '../src/core/schema/editorLayout';
import { allSettings } from '../src/core/settings';
import { componentMethodsUsed } from '../src/core/methodCatalog';
import type { ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { projectDatabaseState } from './support/civ5dbState';
import { toFileFragment } from '../src/core/ids';
import { markedProject } from './support/ownFiles';

const ROOT = join(__dirname, '..');

/** Rows of a table of the all-DLC export, by its header. */
function csv(table: string): Record<string, string>[] {
  const lines = readFileSync(join(ROOT, 'docs/reference/civ5db', `${table}.csv`), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  const split = (l: string) => l.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
  const head = split(lines[0]!);
  return lines.slice(1).map((l) => Object.fromEntries(split(l).map((v, i) => [head[i], v])));
}

const add = (p: ModProject, id: string, w = 256, h = 256) => {
  p.assets.push({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: w, height: h });
  return id;
};

function change(area: TweakTarget, row: string, assets: Record<string, string>, name = `Own ${area}`): TweakComponent {
  const t = newTweak(name);
  t.area = area;
  t.row = { existing: row };
  t.assets = assets;
  return t;
}

/** Every change area with an icon of its own, and the first row it offers. */
const ICON_AREAS = TWEAK_TARGETS.filter((t) => t.target !== 'defines' && areaAssets(t.target, 'existing').some((a) => a.icon));

describe('which change areas take icons of their own', () => {
  it('every area whose table has IconAtlas with an index, and nothing else', () => {
    expect(ICON_AREAS.map((t) => t.target).sort()).toEqual(
      ['unit', 'building', 'technology', 'policy', 'resource', 'improvement', 'terrain', 'feature', 'build', 'specialist', 'promotion', 'leader', 'gameSpeed', 'handicap', 'project', 'command', 'interfaceMode', 'civilization', 'route', 'process', 'automation', 'unitAction', 'lakeRiver', 'worldSize', 'leagueProject'].sort()
    );
    // The rest have no icon atlas in their table (a control's Button is a column nothing draws: its hidden reason).
    for (const t of TWEAK_TARGETS.filter((x) => !ICON_AREAS.includes(x) && x.target !== 'defines')) {
      expect(Object.keys(csv(t.table)[0] ?? {}), t.target).not.toContain('IconAtlas');
    }
  });

  it('a civilization takes its symbol too, a unit its map flag, a policy its adopted icon with the icon', () => {
    expect(areaAssets('civilization', 'existing').filter((a) => a.icon).map((a) => a.place)).toEqual(['icon', 'alphaIcon']);
    expect(areaAssets('unit', 'existing').filter((a) => a.icon).map((a) => a.place)).toEqual(['icon', 'flag']);
    expect(areaAssets('policy', 'existing').filter((a) => a.icon).map((a) => [a.place, a.column])).toEqual([
      ['icon', 'IconAtlas'],
      ['adoptedIcon', 'IconAtlasAchieved'],
    ]);
    expect(areaAssets('build', 'existing').find((a) => a.place === 'icon')!.icon!.index).toBe('IconIndex');
  });

  it('each atlas is made at every size the game’s own atlases of that column carry', () => {
    const sizes = new Map<string, Set<number>>();
    for (const r of csv('IconTextureAtlases')) (sizes.get(r.Atlas!) ?? sizes.set(r.Atlas!, new Set()).get(r.Atlas!)!).add(Number(r.IconSize));
    for (const t of ICON_AREAS) {
      for (const a of areaAssets(t.target, 'existing').filter((x) => x.icon)) {
        const made = new Set<number>(ATLAS_SIZES[a.icon!.sizes]);
        let largest = 0;
        for (const row of csv(t.table)) {
          const atlas = row[a.column];
          if (!atlas) continue;
          const have = [...(sizes.get(atlas) ?? [])];
          largest = Math.max(largest, ...have);
          const missing = have.filter((s) => !made.has(s));
          // Every size of every atlas is made, but the 45 of one symbol atlas (Brave New World's): the base game's
          // symbol atlas has no 45, so no screen asks for it (it would fail for those civilizations).
          if (!(a.place === 'alphaIcon' && missing.every((s) => s === 45))) expect(missing, `${t.target} ${row.Type} ${a.column} ${atlas}`).toEqual([]);
        }
        // The size validation and the hint name: the largest the game's own atlases of the column carry.
        expect(a.icon!.shows, `${t.target} ${a.place}`).toBe(largest);
      }
    }
  });

  it('every row the area offers has its icon place inside the grid of a lone symbol or adopted icon', () => {
    for (const [area, place] of [['civilization', 'alphaIcon'], ['policy', 'adoptedIcon']] as const) {
      const offered = tweakTargetInfo(area).types;
      const fill = areaAssets(area, 'existing').find((a) => a.place === place)!.icon!.fill!;
      const rows = csv(tweakTargetInfo(area).table).filter((x) => offered.has(x.Type!));
      expect(rows.length, area).toBeGreaterThan(10);
      for (const r of rows) expect(Number(r.PortraitIndex), r.Type).toBeLessThan(fill.perRow * fill.perColumn);
    }
  });
});

describe('what a change’s own icon writes', () => {
  it('for every icon area: an atlas row per size, the row pointed at it, on the real database', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    for (const t of ICON_AREAS) p.components.push(change(t.target, [...t.types][0]!, { icon: add(p, `i_${t.target}`) }));
    const state = projectDatabaseState(p);
    expect(state.errors).toEqual([]);
    const tables = state.tables as Record<string, { added?: Record<string, unknown>[]; changed?: { key: Record<string, unknown>; columns: Record<string, unknown[]> }[] }>;
    for (const t of ICON_AREAS) {
      const icon = areaAssets(t.target, 'existing').find((a) => a.place === 'icon')!.icon!;
      const row = tables[t.table]!.changed!.find((c) => Object.values(c.key).includes([...t.types][0]!));
      expect(row, t.target).toBeDefined();
      const atlas = row!.columns.IconAtlas![1] as string;
      expect(atlas, t.target).toMatch(/^ATLAS_TWEAK_AB12CD34_/);
      // The index is 0 now (a row already at 0 shows no change there).
      if (row!.columns[icon.index]) expect(row!.columns[icon.index]![1], t.target).toBe(0);
      const rows = tables.IconTextureAtlases!.added!.filter((r) => r.Atlas === atlas);
      expect(rows.map((r) => r.IconSize).sort((a, b) => Number(b) - Number(a)), t.target).toEqual([...ATLAS_SIZES[icon.sizes]]);
      for (const r of rows) expect([String(r.IconsPerRow), String(r.IconsPerColumn), String(r.Filename)], t.target).toEqual(['1', '1', `FC_AB12CD34_IconTweak_${toFileFragment({ id: 'a', name: `Own ${t.target}` })}_${r.IconSize}.dds`]);
    }
    // A policy's adopted icon is the same atlas, read at the same index.
    const policy = tables.Policies!.changed![0]!;
    expect(policy.columns.IconAtlasAchieved![1]).toBe(policy.columns.IconAtlas![1]);
    // A civilization's symbol, made white from its icon (the game's at index 0 would be another civilization's).
    const civ = tables.Civilizations!.changed![0]!;
    expect(civ.columns.AlphaIconAtlas![1]).toMatch(/__ALPHA$/);
  });

  it('files carry the mod’s mark, and a mod with no prefix uses its id', () => {
    const p = markedProject('Icons', 'A');
    p.components.push(change('unit', 'UNIT_WARRIOR', { icon: add(p, 'i'), flag: add(p, 'f', 64, 64) }, 'Warrior look'));
    const mark = p.properties.guid.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase();
    const mod = generateMod(p);
    expect(mod.iconJobs.map((j) => j.fileBase)).toEqual([`FC_AB12CD34_IconTweak_Warrior_Look`, `FC_AB12CD34_IconTweak_Warrior_Look__Flag`]);
    expect(mod.iconJobs.map((j) => j.source.kind)).toEqual(['asset', 'deriveWhite']);
    const sql = mod.files.find((f) => f.path === 'SQL/Tweak_Warrior_Look.sql')!.content;
    expect(sql).toContain(`IconAtlas = 'ATLAS_TWEAK_${mark}_UNIT_WARRIOR_WARRIOR_LOOK'`);
    expect(sql).toContain(`UnitFlagAtlas = 'ATLAS_TWEAK_${mark}_UNIT_WARRIOR_WARRIOR_LOOK__FLAG'`);
    expect(sql).toMatch(/UnitFlagIconOffset = 0/);
    const atlases = mod.files.find((f) => f.path === 'XML/IconAtlases.xml')!.content;
    expect(atlases).toContain(`FC_AB12CD34_IconTweak_Warrior_Look__Flag_32.dds`);
  });

  it('a flag alone keeps the game’s icon; an icon alone keeps the game’s flag', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    p.components.push(change('unit', 'UNIT_WARRIOR', { flag: add(p, 'f', 64, 64) }, 'Flag only'), change('unit', 'UNIT_ARCHER', { icon: add(p, 'i') }, 'Icon only'));
    const mod = generateMod(p);
    const flagOnly = mod.files.find((f) => f.path === 'SQL/Tweak_Flag_Only.sql')!.content;
    expect(flagOnly).toContain('UnitFlagAtlas');
    expect(flagOnly).not.toMatch(/\bIconAtlas =/);
    const iconOnly = mod.files.find((f) => f.path === 'SQL/Tweak_Icon_Only.sql')!.content;
    expect(iconOnly).toMatch(/\bIconAtlas =/);
    expect(iconOnly).not.toContain('UnitFlagAtlas');
  });

  it('a civilization’s symbol alone keeps the game’s index: a grid with the symbol in every cell', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    p.components.push(change('civilization', 'CIVILIZATION_ROME', { alphaIcon: add(p, 'a') }, 'Rome symbol'));
    const state = projectDatabaseState(p);
    expect(state.errors).toEqual([]);
    const tables = state.tables as Record<string, { added?: Record<string, unknown>[]; changed?: { key: Record<string, unknown>; columns: Record<string, unknown[]> }[] }>;
    const rome = tables.Civilizations!.changed![0]!;
    expect(Object.keys(rome.columns)).toEqual(['AlphaIconAtlas']);
    const rows = tables.IconTextureAtlases!.added!;
    expect(new Set(rows.map((r) => `${String(r.IconsPerRow)}x${String(r.IconsPerColumn)}`))).toEqual(new Set(['5x5']));
    expect(rows.map((r) => r.IconSize).sort((a, b) => Number(b) - Number(a))).toEqual([...ATLAS_SIZES.symbol]);
    // The build fills the grid: Rome's index (17) shows the symbol.
    const png = new PNG({ width: 16, height: 16 });
    for (let i = 0; i < png.data.length; i += 4) png.data.set([255, 255, 255, i % 8 === 0 ? 255 : 0], i);
    const bytes = PNG.sync.write(png);
    const built = buildMod(p, () => bytes);
    const dds = built.files.find((f) => f.path.endsWith('__Alpha_16.dds'))!.content as Uint8Array;
    // An uncompressed DDS: a 128-byte header, then 80x80 pixels, 4 bytes each.
    expect(dds.length).toBe(128 + 80 * 80 * 4);
    const grid = filledGrid({ width: 2, height: 1, data: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) }, 2, 2);
    expect([...grid.data]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(built.warnings.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('an icon and a symbol both set: both at index 0, the symbol the imported one', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    p.components.push(change('civilization', 'CIVILIZATION_ROME', { icon: add(p, 'i'), alphaIcon: add(p, 'a') }, 'Rome look'));
    const mod = generateMod(p);
    expect(mod.iconJobs.map((j) => [j.fileBase, j.source.kind, j.fill ?? null])).toEqual([
      ['FC_AB12CD34_IconTweak_Rome_Look', 'asset', null],
      ['FC_AB12CD34_IconTweak_Rome_Look__Alpha', 'asset', null],
    ]);
    expect(mod.files.find((f) => f.path === 'SQL/Tweak_Rome_Look.sql')!.content).toMatch(/PortraitIndex = 0/);
  });

  it('its own icon wins over a button picture, which is then not used, not written over it and not checked', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    const c = change('command', 'COMMAND_UPGRADE', { icon: add(p, 'i') }, 'Upgrade look');
    // A mix that is none of the choices would be an error on its own.
    c.columns = { IconAtlas: 'UNIT_ACTION_ATLAS', IconIndex: 999 };
    p.components.push(c);
    expect([...ownIconColumns(c)].sort()).toEqual(['IconAtlas', 'IconIndex']);
    const mod = generateMod(p);
    const sql = mod.files.find((f) => f.path === 'SQL/Tweak_Upgrade_Look.sql')!.content;
    expect(sql).toContain("IconAtlas = 'ATLAS_TWEAK_AB12CD34_COMMAND_UPGRADE_UPGRADE_LOOK'");
    expect(sql).toMatch(/IconIndex = 0/);
    expect(sql).not.toContain('999');
    const words = mod.explain.find((e) => e.componentId === c.id)!.details.join(' ');
    expect(words).toContain('Button picture not used: its own icon is shown instead');
    expect(words).toContain('Icon: its own, made at 256, 128, 80, 64, 48, 45, 32 pixels');
    expect(validateProject(p).filter((i) => i.componentId === c.id && i.severity === 'error')).toEqual([]);
  });
});

describe('checks on a change’s own icon', () => {
  it('a missing image is an error, a small one a warning, each at its picker for Go to; the build adds no second warning', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    const c = change('building', 'BUILDING_GRANARY', { icon: 'gone', }, 'Granary look');
    const d = change('unit', 'UNIT_WARRIOR', { icon: add(p, 'small', 100, 100), flag: add(p, 'tiny', 16, 16) }, 'Small');
    p.components.push(c, d);
    const issues = validateProject(p);
    const of = (id: string) => issues.filter((i) => i.componentId === id).map((i) => [i.severity, i.field, i.message]);
    expect(of(c.id)).toContainEqual(['error', 'assets.icon', `“Granary look”: the picture imported for “Icon” is missing from the project folder. Import it again, or remove it.`]);
    expect(of(d.id)).toContainEqual(['warning', 'assets.icon', `“Small”: the picture for “Icon” is 100×100, smaller than the 256×256 the game shows at its largest, so it will be enlarged and look soft. Import one at least 256 pixels across.`]);
    expect(of(d.id)).toContainEqual(['warning', 'assets.flag', `“Small”: the picture for “Map flag symbol” is 16×16, smaller than the 32×32 the game shows at its largest, so it will be enlarged and look soft. Import one at least 32 pixels across.`]);
    p.components = [d];
    const png = (n: number) => {
      const img = new PNG({ width: n, height: n });
      img.data.fill(255);
      return PNG.sync.write(img);
    };
    const built = buildMod(p, (id) => (id === 'small' ? png(100) : png(16)));
    // The build's own art warnings: only the non-square kind would remain; these images are square.
    expect(built.warnings.filter((i) => /enlarged/.test(i.message) && i.componentId === d.id).length).toBe(2);
    expect(built.warnings.filter((i) => /enlarged/.test(i.message) && i.componentId === d.id).every((i) => i.field?.startsWith('assets.'))).toBe(true);
  });

  it('an icon of a downloadable row needs that download, as any change of it does', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    const c = change('unit', 'UNIT_POLYNESIAN_MAORI_WARRIOR', { icon: add(p, 'i') }, 'Maori look');
    p.components.push(c);
    const needs = packageNeeds(p);
    expect(needs.some((n) => n.reasons.some((r) => r.componentId === c.id))).toBe(true);
  });

  it('switching area keeps nothing: an icon is never stray but on an area with none', () => {
    const c = change('era', 'ERA_ANCIENT', { icon: 'x' });
    expect(strayParts(c as never).assets).toEqual(['icon']);
    expect(strayParts(change('unit', 'UNIT_WARRIOR', { icon: 'x', flag: 'y' }) as never).assets).toEqual([]);
  });
});

describe('where a change’s own icons are reached', () => {
  it('each icon area’s editor has a named picker per icon, keyed for Go to, before its pictures', () => {
    for (const t of ICON_AREAS) {
      const layout = areaLayout(t.target, 'change')!;
      const images = allSlots(layout).filter((s) => s.t === 'image');
      const icons = areaAssets(t.target, 'existing').filter((a) => a.icon).map((a) => a.place);
      expect(images.slice(0, icons.length).map((s) => (s.t === 'image' ? [s.place, s.named] : [])), t.target).toEqual(icons.map((p) => [p, true]));
      const labels = images.map((s) => (s.t === 'image' ? s.label : ''));
      expect(new Set(labels).size, t.target).toBe(labels.length);
    }
  });

  it('the settings index has each, and the method catalogue counts them', () => {
    const settings = allSettings().filter((s) => s.kind === 'tweak' && s.record === 'assets');
    for (const t of ICON_AREAS) {
      for (const a of areaAssets(t.target, 'existing').filter((x) => x.icon)) {
        expect(settings.some((s) => s.owner === `tweak:${t.target}` && s.key === a.place && s.fieldKeys[0] === `assets.${a.place}`), `${t.target} ${a.place}`).toBe(true);
      }
    }
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    const c = change('unit', 'UNIT_WARRIOR', { icon: add(p, 'i'), flag: add(p, 'f') });
    p.components.push(c);
    expect(componentMethodsUsed(c).find((m) => m.id === 'tweak.icons')?.rows).toBe(2);
  });
});

describe('where an icon goes, and how large the game shows it', () => {
  type Tables = Record<string, { added?: Record<string, unknown>[]; changed?: { key: Record<string, unknown>; columns: Record<string, unknown[]> }[] }>;

  it('a unit’s icon goes to its art definitions with an icon of their own: the Caravan and its late look, the Worker’s late look', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    p.components.push(change('unit', 'UNIT_CARAVAN', { icon: add(p, 'c') }, 'Caravan look'), change('unit', 'UNIT_WORKER', { icon: add(p, 'w') }, 'Worker look'), change('unit', 'UNIT_WARRIOR', { icon: add(p, 'x') }, 'Warrior look'));
    const state = projectDatabaseState(p);
    expect(state.errors).toEqual([]);
    const art = (state.tables as Tables).ArtDefine_UnitInfos!.changed!;
    const byType = Object.fromEntries(art.map((c) => [String(Object.values(c.key)[0]), c.columns.IconAtlas![1]]));
    expect(byType).toEqual({
      ART_DEF_UNIT_CARAVAN: 'ATLAS_TWEAK_AB12CD34_UNIT_CARAVAN_CARAVAN_LOOK',
      ART_DEF_UNIT_CARAVAN_POSTMODERN: 'ATLAS_TWEAK_AB12CD34_UNIT_CARAVAN_CARAVAN_LOOK',
      ART_DEF_UNIT__WORKER_LATE: 'ATLAS_TWEAK_AB12CD34_UNIT_WORKER_WORKER_LOOK',
    });
  });

  it('a policy’s adopted icon alone keeps the game’s index (an 8x8 grid at 64); with its icon it is the icon’s atlas', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    p.components.push(change('policy', 'POLICY_LIBERTY', { adoptedIcon: add(p, 'a', 64, 64) }, 'Liberty lit'));
    const state = projectDatabaseState(p);
    expect(state.errors).toEqual([]);
    const tables = state.tables as Tables;
    expect(Object.keys(tables.Policies!.changed![0]!.columns)).toEqual(['IconAtlasAchieved']);
    expect(tables.IconTextureAtlases!.added!.map((r) => [String(r.IconSize), String(r.IconsPerRow), String(r.IconsPerColumn)])).toEqual([['64', '8', '8']]);
    expect(validateProject(p).filter((i) => i.componentId === p.components[0]!.id)).toEqual([]);
  });

  it('the small-picture warning names the largest size the game shows: 64 for a button, 128 for a symbol', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    const button = change('command', 'COMMAND_UPGRADE', { icon: add(p, 'b', 64, 64) }, 'Upgrade look');
    const symbol = change('civilization', 'CIVILIZATION_ROME', { alphaIcon: add(p, 's', 128, 128) }, 'Rome symbol');
    const small = change('command', 'COMMAND_DELETE', { icon: add(p, 'd', 32, 32) }, 'Delete look');
    p.components.push(button, symbol, small);
    const issues = validateProject(p);
    expect(issues.filter((i) => i.componentId === button.id || i.componentId === symbol.id)).toEqual([]);
    expect(issues.find((i) => i.componentId === small.id)?.message).toContain('smaller than the 64×64 the game shows at its largest');
  });

  it('a small icon on a civilization warns once, at its picker, though its symbol is made from it', () => {
    const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
    const rome = change('civilization', 'CIVILIZATION_ROME', { icon: add(p, 'i', 100, 100) }, 'Rome look');
    p.components.push(rome);
    const png = new PNG({ width: 100, height: 100 });
    png.data.fill(200);
    const built = buildMod(p, () => PNG.sync.write(png));
    const small = built.warnings.filter((i) => i.componentId === rome.id && /enlarged/.test(i.message));
    expect(small.map((i) => i.field)).toEqual(['assets.icon']);
  });
});
