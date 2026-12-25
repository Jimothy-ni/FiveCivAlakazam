/** The words an exported file says to whoever reads it to learn: what is a placeholder, and why a copy may copy nothing. */

import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newProject, newPromotion, newResource, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { planPack } from '../src/core/packPlan';
import type { ModComponent } from '../src/core/types';

const files = (...components: ModComponent[]) => {
  const p = newProject('Notes', 'Test');
  p.assets.push({ id: 'pic', fileName: 'pic.png', originalName: 'pic.png', width: 1024, height: 768 });
  p.components.push(...components);
  return generateMod(p).files;
};
const content = (path: string, ...components: ModComponent[]) => files(...components).find((f) => f.path === path)!.content;
/** The comment lines right above a table in the XML. */
const above = (xml: string, table: string) => new RegExp(`((?:\\t<!-- [^\\n]* -->\\n)*)\\t<${table}>`).exec(xml)![1]!;

describe('a new civilization’s XML', () => {
  it('says which look rows are placeholders, and which file replaces them', () => {
    const civ = newCivilization('Atlantis');
    const all = files(civ);
    const xml = all.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(above(xml, 'Civilizations')).toBe('\t<!-- ArtDefineTag and MapImage are placeholders. SQL/Civ_Atlantis_Art.sql replaces them with this mod\'s own choice of look. -->\n');
    expect(above(xml, 'Leaders')).toContain('SQL/Civ_Atlantis_Art.sql replaces it');
    // The file it names is there and does replace each.
    const sql = all.find((f) => f.path === 'SQL/Civ_Atlantis_Art.sql')!.content;
    const update = sql.split('\n').find((l) => l.startsWith('UPDATE Civilizations'))!;
    for (const column of ['ArtDefineTag', 'ArtStyleType', 'ArtStyleSuffix', 'ArtStylePrefix', 'MapImage']) expect(update).toContain(`${column} = `);
    // Its city look follows that civilization: written there, and not here too.
    expect(xml).not.toContain('ArtStyle');
    expect(sql).toMatch(/UPDATE Leaders SET ArtDefineTag = /);
  });

  it('does not call its own map picture or leader picture a placeholder', () => {
    const civ = newCivilization('Atlantis');
    civ.assets = { ...civ.assets, map: 'pic' };
    civ.ext.leader.assets = { ...civ.ext.leader.assets, scene: 'pic' };
    const xml = content('XML/Civ_Atlantis.xml', civ);
    expect(above(xml, 'Civilizations')).toContain('ArtDefineTag is a placeholder');
    expect(above(xml, 'Civilizations')).not.toContain('MapImage');
    expect(above(xml, 'Leaders')).toBe('');
  });
});

