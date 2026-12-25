/**
 * What 5CAM reads out of an imported file: a model's sounds and companion files, and what a map script tells setup.
 * A19.
 */
import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newProject } from '../src/core/factory';
import { buildMod } from '../src/core/build';
import { loadProject } from '../src/core/migrate';
import { newMapPack } from '../src/core/mapPacks';
import { mapScriptLines, mapScriptWarnings, readMapScriptInfo } from '../src/core/mapScriptInfo';
import { companionFiles, isMapScriptInfo, triggerSounds, type PackFile } from '../src/core/packFiles';
import { planPack, writtenMapPath } from '../src/core/packPlan';
import { fillMapInfo } from '../src/main/projectFiles';

const map = (body: string) => readMapScriptInfo(`function GetMapScriptInfo() return {${body}} end`);
const summary = (info: Parameters<typeof mapScriptLines>[0]) => mapScriptLines(info).map((l) => l.text);

function project(files: PackFile[]) {
  const p = newProject('Media', 'A', { typePrefix: 'MD' });
  p.pack = { files };
  p.assets = files.map(({ sourceAssetId: id, name }) => ({ id, fileName: id + '.pack', originalName: name, width: 0, height: 0 }));
  return p;
}

describe('a trigger file’s sounds', () => {
  it('reads single and double quotes, entities and any attribute order', () => {
    expect(triggerSounds(`<triggers><trigger type='FTimedTriggerSound' event='AS3D_UNIT_X'/></triggers>`)).toEqual(['AS3D_UNIT_X']);
    expect(triggerSounds(`<t><trigger note="a > b" event = "AS3D_UNIT_&#89;" type="FTimedTriggerSound"></trigger></t>`)).toEqual(['AS3D_UNIT_Y']);
  });
  it('leaves out a trigger in a comment or in quoted text', () => {
    expect(triggerSounds('<t><!-- <trigger type="FTimedTriggerSound" event="AS3D_UNIT_X"/> --></t>')).toEqual([]);
    expect(triggerSounds('<t><![CDATA[<trigger type="FTimedTriggerSound" event="AS3D_UNIT_X"/>]]></t>')).toEqual([]);
    expect(triggerSounds(`<t note='<trigger type="FTimedTriggerSound" event="AS3D_UNIT_X"/>'/>`)).toEqual([]);
  });
  it('the missing-recording warning follows from both', () => {
    const warn = (xml: string) => planPack(project([{ purpose: 'support', name: 'fx.ftsxml', target: '', sourceAssetId: 't', sounds: triggerSounds(xml) }])).issues.map((i) => i.message);
    expect(warn(`<t><trigger type='FTimedTriggerSound' event='AS3D_UNIT_PUFFIN_CRY'/></t>`)).toEqual([expect.stringContaining('AS3D_UNIT_PUFFIN_CRY')]);
    expect(warn('<t><!-- <trigger type="FTimedTriggerSound" event="AS3D_UNIT_PUFFIN_CRY"/> --></t>')).toEqual([]);
  });
});

describe('a model’s companion files', () => {
  it('reads attributes and element text, not comments, and takes the folder off', () => {
    expect(companionFiles(`<Asset>
      <!-- was "old.dds" -->
      <Mesh file="Puffin.gr2" source="Max" />
      <Texture file='Art\\Birds\\Beak.dds' />
      <Texture>Art/Birds/Wing.dds</Texture>
      <Texture><![CDATA[Tail.dds]]></Texture>
      <Texture file="Salt &amp; sea.dds" />
      <TimedTrigger file="fx_puffin.ftsxml" />
      <Note text="nothing here" />
    </Asset>`)).toEqual(['Puffin.gr2', 'Beak.dds', 'Wing.dds', 'Tail.dds', 'Salt & sea.dds', 'fx_puffin.ftsxml']);
  });
  it('names a file once, whatever its letter case', () => {
    expect(companionFiles('<a><b file="Land.dds"/><b file="land.DDS"/></a>')).toEqual(['Land.dds']);
  });
});

