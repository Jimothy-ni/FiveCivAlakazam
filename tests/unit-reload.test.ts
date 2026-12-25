/**
 * A unit whose art definitions the game has not read stops the game when it is placed (seen in the game: a new unit with
 * its own icon). So a new unit keeps its base's look by name, and a mod that does write a unit's art definitions has the
 * game read its units again (the .modinfo's ReloadUnitSystem).
 */
import { expect, it } from 'vitest';
import { buildMod } from '../src/core/build';
import { newUnit } from '../src/core/factory';
import { EXAMPLE_PROJECTS } from '../src/core/examples';
import { markedProject } from './support/ownFiles';
import { stubAsset } from './support/civ5dbState';
import type { ModProject } from '../src/core/types';

const textOf = (p: ModProject) => {
  const files = buildMod(p, (id) => Buffer.from(stubAsset(p, id)), { includeArt: false, readExistingArt: () => null }).files;
  return { sql: files.filter((f) => f.updateDatabase).map((f) => String(f.content)).join('\n'), info: String(files.find((f) => f.path.endsWith('.modinfo'))!.content) };
};
const withIcon = (base: string) => {
  const p = markedProject('Icons', 'A', { typePrefix: 'IC' });
  const unit = newUnit('Sleigh');
  unit.row = { ...unit.row, new: base };
  p.assets.push({ id: 'i', fileName: 'i.png', originalName: 'i.png', width: 256, height: 256 });
  unit.assets = { icon: 'i' };
  p.components.push(unit);
  return textOf(p);
};
const reloads = (info: string) => /<ReloadUnitSystem>(\d)</.exec(info)![1];

it('a new unit with an icon keeps the Knight’s look, with nothing for the game to read again', () => {
  const { sql, info } = withIcon('UNIT_KNIGHT');
  expect(sql).toContain('ATLAS_UNIT_IC_SLEIGH');
  expect(sql).not.toContain('ArtDefine_');
  expect(reloads(info)).toBe('0');
});

it('one based on the Caravan, whose look has an icon, gets its own and has the units read again', () => {
  const { sql, info } = withIcon('UNIT_CARAVAN');
  expect(sql).toContain('INSERT INTO ArtDefine_UnitInfos');
  expect(reloads(info)).toBe('1');
  expect(info).toContain('<ReloadStrategicViewSystem>1<');
});

it.each(EXAMPLE_PROJECTS.map((e) => [e.slug, e] as const))('%s writes no unit art definitions unless it has them read', (_slug, example) => {
  const { sql, info } = textOf(example.build());
  expect(reloads(info)).toBe(/(?:INTO|UPDATE) ArtDefine_Unit/.test(sql) ? '1' : '0');
});