describe('SQL that copies a game row', () => {
  it.each([
    ['SQL/Unit_Ranger.sql', newUnit('Ranger')],
    ['SQL/Building_Mill.sql', newBuilding('Mill')],
    ['SQL/Resource_Amber.sql', newResource('Amber')],
    ['SQL/Promotion_Drill.sql', newPromotion('Drill')],
  ])('%s says once, before the copies, why some copy nothing', (path, item) => {
    const sql = content(path, item);
    const note = `-- Each group of lines below copies one list. Where ${(item.row as { new: string }).new} has no rows in a list, nothing is copied.`;
    expect(sql.split(note)).toHaveLength(2);
    expect(sql.slice(sql.indexOf(note)).split('\n')[2]).toMatch(/^DROP TABLE IF EXISTS /);
    expect(sql).not.toContain('—');
  });

  it('a promotion from the neutral start says that start gives no bonus; one based on another does not', () => {
    const drill = newPromotion('Drill');
    expect(content('SQL/Promotion_Drill.sql', drill)).toContain('-- PROMOTION_ANTI_HELICOPTER is only an empty starting row: it gives this promotion no bonus of its own.');
    expect(content('SQL/Promotion_Drill.sql', { ...drill, row: { new: 'PROMOTION_SHOCK_1' } })).not.toContain('empty starting row');
  });

  it('a promotion from the neutral start copies lists that are empty, not “its full effect”', () => {
    const drill = newPromotion('Drill');
    expect(content('SQL/Promotion_Drill.sql', drill)).toContain("-- 2) Copy PROMOTION_ANTI_HELICOPTER's lists. The game has no rows in them.");
    expect(content('SQL/Promotion_Drill.sql', drill)).not.toContain('full effect');
    expect(content('SQL/Promotion_Drill.sql', { ...drill, row: { new: 'PROMOTION_SHOCK_1' } })).toContain('carries its full effect');
  });

  it('one list copied has no words on groups of lists', () => {
    const amber = newResource('Amber');
    amber.row = { ...amber.row, noCopiedEffects: true };
    const sql = content('SQL/Resource_Amber.sql', amber);
    expect(sql).toContain('INSERT INTO Resource_Flavors');
    expect(sql).not.toContain('Each group of lines');
  });

  it('a unit whose look has no icon in the game is told its art lines add nothing; the Caravan’s do', () => {
    const own = (base: string) => {
      const unit = newUnit('Sleigh');
      unit.row = { ...unit.row, new: base };
      unit.assets = { ...unit.assets, icon: 'pic' };
      return content('SQL/Unit_Sleigh.sql', unit);
    };
    expect(own('UNIT_KNIGHT')).toContain('-- In the game, ART_DEF_UNIT_KNIGHT carries none, so these lines add nothing unless another mod gives it one.');
    expect(own('UNIT_CARAVAN')).not.toContain('add nothing');
  });

  it('a leader’s theme from a pack says when its stand-in is heard', () => {
    const civ = newCivilization('Atlantis');
    const line = /-- The lines with WHERE NOT EXISTS are for a game without (\w+): there it is (\w+)'s theme\.\n/;
    civ.ext.leaderMusic = 'LEADER_CASIMIR';
    expect(line.exec(content('SQL/Civ_Atlantis_Art.sql', civ))!.slice(1)).toEqual(['LEADER_CASIMIR', 'LEADER_ELIZABETH']);
    civ.ext.leaderMusic = 'LEADER_ELIZABETH';
    expect(content('SQL/Civ_Atlantis_Art.sql', civ)).not.toMatch(line);
  });

  it('the file for Maps and media starts as the others do, and says what each file’s lines are for', () => {
    const p = newProject('Notes', 'Test');
    const amber = newResource('Amber');
    p.components.push(amber);
    p.assets.push({ id: 'g', fileName: 'g.pack', originalName: 'amber.png', width: 0, height: 0 });
    p.pack = { files: [{ purpose: 'glyph', name: 'amber.png', target: amber.id, sourceAssetId: 'g' }] };
    const sql = planPack(p).text.find((f) => f.path === 'SQL/MediaAndMaps.sql')!.content;
    expect(sql).toMatch(/^-- Generated by FiveCivAlakazam\..*\n-- What the files under Maps and media need/);
    expect(sql).toMatch(/-- amber\.png: the small picture of .*Amber.* in lines of text\.[^\n]*\nINSERT INTO IconFontTextures/);
  });

  it('a unit’s own art definitions are written one clause a line', () => {
    const unit = newUnit('Sleigh');
    unit.row = { ...unit.row, new: 'UNIT_CARAVAN' };
    unit.assets = { ...unit.assets, icon: 'pic' };
    const sql = content('SQL/Unit_Sleigh.sql', unit);
    for (const table of ['ArtDefine_UnitInfos', 'ArtDefine_UnitInfoMemberInfos', 'ArtDefine_StrategicView']) {
      expect(sql).toMatch(new RegExp(`INSERT INTO ${table} \\([^\\n]*\\)\\nSELECT [\\s\\S]*?\\nFROM ${table} \\w\\nWHERE [^\\n]*\\n  AND EXISTS [^\\n]*;`));
    }
  });
});
