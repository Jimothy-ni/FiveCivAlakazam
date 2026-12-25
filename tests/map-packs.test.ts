import { describe, expect, it } from 'vitest';
import { checkMapBytes, isMapPack, mapEntryPoint, mapIntoVfs, mapProblems, mapSql, newMapPack, type MapFile } from '../src/core/mapPacks';
import { countRows, runSqlDryRun } from './support/sqlFixture';

const script = 'Maps/Big_Rivers.lua';
const world = 'Maps/Vale.Civ5Map';
const first = { ...newMapPack(world), name: "Mara's Vale", folder: "Valleys", size: 'WORLDSIZE_DUEL' };

describe('maps and their setup options', () => {
  it('leaves script-driven tables to the game and registers standalone files once', () => {
    for (const path of [script, world]) {
      const pack = newMapPack(path);
      expect(isMapPack(pack)).toBe(true);
      expect(mapProblems(pack, path)).toEqual([]);
      expect(mapIntoVfs(pack, path)).toBe(false);
      expect(mapSql(pack, path)).toBe('');
      expect(mapEntryPoint(pack, path)).toMatchObject({ type: path === world ? 'Map' : 'MapScript', file: path, name: path === world ? 'Vale' : 'Big Rivers' });
    }
    expect(mapProblems(first, script).join()).toContain('own sizes');
  });

  it('uses the real map tables for shared sizes and a shared folder, escaping names and paths', () => {
    const all: MapFile[] = [
      { pack: first, fileName: world },
      { pack: { ...first, size: 'WORLDSIZE_LARGE' }, fileName: "Maps/Mara'sVale.Civ5Map" },
      { pack: { ...first, name: "Rose", description: "Red & blue", picture: 2 }, fileName: 'Maps/Rose.Civ5Map' },
      { pack: { ...first, name: 'No folder', folder: '' }, fileName: 'Maps/Alone.Civ5Map' },
    ];
    const sql = all.map(({ pack, fileName }) => {
      expect(mapProblems(pack, fileName, 'XYZ', all)).toEqual([]);
      expect(mapIntoVfs(pack, fileName)).toBe(true);
      expect(mapEntryPoint(pack, fileName)).toBeUndefined();
      return { content: mapSql(pack, fileName, 'XYZ', all) };
    });
    const db = runSqlDryRun(sql);
    try {
      expect(countRows(db, 'Map_Folders')).toBe(1);
      expect(countRows(db, 'Maps')).toBe(3);
      expect(countRows(db, 'Maps', { Name: "Mara's Vale" })).toBe(1);
      expect(countRows(db, 'Maps', { IconIndex: 2, Description: 'Red & blue' })).toBe(1);
      expect(countRows(db, 'Map_Sizes')).toBe(4);
      expect(db.prepare('SELECT FileName FROM Map_Sizes JOIN Maps ON Maps.Type = Map_Sizes.MapType WHERE Name = ? AND WorldSizeType = ?')
        .get(first.name, 'WORLDSIZE_LARGE')).toEqual({ FileName: "Maps\\Mara'sVale.Civ5Map" });
    } finally {
      db.close();
    }
  });

  it('rejects broken settings, conflicting sizes and names that become the same game identifier', () => {
    for (const value of [null, {}, { ...first, name: 4 }, { ...first, size: 'WORLDSIZE_MISSING' }, { ...first, picture: 99 }]) {
      expect(isMapPack(value)).toBe(false);
    }
    const other = [{ pack: first, fileName: 'Maps/Other.Civ5Map' }];
    expect(mapProblems(first, world, '', other).join()).toContain('already');
    expect(mapProblems({ ...first, name: 'Maras Vale' }, world, '', other).join()).toContain('look alike');
    expect(mapProblems({ ...first, size: 'WORLDSIZE_HUGE', picture: 1 }, world, '', other).join()).toContain('same description');
    expect(mapProblems({ ...first, name: '\0' }, world).join()).toContain('hidden characters');
  });

  it('detects truncated WorldBuilder files', () => {
    for (const version of [7, 10, 11, 12]) {
      const data = new Uint8Array(42 + 2 * 4 * 8 + (version >= 11 ? 4 : 0));
      data[0] = version | 16;
      data[1] = 2;
      data[5] = 4;
      expect(checkMapBytes(data)).toBeUndefined();
      expect(checkMapBytes(data.subarray(0, -1))).toBeTruthy();
      data[14] = 255;
      expect(checkMapBytes(data)).toBeTruthy();
    }
  });
});
