import { describe, expect, it } from 'vitest';
import { renderOp, renderOps, upsertRow, type SqlOp } from '../src/core/emit/ops';
import { cloneRowStatements, cloneChildRowsStatements, updateStatement, borrow } from '../src/core/emit/sql';

describe('structured SQL operation model', () => {
  it('renders a cloneRow op identically to the legacy helper', () => {
    const op: SqlOp = { kind: 'cloneRow', table: 'Units', keyColumn: 'Type', sourceType: 'UNIT_SWORDSMAN', overrides: { Type: 'UNIT_NEW', Combat: 20 }, bumpIdColumn: 'ID' };
    const rendered = renderOp(op);
    expect(rendered[0]).toBe('DROP TABLE IF EXISTS Units_5CAM_Clone;');
    expect(rendered[1]).toBe("CREATE TABLE Units_5CAM_Clone AS SELECT * FROM Units WHERE Type = 'UNIT_SWORDSMAN';");
    expect(rendered[2]).toBe("UPDATE Units_5CAM_Clone SET ID = (SELECT MAX(ID) + 1 FROM Units), Type = 'UNIT_NEW', Combat = 20;");
    expect(rendered[3]).toBe('INSERT INTO Units SELECT * FROM Units_5CAM_Clone;');
    expect(rendered[4]).toBe('DROP TABLE Units_5CAM_Clone;');
    expect(rendered).toEqual(
      cloneRowStatements({ table: 'Units', keyColumn: 'Type', sourceType: 'UNIT_SWORDSMAN', overrides: { Type: 'UNIT_NEW', Combat: 20 }, bumpIdColumn: 'ID' })
    );
  });

  it('renders cloneChildRows, updateRow (incl. borrow), insertRow and deleteWhere', () => {
    expect(renderOp({ kind: 'cloneChildRows', table: 'Unit_AITypes', parentColumn: 'UnitType', sourceType: 'UNIT_SWORDSMAN', newType: 'UNIT_NEW' })).toEqual(
      cloneChildRowsStatements({ table: 'Unit_AITypes', parentColumn: 'UnitType', sourceType: 'UNIT_SWORDSMAN', newType: 'UNIT_NEW' })
    );

    expect(renderOp({ kind: 'updateRow', table: 'Leaders', keyColumn: 'Type', keyValue: 'LEADER_NEW', set: { ArtDefineTag: borrow('Leaders', 'ArtDefineTag', 'Type', 'LEADER_ALEXANDER') } })[0]).toBe(
      updateStatement('Leaders', 'Type', 'LEADER_NEW', { ArtDefineTag: borrow('Leaders', 'ArtDefineTag', 'Type', 'LEADER_ALEXANDER') })
    );

    expect(renderOp({ kind: 'insertRow', table: 'T', values: { A: 'x', B: 3, C: true } })[0]).toBe("INSERT INTO T (A, B, C) VALUES ('x', 3, 1);");
    expect(renderOp({ kind: 'deleteWhere', table: 'T', where: { A: 'x', B: 3 } })[0]).toBe("DELETE FROM T WHERE A = 'x' AND B = 3;");
  });

  it('upsertRow is a delete-then-insert pair (idempotent re-run replaces, not duplicates)', () => {
    const ops = upsertRow('Building_YieldChanges', { BuildingType: 'B', YieldType: 'YIELD_GOLD' }, { BuildingType: 'B', YieldType: 'YIELD_GOLD', Yield: 2 });
    expect(ops.map((o) => o.kind)).toEqual(['deleteWhere', 'insertRow']);
    expect(renderOps(ops)).toEqual([
      "DELETE FROM Building_YieldChanges WHERE BuildingType = 'B' AND YieldType = 'YIELD_GOLD';",
      "INSERT INTO Building_YieldChanges (BuildingType, YieldType, Yield) VALUES ('B', 'YIELD_GOLD', 2);",
    ]);
  });
});
