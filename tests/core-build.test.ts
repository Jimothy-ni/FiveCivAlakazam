import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { buildMod } from '../src/core/build';
import { newCivilization } from '../src/core/factory';
import { sampleProject } from './support/sampleProject';
import { namesEdit } from './support/lists';
import { withAsset } from '../src/core/types';
import { markedProject } from './support/ownFiles';

describe('buildMod (full export)', () => {
  it('produces a complete mod with DDS art and MD5-stamped modinfo', () => {
    const { project, civ } = sampleProject();
    // Give the civ a real PNG icon asset.
    const png = new PNG({ width: 256, height: 256 });
    for (let i = 0; i < png.data.length; i += 4) {
      png.data[i] = 200; png.data[i + 1] = 40; png.data[i + 2] = 40; png.data[i + 3] = 255;
    }
    const pngBuffer = PNG.sync.write(png);
    project.assets.push({ id: 'icon1', fileName: 'icon1.png', originalName: 'atlantis.png', width: 256, height: 256 });
    civ.assets = withAsset(civ.assets, 'icon', 'icon1');

    const result = buildMod(project, (assetId) => {
      if (assetId !== 'icon1') throw new Error('unknown asset ' + assetId);
      return pngBuffer;
    });

    expect(result.folderName).toBe('Rise of Atlantis (v 1)');
    const paths = result.files.map((f) => f.path);
    expect(paths).toContain('Rise of Atlantis.modinfo');
    expect(paths).toContain('Art/FC_AB12CD34_CivAtlantis_256.dds');
    expect(paths).toContain('Art/FC_AB12CD34_CivAtlantis_32.dds');
    expect(paths).toContain('Art/FC_AB12CD34_CivAtlantis__Alpha_16.dds'); // derived white symbol
    expect(paths).toContain('Art/FC_AB12CD34_LeaderQueen_Keto_256.dds'); // placeholder portrait

    const modinfo = result.files.find((f) => f.path === 'Rise of Atlantis.modinfo')!.content as string;
    expect(modinfo).toMatch(/<File md5="[0-9A-F]{32}" import="1">Art\/FC_AB12CD34_CivAtlantis_256.dds<\/File>/);
    expect(modinfo).toMatch(/<File md5="[0-9A-F]{32}" import="0">XML\/Civ_Atlantis.xml<\/File>/);
    // Database updates preserve XML-before-SQL order.
    const dbUpdates = [...modinfo.matchAll(/<UpdateDatabase>([^<]+)<\/UpdateDatabase>/g)].map((m) => m[1]);
    expect(dbUpdates.indexOf('XML/Civ_Atlantis.xml')).toBeLessThan(dbUpdates.indexOf('SQL/Unit_Wave_Rider.sql'));

    // Every DDS file referenced from the atlas XML exists.
    const atlasXml = result.files.find((f) => f.path === 'XML/IconAtlases.xml')!.content as string;
    for (const m of atlasXml.matchAll(/<Filename>([^<]+)<\/Filename>/g)) {
      expect(paths).toContain(`Art/${m[1]}`);
    }

    // The civ icon DDS contains our red pixels in BGRA order.
    const dds = result.files.find((f) => f.path === 'Art/FC_AB12CD34_CivAtlantis_256.dds')!.content as Uint8Array;
    expect(dds[128]).toBe(40); // B
    expect(dds[130]).toBe(200); // R
  });

  it('derives the leader portrait name from the leader, not the civ', () => {
    const project = markedProject('M', 'A');
    const civ = newCivilization('Foo');
    civ.ext.leader.name = 'Bar Baz';
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Town']) };
    project.components.push(civ);
    const result = buildMod(project, () => {
      throw new Error('no assets');
    });
    expect(result.files.some((f) => f.path === 'Art/FC_AB12CD34_LeaderBar_Baz_256.dds')).toBe(true);
  });
});
