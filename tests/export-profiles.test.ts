import { describe, expect, it } from 'vitest';
import { EXPORT_PROFILES, DEFAULT_EXPORT_PROFILE, exportFolderNote, getExportProfile, resolveExportProfileId } from '../src/core/exportProfiles';
import { buildMod } from '../src/core/build';
import { GOAL_ANSWERS } from '../src/core/goalAnswers';
import { newProject, newCivilization } from '../src/core/factory';
import { namesEdit } from './support/lists';
import { newTweak } from '../src/core/factory';
import { png } from './support/media';

const throwingReader = () => {
  throw new Error('no asset reads expected');
};

function civProject() {
  const project = newProject('Aqua', 'Tester');
  const civ = newCivilization('Atlantis');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
  project.components.push(civ);
  return project;
}

describe('export profiles', () => {
  it('are well-formed and resolvable, defaulting on an unknown id', () => {
    for (const p of EXPORT_PROFILES) {
      expect(p.id.length).toBeGreaterThan(0);
      expect(p.label.length).toBeGreaterThan(0);
      expect(['modsFolder', 'buildFolder']).toContain(p.target);
    }
    expect(getExportProfile('zip-release').zip).toBe(true);
    expect(getExportProfile('no-art-test').includeArt).toBe(false);
    expect(getExportProfile('does-not-exist')).toBe(DEFAULT_EXPORT_PROFILE);
  });

  it('offers no Steam Workshop profile; an older saved choice of it falls back to Zip to share', () => {
    expect(EXPORT_PROFILES.some((p) => p.id === 'workshop-prep')).toBe(false);
    for (const p of EXPORT_PROFILES) expect(`${p.label} ${p.description}`).not.toMatch(/workshop|steam/i);
    expect(resolveExportProfileId('workshop-prep')).toBe('zip-release');
    expect(getExportProfile('workshop-prep').id).toBe('zip-release');
    expect(resolveExportProfileId('no-art-test')).toBe('no-art-test');
    expect(resolveExportProfileId(null)).toBe(DEFAULT_EXPORT_PROFILE.id);
    expect(resolveExportProfileId('does-not-exist')).toBe(DEFAULT_EXPORT_PROFILE.id);
  });
});

describe('the zip to share', () => {
  it('says where whoever gets it unpacks it, before the export and after', () => {
    const zip = getExportProfile('zip-release');
    for (const words of [zip.description, exportFolderNote(zip.label)]) expect(words).toMatch(/unpacks? .*Civilization V MODS folder/);
    expect(GOAL_ANSWERS.find((a) => a.id === 'share')!.says).toMatch(/unpack it .*Civilization V MODS folder/);
    expect(exportFolderNote(getExportProfile('build').label)).not.toMatch(/zip/);
  });
});

describe('buildMod options', () => {
  it('skips art when includeArt is false (no DDS reads or files)', () => {
    const project = civProject();
    // A civ generates placeholder icon jobs; with art on they become DDS files.
    const withArt = buildMod(project, throwingReader, { includeArt: true });
    expect(withArt.files.some((f) => f.path.startsWith('Art/'))).toBe(true);

    const noArt = buildMod(project, throwingReader, { includeArt: false });
    expect(noArt.files.some((f) => f.path.startsWith('Art/'))).toBe(false);
  });
});

describe('a quick export and pictures', () => {
  const words = getExportProfile('no-art-test').description;
  /** A civilization with an icon and a resource with a small icon in text, exported over what `before` left. */
  function quick(before: ReturnType<typeof buildMod> | null, size = 64) {
    const project = civProject();
    project.components[0]!.id = 'civ';
    const iron = newTweak('Iron');
    iron.area = 'resource';
    iron.row = { existing: 'RESOURCE_IRON' };
    project.components.push(iron);
    project.components[0]!.assets.icon = 'icon';
    project.assets.push({ id: 'icon', fileName: 'icon.png', originalName: 'Icon.png', width: size, height: size }, { id: 'glyph', fileName: 'glyph.pack', originalName: 'Iron.png', width: 0, height: 0 });
    project.pack = { files: [{ purpose: 'glyph', name: 'Iron.png', target: iron.id, sourceAssetId: 'glyph' }] };
    project.properties.guid = '11111111-2222-4333-8444-555555555555';
    const read = (id: string) => Buffer.from(png(id === 'icon' ? size : 32, id === 'icon' ? size : 32));
    const existing = (_folder: string, path: string) => (before?.files.find((f) => f.path === path)?.content as Buffer | undefined) ?? null;
    return { full: () => buildMod(project, read), quick: () => buildMod(project, read, { includeArt: false, readExistingArt: existing }) };
  }
  const art = (r: ReturnType<typeof buildMod>) => r.files.filter((f) => f.path.startsWith('Art/') && f.path.endsWith('.dds')).map((f) => f.path);
  const isGlyph = (path: string) => /Font_/.test(path);

  it('a first one leaves icons out and makes the small icons in text', () => {
    const first = quick(null).quick();
    expect(art(first)).toHaveLength(1);
    expect(isGlyph(art(first)[0]!)).toBe(true);
    expect(words).toMatch(/never been exported with pictures.*blank/);
    expect(words).toMatch(/Small icons in text.*are still made/);
  });

  it('a later one uses the last full export’s icons again, even for a picture changed since', () => {
    const full = quick(null).full();
    const again = quick(full, 128).quick();
    expect(art(again).sort()).toEqual(art(full).sort());
    const icon = art(full).find((p) => !isGlyph(p))!;
    expect(again.files.find((f) => f.path === icon)!.content).toBe(full.files.find((f) => f.path === icon)!.content);
    expect(words).toMatch(/last export with pictures are used again, even if you have changed a picture since/);
  });
});
