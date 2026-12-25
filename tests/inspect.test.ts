/**
 * Inspect-only mod importer. Reads a .modinfo manifest and reports its contents
 * without writing or converting anything. We test it against a manifest this app
 * itself produces (round-trip realism) and against hand-written manifests that
 * carry the things the app never emits — Lua, entry points, maps, audio — since
 * those are exactly what the inspector must surface.
 */

import { describe, expect, it } from 'vitest';
import { inspectModinfo } from '../src/core/inspect';
import { renderModinfo } from '../src/core/modinfo';
import { newProject } from '../src/core/factory';

describe('inspectModinfo', () => {
  it('reads a manifest this app produces', () => {
    const project = newProject('Rise of Atlantis', 'Ada & "Friends"');
    project.properties.version = 3;
    const xml = renderModinfo({
      properties: project.properties,
      files: [
        { path: 'XML/GameText.xml', md5: 'A'.repeat(32), importIntoVFS: true },
        { path: 'SQL/Unit_WaveRider.sql', md5: 'B'.repeat(32), importIntoVFS: false },
        { path: 'Art/CivAtlantis_256.dds', md5: 'C'.repeat(32), importIntoVFS: true },
      ],
      updateDatabase: ['XML/GameText.xml', 'SQL/Unit_WaveRider.sql'],
    });

    const info = inspectModinfo(xml);
    expect(info.id).toBe(project.properties.guid);
    expect(info.version).toBe(3);
    expect(info.name).toBe('Rise of Atlantis');
    expect(info.authors).toBe('Ada & "Friends"'); // entities unescaped
    expect(info.affectsSavedGames).toBe(true);
    expect(info.dlcDependencies.length).toBe(1); // Brave New World, always required by default

    expect(info.counts).toMatchObject({ xml: 1, sql: 1, art: 1, lua: 0 });
    const text = info.files.find((f) => f.path === 'XML/GameText.xml')!;
    expect(text.updatesDatabase).toBe(true);
    expect(text.importIntoVFS).toBe(true);
    expect(info.files.find((f) => f.path === 'Art/CivAtlantis_256.dds')!.updatesDatabase).toBe(false);

    // A pure data mod gets a reassuring note and no "can't recreate" warnings.
    expect(info.notes.some((n) => /files? changes? the game’s data/.test(n))).toBe(true);
    expect(info.notes.some((n) => /script/.test(n))).toBe(false);
  });

  it('flags Lua, entry points, maps, and audio as not recreatable', () => {
    const xml = `<?xml version="1.0"?>
<Mod id="ABC-123" version="2">
  <Properties><Name>Scripted Mod</Name></Properties>
  <Files>
    <File md5="${'0'.repeat(32)}" import="1">Lua/Logic.lua</File>
    <File md5="${'0'.repeat(32)}" import="0">SQL/Edits.sql</File>
    <File md5="${'0'.repeat(32)}" import="1">Maps/MyMap.Civ5Map</File>
    <File md5="${'0'.repeat(32)}" import="1">Audio/theme.wav</File>
  </Files>
  <Actions>
    <OnModActivated><UpdateDatabase>SQL/Edits.sql</UpdateDatabase></OnModActivated>
  </Actions>
  <EntryPoints>
    <EntryPoint type="InGameUIAddin" file="Lua/Logic.lua"><Name>UI</Name></EntryPoint>
  </EntryPoints>
</Mod>`;
    const info = inspectModinfo(xml);
    expect(info.id).toBe('ABC-123');
    expect(info.version).toBe(2);
    expect(info.affectsSavedGames).toBeNull(); // omitted
    expect(info.counts).toMatchObject({ lua: 1, sql: 1, map: 1, audio: 1 });
    expect(info.files.find((f) => f.path === 'SQL/Edits.sql')!.updatesDatabase).toBe(true);
    expect(info.entryPoints).toEqual([{ type: 'InGameUIAddin', file: 'Lua/Logic.lua' }]);
    expect(info.files[0]?.roles).toEqual(['Started by the game, as a screen or script']);

    const joined = info.notes.join('\n');
    expect(joined).toMatch(/has 1 script\./);
    expect(joined).toMatch(/game starts 1 script/);
    expect(joined).toMatch(/map file/);
    expect(joined).toMatch(/audio file/);
  });

  it('reads root attributes regardless of their order', () => {
    const info = inspectModinfo('<Mod version="7" id="REVERSED-GUID"><Files /></Mod>');
    expect(info.id).toBe('REVERSED-GUID');
    expect(info.version).toBe(7);
  });

  it('reads DLC and mod dependencies', () => {
    const xml = `<Mod id="ROOT" version="1">
  <Dependencies>
    <Dlc id="DLC-GUID-1" minversion="0" maxversion="999" />
    <Mod id="DEP-GUID" minversion="0" maxversion="999" title="Some Library" />
  </Dependencies>
  <Files />
</Mod>`;
    const info = inspectModinfo(xml);
    expect(info.dlcDependencies).toEqual(['DLC-GUID-1']);
    expect(info.modDependencies).toEqual([{ id: 'DEP-GUID', title: 'Some Library' }]);
  });

  it('degrades gracefully on a manifest it cannot fully parse', () => {
    const info = inspectModinfo('<not-a-modinfo />');
    expect(info.id).toBeNull();
    expect(info.version).toBeNull();
    expect(info.files).toEqual([]);
    expect(info.notes.length).toBeGreaterThan(0);
  });
});
