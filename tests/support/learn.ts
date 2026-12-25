import { learnOtherMod, type OtherModAddedColumn, type OtherModTable } from '../../src/core/otherMods';

/** What one SQL file of another mod adds, on an empty start. */
export function learnFromSql(sql: string): { columns: OtherModAddedColumn[]; tables: OtherModTable[] } {
  const { columns, tables } = learnOtherMod(null, [{ path: 'file.sql', text: sql }]);
  return { columns, tables };
}

/** What one XML file of another mod adds. */
export function learnFromXml(xml: string): { tables: OtherModTable[] } {
  return { tables: learnOtherMod(null, [{ path: 'file.xml', text: xml }]).tables };
}