describe('a map script’s keys and values', () => {
  it('reads ["Name"] as Name', () => {
    const bare = map('Name="Islands", SupportsMultiplayer=false, CustomOptions={{Name="Size",Values={"A","B"},DefaultValue=2}}');
    expect(map('["Name"]="Islands", [\'SupportsMultiplayer\']=false, [ [[CustomOptions]] ]={{["Name"]="Size",["Values"]={[2]="B",[1]="A"},["DefaultValue"]=2}}')).toEqual(bare);
    expect(bare).toMatchObject({ name: 'Islands', multiplayer: false });
    expect(summary(bare)).toContain('Offered for single player');
  });
  it('a key the script works out leaves what is absent unknown, not missing', () => {
    const info = map('[NAME_KEY]="Islands"');
    expect(mapScriptWarnings(info)).toEqual([]);
    expect(summary(info).join('\n')).toMatch(/Name: worked out when the game runs/);
    expect(summary(info).join('\n')).not.toMatch(/Offered for/);
  });
  it('decodes Lua escapes, in bytes', () => {
    expect(map('Name="Island\\032Chain"').name).toBe('Island Chain');
    expect(map('Name="\\195\\142les"').name).toBe('Îles');
    expect(map('Name="Île\\9\\\\\\"x\\065"').name).toBe('Île\t\\"xA');
    expect(map("Name='a\\\nb'").name).toBe('a\nb');
  });
  it('tells a computed name from an absent one', () => {
    for (const name of ['Locale.ConvertTextKey("TITLE")', 'MAP_NAME', '"Big " .. "Map"']) {
      const info = map(`Name=${name}`);
      expect(info.name).toBeUndefined();
      expect(mapScriptWarnings(info), name).toEqual([]);
      expect(summary(info)[0]).toBe('Name: worked out when the game runs');
    }
    expect(mapScriptWarnings(map('Name="Island"'))).toEqual([]);
    expect(mapScriptWarnings(map('Name=nil')).join()).toContain('no name');
    expect(mapScriptWarnings(map('Hidden=false')).join()).toContain('no name');
  });
  it('a list of values that ends in a call or "..." can hold any number: nothing is said of its count', () => {
    const size = (values: string, start: number) => map(`Name="A", CustomOptions={{Name="Size",Values={${values}},DefaultValue=${start}}}`);
    for (const values of ['"A", unpack(more)', '"A", more"x"', '"A", more{ 1, 2 }', '"A", More.of[[x]]', '"A", more(1){ 2 }', '"A", More.values(2),', '...', '"A", "B", ...;']) {
      expect(mapScriptWarnings(size(values, 3)), values).toEqual([]);
      expect(summary(size(values, 3)).join('\n'), values).toContain('Option: Size, values worked out when the game runs');
      expect(isMapScriptInfo(JSON.parse(JSON.stringify(size(values, 3))))).toBe(true);
    }
    // One value each: a call that is not the last, one in brackets, the game's look-up of a text, a call joined to words.
    for (const values of ['unpack(more), "B"', '"A", (unpack(more))', '"A", Locale.ConvertTextKey("TXT_KEY_B")', '"A", T("B") .. "s"', '"A", { "B" }', '"A", more or "B"', '"A", more .. "B"', '"A", more or { "B" }', '"A", more and ("B")']) {
      expect(mapScriptWarnings(size(values, 3)).join(), values).toContain('starts on value 3, but it has 2 values');
      expect(mapScriptWarnings(size(values, 2)), values).toEqual([]);
    }
  });
  it('a function as a value is one value, whatever is in it', () => {
    const info = map('Name="A", SortPriority=function() local a, b = 1, 2; if a then return {x = 1} end for i = 1, 2 do b = i end repeat a = b until a return a end, SupportsMultiplayer=false, CustomOptions={{Name="S",Values={"A"},DefaultValue=1,Hidden=function(a, b) return a end}}');
    expect(info).toMatchObject({ readable: true, name: 'A', multiplayer: false, unknownKeys: ['SortPriority'], options: [{ name: 'S', values: ['A'], defaultValue: 1 }] });
    expect(mapScriptWarnings(info).join()).toBe(mapScriptWarnings(map('Name="A", SortPriority=1')).join());
  });
  it('a value that starts with a sign or a bracket is worked out, and the rest is still read', () => {
    for (const value of ['-x', '-Icon()', '#list', '(a or b)', '(function() return 1, 2 end)()', '...', 'not x', '- 3']) {
      const info = map(`IconIndex=${value}, Name="A", SupportsMultiplayer=false`);
      expect(info, value).toMatchObject({ readable: true, name: 'A', multiplayer: false, unknownKeys: [] });
      expect(mapScriptWarnings(info), value).toEqual([]);
    }
    expect(map('Name=, IconIndex=1').readable).toBe(false);
  });
  it('keeps computed options, values, defaults, modes and downloads unknown', () => {
    const info = map('Name="A", SupportsMultiplayer=CanPlay(), SupportsSinglePlayer=false, RequiredDLC=Needs(), CustomOptions={{Name=T("X"),Values=V(),DefaultValue=D}, {Name="Y",Values={"1","2"},DefaultValue=N()}}');
    expect(mapScriptWarnings(info)).toEqual([]);
    const said = summary(info).join('\n');
    expect(said).toContain('Not offered for single player. Whether it is offered for multiplayer is worked out when the game runs');
    expect(said).not.toContain('tick box');
    expect(isMapScriptInfo(JSON.parse(JSON.stringify(info)))).toBe(true);
  });
  it('is not confused by brackets inside strings', () => {
    expect(map('Name="}", Description=",", CustomOptions={{Name="{",Values={",","}"},DefaultValue=1}}')).toMatchObject({ name: '}', description: ',', options: [{ name: '{', values: [',', '}'] }] });
  });
});

