import { describe, expect, it } from 'vitest';
import { renderGameDataXml, stripInvalidXmlChars } from '../src/core/emit/xml';
import { xmlInvalidChar } from '../src/core/vendor/modules/ts-utils';
import { cloneRowStatements, cloneChildRowsStatements, sqlQuote, updateStatement, borrow } from '../src/core/emit/sql';

describe('xml emitter', () => {
  it('renders GameData with escaped values, omitting nulls', () => {
    const xml = renderGameDataXml([
      { name: 'Civilizations', rows: [{ Type: 'CIVILIZATION_X', Description: 'a < b & "c"', MapImage: null }] },
    ]);
    expect(xml).toContain('<GameData>');
    expect(xml).toContain('<Type>CIVILIZATION_X</Type>');
    expect(xml).toContain('<Description>a &lt; b &amp; &quot;c&quot;</Description>');
    expect(xml).not.toContain('MapImage');
  });

  it('merges duplicate tables and skips empty ones', () => {
    const xml = renderGameDataXml([
      { name: 'T', rows: [{ A: 1 }] },
      { name: 'Empty', rows: [] },
      { name: 'T', rows: [{ A: 2 }] },
    ]);
    expect(xml.match(/<T>/g)).toHaveLength(1);
    expect(xml).not.toContain('<Empty>');
    expect(xml).toContain('<A>1</A>');
    expect(xml).toContain('<A>2</A>');
  });
});

describe('the characters XML cannot hold', () => {
  it('are the same ones the check of a text warns of, for every code unit, alone and in a pair', () => {
    const differ: string[] = [];
    for (let c = 0; c < 0x10000; c++) {
      const text = `a${String.fromCharCode(c)}b`;
      if ((stripInvalidXmlChars(text) !== text) !== (xmlInvalidChar(text) !== null)) differ.push(c.toString(16));
    }
    expect(differ).toEqual([]);
    expect(stripInvalidXmlChars('a\uFFFE\uFFFF\u{1F600}b')).toBe('a\u{1F600}b');
  });
});

describe('sql emitter', () => {
  it('escapes single quotes', () => {
    expect(sqlQuote("D'Artagnan")).toBe("'D''Artagnan'");
  });

  it('clones a row through a temp table with a fresh ID', () => {
    const stmts = cloneRowStatements({
      table: 'Units',
      keyColumn: 'Type',
      sourceType: 'UNIT_SWORDSMAN',
      overrides: { Type: 'UNIT_NEW', Combat: 20 },
      bumpIdColumn: 'ID',
    });
    expect(stmts[0]).toBe('DROP TABLE IF EXISTS Units_5CAM_Clone;');
    expect(stmts[1]).toBe("CREATE TABLE Units_5CAM_Clone AS SELECT * FROM Units WHERE Type = 'UNIT_SWORDSMAN';");
    expect(stmts[2]).toContain('ID = (SELECT MAX(ID) + 1 FROM Units)');
    expect(stmts[2]).toContain("Type = 'UNIT_NEW'");
    expect(stmts[2]).toContain('Combat = 20');
    expect(stmts[3]).toBe('INSERT INTO Units SELECT * FROM Units_5CAM_Clone;');
    expect(stmts[4]).toBe('DROP TABLE Units_5CAM_Clone;');
  });

  it('clones child tables without naming their columns', () => {
    const stmts = cloneChildRowsStatements({
      table: 'Unit_AITypes',
      parentColumn: 'UnitType',
      sourceType: 'UNIT_SWORDSMAN',
      newType: 'UNIT_NEW',
    });
    expect(stmts).toHaveLength(5);
    expect(stmts[0]).toBe('DROP TABLE IF EXISTS Unit_AITypes_5CAM_Clone;');
    expect(stmts[2]).toBe("UPDATE Unit_AITypes_5CAM_Clone SET UnitType = 'UNIT_NEW';");
  });

  it('renders borrow subselects in updates', () => {
    const stmt = updateStatement('Leaders', 'Type', 'LEADER_NEW', {
      ArtDefineTag: borrow('Leaders', 'ArtDefineTag', 'Type', 'LEADER_ALEXANDER'),
    });
    expect(stmt).toBe(
      "UPDATE Leaders SET ArtDefineTag = (SELECT ArtDefineTag FROM Leaders WHERE Type = 'LEADER_ALEXANDER') WHERE Type = 'LEADER_NEW';"
    );
  });
});
