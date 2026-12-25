import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { compareInspections, inspectModinfo } from '../src/core/inspect';
import { inspectSources } from '../src/main/inspectSources';

it('preserves mixed activation spelling, repeats and event order independently of file roles', () => {
  const report = inspectModinfo(String.raw`<Mod><Files>
    <File>UI/Panel.xml</File><File>UI/Panel.lua</File><File>Text/Data.xml</File>
    <File>user.sql</File><File>engine.dll</File><File import="1">loose.lua</File>
    </Files><Actions><OnGetDLLPath><SetDllPath>engine.dll</SetDllPath></OnGetDLLPath>
    <OnModActivated><UpdateDatabase>Text\Data.xml</UpdateDatabase>
    <!-- <UpdateDatabase>UI/Panel.xml</UpdateDatabase> -->
    <UpdateUserData>user.sql</UpdateUserData><UpdateDatabase>Text/Data.xml</UpdateDatabase></OnModActivated></Actions>
    <EntryPoints><EntryPoint type="InGameUIAddin" file="UI\Panel.xml"/></EntryPoints></Mod>`);
  expect(report.actions.map(a => a.target)).toEqual(['engine.dll', 'Text\\Data.xml', 'user.sql', 'Text/Data.xml']);
  expect(report.actions[0]?.event).toBe('OnGetDLLPath');
  expect(report.files.filter(f => f.updatesDatabase).map(f => f.path)).toEqual(['Text/Data.xml']);
  expect(report.files[3]).toMatchObject({ updatesUserData: true, updatesDatabase: false });
  expect(report.files[1]?.roles.join()).toContain('Probably goes with');
  expect(report.files[5]?.roles.join()).toContain('cannot tell what starts it');
  expect(report.warnings.join()).toContain('more than once');
  expect(report.notes.join()).toMatch(/1 file changes the game’s data/);
});

it('recognises reusable Map entries, unsupported saves and unregistered DLLs without claiming activation', () => {
  const report = inspectModinfo(`<Mod><Files><File>map.Civ5Map</File><File>game.Civ5Save</File><File>a.dll</File></Files>
    <EntryPoints><EntryPoint type="Map" file="map.Civ5Map"/></EntryPoints></Mod>`);
  expect(report.notes.join()).toMatch(/has 1 map file\. You can add it/);
  expect(report.notes.join()).not.toMatch(/scenario/);
  expect(report.notes.join()).toMatch(/saved games.*cannot use/);
  expect(report.notes.join()).not.toMatch(/game starts|game’s data/);
  expect(compareInspections(['a', 'b'].map(file => ({ file, inspection: report })))).toEqual([]);
});

it('compares only registered DLLs and known, unequal imported basename hashes across reports', () => {
  function mod(file: string, hash: string, flag = 1, register = true) {
    const inspection = inspectModinfo(`<Mod><Files><File import="${flag}" md5="${hash}">${file}/PlotIterators.lua</File></Files>
      <Actions>${register ? '<OnGetDLLPath><SetDllPath>engine.dll</SetDllPath></OnGetDLLPath>' : ''}</Actions></Mod>`);
    return { file, inspection };
  }
  const first = mod('first', 'a'.repeat(32));
  const second = mod('second', 'b'.repeat(32));
  expect(compareInspections([first, second])).toEqual([expect.stringContaining('replaces the game’s own program file'), expect.stringContaining('plotiterators.lua')]);
  expect(compareInspections([first, mod('equal', 'A'.repeat(32), 1, false), mod('unknown', '', 1, false),
    mod('private', 'b'.repeat(32), 0, false)])).toEqual([]);
});