describe('a main map script or a helper', () => {
  const main = (s: string) => readMapScriptInfo(s).missing !== true;
  it('ignores the name in comments, strings, calls and locals', () => {
    expect(main('-- helper for GetMapScriptInfo\nfunction MakeTerrain() end')).toBe(false);
    expect(main('--[[ function GetMapScriptInfo() return {} end ]] x = 1')).toBe(false);
    expect(main('print("function GetMapScriptInfo() end")')).toBe(false);
    expect(main('local info = GetMapScriptInfo()')).toBe(false);
    expect(main('local function GetMapScriptInfo() return {} end')).toBe(false);
    expect(main('Helpers = { GetMapScriptInfo = 1 }')).toBe(false);
    expect(main('if GetMapScriptInfo == nil then end')).toBe(false);
  });
  it('takes a function declaration or an assignment', () => {
    for (const s of ['function GetMapScriptInfo() return {Name="A"} end', 'GetMapScriptInfo = function() return {Name="A"} end', 'x = 1; _G.GetMapScriptInfo = function () return {Name="A"} end', '_G["GetMapScriptInfo"] = function() return {Name="A"} end']) {
      expect(main(s), s).toBe(true);
      expect(readMapScriptInfo(s).name, s).toBe('A');
    }
    expect(main('GetMapScriptInfo = Shared.Info')).toBe(true);
  });
  it('a script kept as the map without one is exported with a warning, not refused', () => {
    const text = 'include("Shared")';
    const p = project([{ purpose: 'map', name: 'Puffin.lua', target: '', sourceAssetId: 'm', map: newMapPack('Maps/Puffin.lua'), mapInfo: readMapScriptInfo(text) }]);
    const built = buildMod(p, () => Buffer.from(text));
    expect(built.files.some((f) => f.path === writtenMapPath(p.properties.guid, 'Puffin.lua'))).toBe(true);
    expect(built.warnings.map((w) => w.message).join('\n')).toMatch(/Puffin\.lua: .*Supporting file/);
  });
});

describe('a map setup never offers', () => {
  it('warns when both kinds of game are off, and only then', () => {
    expect(mapScriptWarnings(map('Name="I",SupportsSinglePlayer=false,SupportsMultiplayer=false'))).toEqual([expect.stringMatching(/off for both single player and multiplayer/)]);
    expect(mapScriptWarnings(map('Name="I",SupportsSinglePlayer=false'))).toEqual([]);
    expect(mapScriptWarnings(map('Name="I",SupportsSinglePlayer=false,SupportsMultiplayer=X'))).toEqual([]);
    const p = project([{ purpose: 'map', name: 'I.lua', target: '', sourceAssetId: 'm', map: newMapPack('Maps/I.lua'), mapInfo: map('Name="I",SupportsSinglePlayer=false,SupportsMultiplayer=false') }]);
    expect(planPack(p).issues).toEqual([{ severity: 'warning', file: 'I.lua', message: expect.stringMatching(/^I\.lua: /) }]);
  });
});

describe('what the project file holds of a map script', () => {
  const good = map('Name="A",CustomOptions={{Name="S",Values={"A"},DefaultValue=1}}');
  it('refuses contradictory values and keeps valid older ones', () => {
    expect(isMapScriptInfo(good)).toBe(true);
    expect(isMapScriptInfo({ readable: false, options: [], computedOptions: 0, requiredDlc: [], unknownKeys: [] })).toBe(true);
    for (const bad of [{ name: 42 }, { description: false }, { multiplayer: 'false' }, { singlePlayer: 0 }, { computedOptions: -1 }, { computedOptions: 1.5 }, { computed: 'Name' }, { missing: true },
      { options: [{ name: 'S', values: [], core: 'yes' }] }, { options: [{ name: 'S', values: [], computed: [1] }] }]) {
      expect(isMapScriptInfo({ ...good, ...bad }), JSON.stringify(bad)).toBe(false);
    }
  });
  it('an opened project reads its files again, so what an older 5CAM recorded wrongly is put right', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'media-derived-'));
    try {
      mkdirSync(join(dir, 'assets'));
      writeFileSync(join(dir, 'assets', 'm.pack'), 'function GetMapScriptInfo() return { ["Name"] = "Isles" } end');
      writeFileSync(join(dir, 'assets', 't.pack'), `<t><trigger type='FTimedTriggerSound' event='AS3D_UNIT_X'/><!-- "old.dds" --></t>`);
      const p = project([
        { purpose: 'map', name: 'M.lua', target: '', sourceAssetId: 'm', map: newMapPack('Maps/M.lua'), mapInfo: { ...good, name: 42 } as never },
        { purpose: 'support', name: 'T.ftsxml', target: '', sourceAssetId: 't', references: ['old.dds'] },
        { purpose: 'support', name: 'Gone.ftsxml', target: '', sourceAssetId: 'gone', sounds: ['AS3D_UNIT_KEPT'] },
      ]);
      const opened = loadProject(JSON.parse(JSON.stringify(p)));
      await fillMapInfo(dir, opened);
      expect(opened.pack!.files[0]!.mapInfo).toMatchObject({ name: 'Isles' });
      expect(opened.pack!.files[1]).toMatchObject({ sounds: ['AS3D_UNIT_X'] });
      expect(opened.pack!.files[1]!.references).toBeUndefined();
      // A file that cannot be read keeps what was recorded.
      expect(opened.pack!.files[2]!.sounds).toEqual(['AS3D_UNIT_KEPT']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
