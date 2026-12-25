/** A new unit's map flag: its own symbol when it has one, else one made from its icon. */
import { expect, it } from 'vitest';
import { newProject, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { pictureWords } from '../src/renderer/src/PreviewPane';

const flagOf = (assets: Record<string, string>) => {
  const p = newProject('Flags', 'T');
  p.assets = ['pic', 'sym'].map((id) => ({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: 256, height: 256 }));
  p.components = [{ ...newUnit('Sleigh'), assets }];
  const g = generateMod(p);
  return {
    job: g.iconJobs.find((j) => j.atlas.endsWith('FLAG')),
    icon: g.iconJobs.some((j) => !j.atlas.endsWith('FLAG')),
    sql: g.files.find((f) => f.path.startsWith('SQL/Unit_'))!.content as string,
    words: g.explain.find((e) => e.title === 'Unit: Sleigh')!.details.join(' '),
    issues: validateProject(p).filter((i) => i.field?.startsWith('assets')),
  };
};

it('is made from the icon when it has no symbol of its own', () => {
  const r = flagOf({ icon: 'pic' });
  expect(r.job).toMatchObject({ source: { kind: 'deriveWhite', assetId: 'pic' }, field: 'assets.icon' });
  expect(r.words).toContain('made white, its flag on the map');
  expect(pictureWords(r.job!, () => 'Sleigh')).toContain('its map flag, made white from your icon,');
});

it('is its own symbol when it has one', () => {
  const r = flagOf({ icon: 'pic', flag: 'sym' });
  expect(r.job).toMatchObject({ source: { kind: 'deriveWhite', assetId: 'sym' }, field: 'assets.flag' });
  expect(r.words).toContain('its flag on the map has the symbol you gave it');
  expect(pictureWords(r.job!, () => 'Sleigh')).toContain('its map flag, made white from the symbol you gave it,');
  expect(r.issues).toEqual([]);
});

it('may be set alone: the unit keeps the icon of the one it is based on', () => {
  const r = flagOf({ flag: 'sym' });
  expect(r.icon).toBe(false);
  expect(r.sql).toMatch(/UnitFlagAtlas/);
  expect(r.sql).not.toMatch(/\bIconAtlas\s*=/);
});

it('says so when its picture is missing', () => {
  expect(flagOf({ flag: 'gone' }).issues.map((i) => i.field)).toEqual(['assets.flag']);
});
