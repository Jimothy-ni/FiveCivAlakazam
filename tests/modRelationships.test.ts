/**
 * Mod compatibility relationships: the project can declare other
 * mods/DLC it requires, loads after, or conflicts with; these are emitted into
 * the .modinfo Dependencies / References / Blocks sections and validated so a
 * bad or self-contradictory manifest is caught before export.
 */

import { describe, expect, it } from 'vitest';
import { renderModinfo } from '../src/core/modinfo';
import { validateProject } from '../src/core/validate';
import { newProject } from '../src/core/factory';
import type { ModProperties, ModRelationship } from '../src/core/types';

const GUID_A = 'A1B2C3D4-1234-4567-89AB-1234567890AB';
const GUID_B = 'B2C3D4E5-2345-4678-9ABC-234567890ABC';

function modinfoFor(rels: ModRelationship[], over: Partial<ModProperties> = {}): string {
  const properties = { ...newProject('Compat', 'T').properties, packages: {}, modRelationships: rels, ...over };
  return renderModinfo({ properties, files: [], updateDatabase: [] });
}

const errorsFor = (rels: ModRelationship[], over: Partial<ModProperties> = {}) => {
  const p = newProject('Compat', 'T');
  p.properties.modRelationships = rels;
  Object.assign(p.properties, over);
  return validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message);
};
const warningsFor = (rels: ModRelationship[]) => {
  const p = newProject('Compat', 'T');
  p.properties.modRelationships = rels;
  return validateProject(p).filter((i) => i.severity === 'warning').map((i) => i.message);
};

describe('.modinfo relationship emission', () => {
  it('places mod/DLC relationships in their matching sections, with versions and titles', () => {
    const modinfo = modinfoFor([
      { relation: 'dependency', target: 'mod', id: GUID_A, title: 'Cool Framework', minVersion: 2 },
      { relation: 'reference', target: 'dlc', id: GUID_B },
      { relation: 'block', target: 'mod', id: 'C3D4E5F6-3456-4789-ABCD-34567890ABCD', title: 'Rival Mod' },
    ]);
    expect(modinfo).toContain(`<Dependencies>`);
    expect(modinfo).toContain(`<Mod id="${GUID_A}" minversion="2" maxversion="999" title="Cool Framework" />`);
    expect(modinfo).toContain(`<References>`);
    expect(modinfo).toContain(`<Dlc id="${GUID_B}" minversion="0" maxversion="999" />`);
    expect(modinfo).toContain(`<Blocks>`);
    expect(modinfo).toContain(`title="Rival Mod"`);
  });

  it('keeps the expansion requirement leading the Dependencies section', () => {
    const modinfo = modinfoFor(
      [{ relation: 'dependency', target: 'mod', id: GUID_A, title: 'X' }],
      { packages: { braveNewWorld: 'require' } }
    );
    const bnwAt = modinfo.indexOf('6DA07636-4123-4018-B643-6575B4EC336B');
    const modAt = modinfo.indexOf(GUID_A);
    expect(bnwAt).toBeGreaterThan(-1);
    expect(bnwAt).toBeLessThan(modAt);
  });

  it('renders empty sections self-closing when there are no relationships', () => {
    const modinfo = modinfoFor([]);
    expect(modinfo).toContain('<References />');
    expect(modinfo).toContain('<Blocks />');
  });

  it('trims surrounding whitespace from a pasted GUID/title so the entry still matches', () => {
    const modinfo = modinfoFor([
      { relation: 'dependency', target: 'dlc', id: `  ${GUID_A}\t` },
      { relation: 'reference', target: 'mod', id: ` ${GUID_B} `, title: '  Spaced Mod  ' },
    ]);
    expect(modinfo).toContain(`<Dlc id="${GUID_A}" minversion="0" maxversion="999" />`);
    expect(modinfo).toContain(`<Mod id="${GUID_B}" minversion="0" maxversion="999" title="Spaced Mod" />`);
    expect(modinfo).not.toMatch(/id="\s/);
  });
});

describe('relationship validation', () => {
  it('accepts a well-formed dependency', () => {
    expect(errorsFor([{ relation: 'dependency', target: 'mod', id: GUID_A, title: 'X' }])).toEqual([]);
  });

  it('rejects a malformed GUID', () => {
    expect(errorsFor([{ relation: 'dependency', target: 'dlc', id: 'not-a-guid' }]).some((m) => /is not a download id/.test(m))).toBe(true);
  });

  it('rejects a mod listed as its own relationship', () => {
    const p = newProject('Compat', 'T');
    const self = p.properties.guid;
    expect(errorsFor([{ relation: 'reference', target: 'mod', id: self, title: 'Me' }], { guid: self }).some((m) => /cannot load after itself/.test(m))).toBe(true);
  });

  it('rejects an impossible version range', () => {
    expect(errorsFor([{ relation: 'dependency', target: 'mod', id: GUID_A, title: 'X', minVersion: 5, maxVersion: 2 }]).some((m) => /above its highest/.test(m))).toBe(true);
  });

  it('rejects the same mod being both a dependency and a block', () => {
    expect(errorsFor([
      { relation: 'dependency', target: 'mod', id: GUID_A, title: 'X' },
      { relation: 'block', target: 'mod', id: GUID_A, title: 'X' },
    ]).some((m) => /both needed .* and refused/.test(m))).toBe(true);
  });

  it('warns when a mod relationship has no title, and on duplicates', () => {
    expect(warningsFor([{ relation: 'dependency', target: 'mod', id: GUID_A }]).some((m) => /has no mod name/.test(m))).toBe(true);
    expect(warningsFor([
      { relation: 'dependency', target: 'dlc', id: GUID_A },
      { relation: 'dependency', target: 'dlc', id: GUID_A },
    ]).some((m) => /listed more than once/.test(m))).toBe(true);
  });
});