it('checks XML roots and static include clues beside nested manifests and skips escapes', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'inspect-activation-'));
  try {
    const nested = join(folder, 'nested');
    await mkdir(nested);
    await writeFile(join(nested, 'scene.xml'), '<?xml version="1.0"?><!-- example --><LeaderScene/>');
    await writeFile(join(nested, 'data.xml'), '<GameData><!-- <LeaderScene/> --></GameData>');
    await writeFile(join(nested, 'panel.lua'), `include("Runtime")
function Example_TraitEffects(player) end
GameEvents.PlayerDoTurn.Add(Ex_TraitEffects)
local count = city:GetNumGreatWorks()`);
    await writeFile(join(nested, 'Runtime.lua'), 'error("never execute")');
    await writeFile(join(nested, 'rules.sql'), 'UPDATE Civilizations SET AIPlayable = 0');
    await writeFile(join(folder, 'outside.xml'), '<Context/>');
    await symlink(join(folder, 'outside.xml'), join(nested, 'link.xml'));
    const paths = ['scene.xml', 'data.xml', 'rules.sql', '../outside.xml', 'link.xml'];
    const report = inspectModinfo(`<Mod><Files>${[...paths, 'panel.lua', 'Runtime.lua'].map(p => `<File>${p}</File>`).join('')}</Files>
      <Actions><OnModActivated>${paths.map(p => `<UpdateDatabase>${p}</UpdateDatabase>`).join('')}</OnModActivated></Actions></Mod>`);
    await inspectSources(join(nested, 'test.modinfo'), report);
    expect(report.warnings.filter(w => w.includes('LeaderScene'))).toHaveLength(1);
    expect(report.warnings.join()).toMatch(/rules\.sql.*which civilizations can be played/);
    expect(report.warnings.join()).toMatch(/Ex_TraitEffects.*Example_TraitEffects/);
    expect(report.files.at(-2)?.roles.join()).toContain('GameEvents.PlayerDoTurn');
    expect(report.files.at(-2)?.roles.join()).toContain('every Great Work');
    expect(report.warnings.join()).toContain('did not look into 2 files');
    expect(report.warnings.join()).not.toContain('<Context>');
    expect(report.files.at(-1)?.roles.join()).toContain('Probably used by panel.lua');
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

it('groups alternate downloads by mod ID before comparing providers and imported files', () => {
  const mod = (file: string, id: string, version: number, hash: string) => ({
    file, inspection: inspectModinfo(`<Mod id="${id}" version="${version}">
      <Files><File import="1" md5="${hash.repeat(32)}">UI/Shared.lua</File></Files>
      <Actions><OnGetDLLPath><SetDllPath>engine.dll</SetDllPath></OnGetDLLPath></Actions></Mod>`),
  });
  const copies = [mod('first', '{ABC}', 2, 'a'), mod('second', 'abc', 2, 'b'), mod('older', 'ABC', 1, 'a')];
  expect(compareInspections(copies)).toEqual([expect.stringMatching(/copies of the same mod.*first.*version 2.*second.*version 2.*older.*version 1/)]);
  expect(compareInspections([...copies, mod('other', 'DEF', 1, 'a')])).toEqual([
    expect.stringContaining('copies of the same mod'), expect.stringContaining('replaces the game’s own program file'), expect.stringContaining('shared.lua'),
  ]);
  expect(copies[0]!.inspection.warnings.join()).toMatch(/replaces the game’s own program file.*Only one/);
  expect(inspectModinfo('<Mod><Files><File>a.dll</File></Files></Mod>').warnings.join()).not.toContain('replaces the game');
});

it('locates suspect add-ins in original XML and keeps possible path matches separate from activation', () => {
  const report = inspectModinfo(`<Mod>
<!--
<EntryPoint type="InGameUIAddin" file="disabled.lua"/> -->
<![CDATA[<EntryPoint type="InGameUIAddin" file="example.lua"/>]]>
<Files><File import="0">Lua/Test.lua</File><File import="1">UI/Test.LUA</File>
<File>._Test.lua</File><File>song.mp3</File></Files>
<EntryPoint type="InGameUIAddin" file="._Test.lua"/>
<EntryPoint type="InGameUIAddin" file="song.mp3"/>
<EntryPoint
 type="InGameUiAddin" file="Test.lua"/>
</Mod>`.replaceAll('\n', '\r\n'));
  expect(report.entrySources.map(e => e.line)).toEqual([7, 8, 9]);
  expect(report.entryPoints[2]?.file).toBe('Test.lua');
  expect(report.entrySources[2]).toMatchObject({ warningIndex: 2, declaration: '<EntryPoint\r\n type="InGameUiAddin" file="Test.lua"/>' });
  expect(report.warnings).toEqual([
    expect.stringContaining('a leftover file'), expect.stringContaining('Lua or XML file'),
    expect.stringMatching(/InGameUiAddin.*InGameUIAddin.*Lua\/Test.lua.*cannot find that one.*UI\/Test.LUA.*can find by its name/),
  ]);
  expect(report.files[0]!.roles.join()).toContain('cannot tell what starts it');
  expect(report.notes.join()).not.toMatch(/game starts/);
});

it('says all of it in a player’s words: the entries’ own names stay in the folds for modders', () => {
  const entry = (type: string, file: string) => `<EntryPoint type="${type}" file="${file}"/>`;
  const report = inspectModinfo(`<Mod><Files>${['a.xml', 'b.lua', 'c.dll', 'd.Civ5Map', 'e.Civ5Save', 'f.dds', 'g.mp3', 'h.sql'].map((f) => `<File import="1" md5="${'1'.repeat(32)}">${f}</File>`).join('')}<File/></Files>
    <Actions><OnGetDLLPath><SetDllPath>c.dll</SetDllPath></OnGetDLLPath><OnModActivated><UpdateDatabase>h.sql</UpdateDatabase>
    <UpdateDatabase>h.sql</UpdateDatabase><UpdateDatabase>gone.txt</UpdateDatabase><UpdateUserData>h.sql</UpdateUserData></OnModActivated></Actions>
    ${entry('InGameUIAddin', 'b.lua')}${entry('InGameUIAddin', 'x/b.lua')}${entry('InGameUIAddin', 'b2.lua')}${entry('InGameUIAddin', 'h.sql')}${entry('MapScript', 'b.lua')}`);
  const other = { ...report, files: report.files.map((f) => ({ ...f, md5: '2'.repeat(32) })) };
  const said = [...report.notes, ...report.warnings, ...compareInspections([{ file: 'one', inspection: report }, { file: 'two', inspection: other }])];
  expect(said.length).toBeGreaterThan(15);
  expect(said.filter((s) => /manifest|\bVFS\b|virtual file|database|\bhash|regist(?:er|ration)|activation|metadata|provider|UpdateUserData|—|unsupported|\b1 (?:files|scripts|maps)\b/i.test(s))).toEqual([]);
});

it('a map in a mod that adds scripts of its own: what a scenario adds to its map may be in them, and stays behind', () => {
  const files = (maps: string[], entries: string) => inspectModinfo(`<Mod><Files>${maps.map((m) => `<File>${m}</File>`).join('')}<File>S.lua</File></Files><EntryPoints>${entries}</EntryPoints></Mod>`).notes.join('\n');
  const script = '<EntryPoint type="InGameUIAddin" file="S.lua"/>';
  expect(files(['A.Civ5Map'], script)).toContain('If it is a scenario’s, only the map comes along: its wars, religions and rules are often in the mod’s scripts, which stay behind.');
  expect(files(['A.Civ5Map', 'B.Civ5Map'], script)).toContain('If they are a scenario’s, only the maps come along: the wars, religions and rules');
  // A map script, or a script nothing starts, is no scenario's.
  expect(files(['A.Civ5Map'], '<EntryPoint type="MapScript" file="S.lua"/>')).not.toContain('scenario');
  expect(files([], script)).not.toContain('scenario');
});
