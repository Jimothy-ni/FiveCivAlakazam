import { packErrors, packWarnings } from './support/pack';
import { it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { newTweak } from '../src/core/factory';
import { loadProject } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';
import { buildMod } from '../src/core/build';
import { modelSql, modelTag } from '../src/core/modelArt';
import { planPack, fontIconGgxml } from '../src/core/packPlan';
import { newMapPack } from '../src/core/mapPacks';
import { BUILDING_ART_WHY, checkSource, FEATURES_WITH_MODELS, readFromSource, supportsPurpose, type PackFile } from '../src/core/packFiles';
import { realDb, rows } from './support/civ5dbReal';
import { referencedAssetIds } from '../src/main/projectFiles';
import { encodeClip } from '../src/core/art/soundEdit';
import { markedProject } from './support/ownFiles';

function project(files:PackFile[]) {
  const p = markedProject('River country','A');
  p.pack = {files};
  p.assets = files.map(({sourceAssetId:id,name}) => ({id, fileName:id+'.pack', originalName:name, width:0,height:0}));
  return p;
}
it('keeps maps on disk, writes entry points and includes registrations in activation order', () => {
  const map = {...newMapPack('Banks.lua'),name:'Oaks & rivers'};
  const p = project([{purpose:'map',map,name:'Banks.lua',sourceAssetId:'banks',target:''},
    {purpose:'music',name:'Flow.wav',target:'ERA_ANCIENT',sourceAssetId:'flow'}]);
  const warrior = newTweak('Faster Warrior');
  warrior.area = 'unit';
  warrior.row = { existing: 'UNIT_WARRIOR' };
  warrior.columns = { Moves: 3 };
  p.components.push(warrior);
  const loaded = loadProject(JSON.parse(JSON.stringify(p)));
  expect(referencedAssetIds(loaded)).toEqual(new Set(['banks','flow']));
  const wav = Buffer.from(encodeClip([new Float32Array([0.5,-0.5])],{start:0,end:2,fadeIn:0,fadeOut:0,normalize:false}));
  const result = buildMod(loaded,id => id === 'flow' ? wav : Buffer.from('function GetMapScriptInfo() return {} end'));
  const info = String(result.files.find(f => f.path === result.modinfoFileName)!.content);
  expect(info).toContain('type="MapScript" file="Maps/FC_AB12CD34_Banks.lua"');
  expect(info).toContain('Oaks &amp; rivers');
  expect(info).toContain('<ReloadAudioSystem>1');
  expect(info).toContain('MediaAndMaps.sql');
  expect(info).toContain('Tweak_Faster_Warrior.sql');
  expect(info.indexOf('Tweak_Faster_Warrior.sql')).toBeLessThan(info.indexOf('MediaAndMaps.sql'));
  expect(info).not.toContain('TableChanges.sql');
  expect(result.files.find(f => f.path === 'Maps/FC_AB12CD34_Banks.lua')?.importIntoVFS).toBe(false);
  const db = realDb(/^(Units|Audio_Sounds|Audio_2DSounds|Era_Soundtracks)$/);
  for (const f of result.files) if (f.updateDatabase) db.exec(String(f.content));
  expect(rows(db,"SELECT Moves FROM Units WHERE Type='UNIT_WARRIOR'")[0]!.Moves).toBe(3);
  expect(rows(db,"SELECT * FROM Era_Soundtracks e JOIN Audio_2DSounds a ON e.SoundTrack=a.ScriptID JOIN Audio_Sounds s ON a.SoundID=s.SoundID WHERE s.FileName LIKE '%\\_FLOW' ESCAPE '\\'")).toHaveLength(1);
  // The recording is written under the mod's own prefixed name, the name Audio_Sounds gives.
  const stem = String(rows(db, "SELECT FileName FROM Audio_Sounds")[0]!.FileName);
  expect(result.files.some(f => f.path === `Audio/${stem}.wav`)).toBe(true);
  db.close();
});
it('copies a unit model and landmark without changing the base definitions', () => {
  const db = realDb(/^(Units|ArtDefine_.*|Improvements)$/);
  db.exec(modelSql('unit','UNIT_WARRIOR',"Crow's.fxsxml",'MY_MOD',0.16).join('\n'));
  db.exec(modelSql('improvement','IMPROVEMENT_FARM','Rice.fxsxml','MY_MOD').join('\n'));
  expect(rows(db,`SELECT Model FROM Units u JOIN ArtDefine_UnitInfoMemberInfos m ON u.UnitArtInfo=m.UnitInfoType
    JOIN ArtDefine_UnitMemberInfos i ON i.Type=m.UnitMemberInfoType WHERE u.Type='UNIT_WARRIOR'`)[0]!.Model).toBe("Crow's.fxsxml");
  expect(rows(db,"SELECT * FROM ArtDefine_Landmarks WHERE Model='Rice.fxsxml'")).toHaveLength(1);
  expect(rows(db,"SELECT * FROM ArtDefine_UnitInfos WHERE Type='ART_DEF_UNIT__WARRIOR'")).toHaveLength(1);
  db.close();
});
/** The landmark rows of each look of a resource, as the game has them and after a model: [look column, tag, rows]. */
function resourceLooks(db: ReturnType<typeof realDb>, type: string) {
  const r = rows(db, `SELECT ArtDefineTag, ArtDefineTagHeavy, AltArtDefineTag, AltArtDefineTagHeavy FROM Resources WHERE Type='${type}'`)[0]!;
  return Object.entries(r).filter(([, tag]) => tag).map(([column, tag]) => ({
    column, tag,
    bare: rows(db, `SELECT Model FROM ArtDefine_Landmarks WHERE ResourceType=? AND ImprovementType='ART_DEF_IMPROVEMENT_NONE'`, String(tag)).map((x) => x.Model),
    improved: rows(db, `SELECT ImprovementType, Era, State, Model FROM ArtDefine_Landmarks WHERE ResourceType=? AND ImprovementType<>'ART_DEF_IMPROVEMENT_NONE' ORDER BY 1,2,3`, String(tag)),
    types: rows(db, 'SELECT COUNT(*) n FROM ArtDefine_LandmarkTypes WHERE Type=?', String(tag))[0]!.n,
  }));
}
it('gives a resource a model on every look, keeping the farm and the mine built on it (real database)', () => {
  const db = realDb(/^(Resources|ArtDefine_.*)$/);
  try {
    const before = { wheat: resourceLooks(db, 'RESOURCE_WHEAT'), iron: resourceLooks(db, 'RESOURCE_IRON') };
    // The game's: a farm on Wheat has 8 rows; Iron has four looks, a mine on each with 6.
    expect(before.wheat.map((l) => l.improved.length)).toEqual([8]);
    expect(before.iron.map((l) => [l.column, l.improved.length])).toEqual([['ArtDefineTag', 6], ['ArtDefineTagHeavy', 6], ['AltArtDefineTag', 6], ['AltArtDefineTagHeavy', 6]]);
    db.exec([...modelSql('resource','RESOURCE_WHEAT','Grain.fxsxml','MY_MOD'), ...modelSql('resource','RESOURCE_IRON','Ore.fxsxml','MY_MOD',0.5)].join('\n'));
    const after = { wheat: resourceLooks(db, 'RESOURCE_WHEAT'), iron: resourceLooks(db, 'RESOURCE_IRON') };
    expect(after.wheat.map((l) => l.tag)).toEqual([modelTag('MY_MOD', 'RESOURCE_WHEAT')]);
    expect(after.iron.map((l) => l.tag)).toEqual(['', '_HEAVY', '_ALT', '_HEAVY_ALT'].map((s) => modelTag('MY_MOD', 'RESOURCE_IRON') + s));
    for (const [name, model] of [['wheat', 'Grain.fxsxml'], ['iron', 'Ore.fxsxml']] as const) {
      after[name].forEach((look, i) => {
        expect(look.bare, String(look.tag)).toEqual([model]);
        expect(look.types, String(look.tag)).toBe(1);
        // The improvement built on it: the game's rows, its models, under the new name.
        expect(look.improved, String(look.tag)).toEqual(before[name][i]!.improved);
      });
    }
    // The game's own art names are untouched.
    expect(resourceLooks(db, 'RESOURCE_HORSE').length).toBeGreaterThan(0);
    expect(rows(db, "SELECT COUNT(*) n FROM ArtDefine_Landmarks WHERE ResourceType='ART_DEF_RESOURCE_WHEAT'")[0]!.n).toBe(9);
  } finally {
    db.close();
  }
});
it('names a resource\'s other looks _ALT, whatever place they are for: Oil\'s are in water, not marsh (real database)', () => {
  const db = realDb(/^(Resources|ArtDefine_.*)$/);
  try {
    expect(resourceLooks(db, 'RESOURCE_OIL').map((l) => l.tag)).toEqual(['ART_DEF_RESOURCE_OIL', 'ART_DEF_RESOURCE_OIL_HEAVY', 'ART_DEF_RESOURCE_OIL_WATER', 'ART_DEF_RESOURCE_OIL_HEAVY_WATER']);
    db.exec(modelSql('resource','RESOURCE_OIL','Oil.fxsxml','MY_MOD').join('\n'));
    const tags = resourceLooks(db, 'RESOURCE_OIL').map((l) => String(l.tag));
    expect(tags).toEqual(['', '_HEAVY', '_ALT', '_HEAVY_ALT'].map((s) => modelTag('MY_MOD', 'RESOURCE_OIL') + s));
    expect(tags.some((t) => /MARSH|WATER/.test(t))).toBe(false);
  } finally {
    db.close();
  }
});
it('offers a model only for the features the game draws with landmark rows (the export), and says why for the rest', () => {
  const db = realDb(/^(Features|ArtDefine_Landmarks)$/);
  try {
    const drawn = rows(db, "SELECT Type FROM Features f WHERE EXISTS (SELECT 1 FROM ArtDefine_Landmarks l WHERE l.ResourceType = f.ArtDefineTag)").map((r) => String(r.Type));
    expect([...FEATURES_WITH_MODELS].sort()).toEqual(drawn.sort());
  } finally {
    db.close();
  }
  const change = (type: string) => { const t = newTweak(type); t.area = 'feature'; t.row = { existing: type }; return t; };
  expect(supportsPurpose(change('FEATURE_FOREST'), 'model')).toBe(false);
  expect(supportsPurpose(change('FEATURE_MARSH'), 'model')).toBe(false);
  expect(supportsPurpose(change('FEATURE_KILIMANJARO'), 'model')).toBe(true);
  expect(supportsPurpose(change('FEATURE_OASIS'), 'model')).toBe(true);
});
it('a building art definition is offered with a warning, and the export says so', () => {
  const b = newTweak('Uffizi'); b.area = 'building'; b.row = { existing: 'BUILDING_UFFIZI' };
  const p = project([{ purpose: 'building', target: b.id, name: 'Uffizi_Art.xml', sourceAssetId: 'art', tag: 'ART_DEF_MY_UFFIZI' }]);
  p.components.push(b);
  const plan = planPack(p);
  expect(packErrors(plan)).toEqual([]);
  expect(packWarnings(plan)).toEqual([`Uffizi_Art.xml: ${BUILDING_ART_WHY}`]);
  expect(BUILDING_ART_WHY).toMatch(/^This may not work/);
  // The export sets the building's art name to this file's (UPDATE Buildings SET ArtDefineTag), so it may show nothing.
  expect(BUILDING_ART_WHY).toMatch(/may show no model at all, or its old one/);
  expect(plan.text.find(t => t.path.endsWith('MediaAndMaps.sql'))?.content ?? '').toMatch(/UPDATE Buildings SET ArtDefineTag=/);
});
it('builds a text icon and registers its first glyph on an existing resource', () => {
  const item = newTweak('Iron');
  item.area = 'resource';
  item.row = {existing:'RESOURCE_IRON'};
  const p = project([{purpose:'glyph',target:item.id,name:'Iron.png',sourceAssetId:'iron'}]);
  p.components.push(item);
  const png = PNG.sync.write(new PNG({width:32,height:32}));
  const result = buildMod(p,() => png);
  const image = result.files.find(f => f.path.endsWith('.dds'))!;
  expect(Buffer.from(image.content).readUInt32LE(16)).toBe(22);
  const glyphs = result.files.find(f => f.path.endsWith('.ggxml'))!;
  expect(glyphs.importIntoVFS).toBe(true);
  expect(xmlShape(String(glyphs.content))).toEqual(GAME_GGXML_SHAPE);
  expect(String(glyphs.content)).toContain(`src="FC_AB12CD34_Font_RESOURCE_IRON.dds"`);
  const db = realDb(/^(Resources|IconFontMapping|IconFontTextures)$/);
  db.exec(String(result.files.find(f => f.path.endsWith('MediaAndMaps.sql'))!.content));
  expect(rows(db,"SELECT IconString FROM Resources WHERE Type='RESOURCE_IRON'")[0]!.IconString).toBe(`[ICON_AB12CD34_RESOURCE_IRON]`);
  db.close();
});
it('a text icon file and a change that holds the same resource\'s text icon: the file wins, with a warning saying so', () => {
  // No box shows a resource's or a religion's IconString (tableFields resources.ts, religions.ts), so a beginner could
  // not clear it: the export goes on, the file's icon replaces it, and the warning says what was replaced.
  const item = newTweak('Iron');
  item.area = 'resource';
  item.row = {existing:'RESOURCE_IRON'};
  item.columns = { IconString: '[ICON_RES_HORSE]' };
  const p = project([{purpose:'glyph',target:item.id,name:'Iron.png',sourceAssetId:'iron'}]);
  p.components.push(item);
  const plan = planPack(p);
  expect(packErrors(plan)).toEqual([]);
  expect(packWarnings(plan)).toEqual([expect.stringMatching(/^Iron\.png: “Iron” also has a small icon in text of its own.*\(Modders: IconString \[ICON_RES_HORSE\]\)\. This file’s icon is used instead/)]);
  expect(plan.text.find(t => t.path.endsWith('MediaAndMaps.sql'))!.content).toMatch(/UPDATE Resources SET IconString='\[ICON_\w+_RESOURCE_IRON\]' WHERE Type='RESOURCE_IRON';/);
  // Another change of the same resource is checked too.
  const other = newTweak('Iron again');
  other.area = 'resource';
  other.row = {existing:'RESOURCE_IRON'};
  item.columns = {};
  other.columns = { IconString: '[ICON_RES_HORSE]' };
  p.components.push(other);
  expect(packWarnings(planPack(p))).toEqual([expect.stringContaining('“Iron again” also has a small icon in text')]);
  other.columns = {};
  expect(packWarnings(planPack(p))).toEqual([]);
});
it('rejects an invalid saved table identifier before loading', () => {
  const p = project([]);
  (p.pack as unknown as { rows: unknown[] }).rows = [{table:'Units; DROP TABLE Units',values:{}}];
  expect(() => loadProject(p)).toThrow('something under Maps and media cannot be read');
});
it('checks paths, file kinds and broken target links', () => {
  expect(() => checkSource('../art.xml',Buffer.from('<a/>'))).toThrow();
  expect(() => checkSource('art.dll',Buffer.from('abc'))).toThrow();
  expect(() => checkSource('art.dds',Buffer.from('abc'))).toThrow();
  expect(() => checkSource('A.lua',new Uint8Array([0]))).toThrow('Choose a plain text script.');
  const p = project([{purpose:'scene',name:'Hello.xml',sourceAssetId:'file',target:'missing'}]);
  expect(packErrors(planPack(p)).join(' ')).toContain('Choose the item that uses this file');
});

it('flags missing model companions and recognises a supplied texture regardless of case', () => {
  const p = project([{purpose:'support',name:'Land.fxsxml',target:'',sourceAssetId:'model',references:['Land.dds']}]);
  expect(packWarnings(planPack(p)).join('')).toContain('Land.dds');
  p.pack!.files.push({purpose:'support',name:'land.dds',target:'',sourceAssetId:'texture'});
  expect(packWarnings(planPack(p))).toEqual([]);
});

it('turns an earlier direct update into a change, and leaves an insert and a removal out with a notice', () => {
  const edits = [
    { table: 'Units', values: { Type: 'UNIT_EXTRA' } },
    { table: 'Units', match: { Type: 'UNIT_SCOUT' }, values: { Combat: '9' } },
    { table: 'Units', match: { Type: 'UNIT_WARRIOR' }, values: {}, remove: true },
  ];
  const original = project([]);
  (original.pack as unknown as { rows: unknown[] }).rows = edits;
  const changed: string[] = [];
  const p = loadProject(JSON.parse(JSON.stringify(original)), [], changed);
  expect(p.pack).toEqual({ files: [] });
  expect(p.components).toMatchObject([{ area: 'unit', row: { existing: 'UNIT_SCOUT' }, columns: { Combat: 9 } }]);
  expect(changed).toEqual([
    expect.stringContaining('was left out: it is not about one single thing of the game'),
    expect.stringContaining('in Your mod (Modders:'),
    expect.stringContaining('was left out: it takes something out of the game, which a change cannot do'),
  ]);
  expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
});

it('Scout keeps its one writer when an earlier direct edit competes with a change: the edit is left out, said', () => {
  const p = project([]);
  const scout = newTweak('Stronger Scout');
  scout.area = 'unit';
  scout.row = { existing: 'UNIT_SCOUT' };
  scout.columns = { Combat: 12 };
  p.components.push(scout);
  (p.pack as unknown as { rows: unknown[] }).rows = [{ table: 'Units', match: { Type: 'UNIT_SCOUT' }, values: { Combat: '9' } }];
  const changed: string[] = [];
  const loaded = loadProject(JSON.parse(JSON.stringify(p)), [], changed);
  expect(changed).toEqual([expect.stringContaining('a change in Your mod already sets it')]);
  const result = buildMod(loaded, () => Buffer.alloc(0));
  const db = realDb(/^Units$/);
  try {
    for (const file of result.files) if (file.updateDatabase) db.exec(String(file.content));
    expect(rows(db, "SELECT Combat FROM Units WHERE Type='UNIT_SCOUT'")[0]!.Combat).toBe(12);
  } finally {
    db.close();
  }
});

/** Each element in order with its attribute names: the structure a .ggxml reader walks. */
function xmlShape(xml: string): string[] {
  return [...xml.replace(/<\?xml[^>]*\?>/,'').matchAll(/<(\/?)([A-Za-z]+)([^>]*?)\/?>/g)]
    .map(([, close, tag, attrs]) => close ? '/' + tag : [tag!, ...[...attrs!.matchAll(/([A-Za-z]+)=/g)].map(m => m[1])].join(' '));
}
/** The structure of the game's FontIcons_Expansion2.ggxml with one glyph (the game's file repeats `glyph` 121 times, though its `count` says 79). */
const GAME_GGXML_SHAPE = ['glyphgen','textures width height','texture name src allowcolor alloweffects inuse','/textures',
  'styles count','style name','layers count','layer tex','/layers','/style','/styles',
  'glyphs fudgeadv ascadj spacing count height ascent descent','glyph ch u v width height a b c originx originy','/glyphs','/glyphgen'];
/** The installed game's file: CIV5_GAME_DIR names the Civ V folder. */
const GAME_DIR = process.env.CIV5_GAME_DIR ?? '';
const FONT_ICONS = `${GAME_DIR}/Assets/DLC/Expansion2/UI/Fonts/Font Icons/FontIcons_Expansion2.ggxml`;
it('writes a font-icon file shaped like the game\'s own', () => {
  const ours = fontIconGgxml('Font_X.dds');
  expect(xmlShape(ours)).toEqual(GAME_GGXML_SHAPE);
  const glyph = /<glyph (.*?) \/>/.exec(ours)![1]!;
  expect(glyph).toBe('ch="1" u="0" v="0" width="22" height="22" a="0" b="22" c="0" originx="0" originy="22"');
});
it.skipIf(!GAME_DIR || !existsSync(FONT_ICONS))('the recorded font-icon shape is the installed game file\'s, its glyphs folded to one', () => {
  const game = xmlShape(readFileSync(FONT_ICONS,'latin1'));
  const glyph = 'glyph ch u v width height a b c originx originy';
  expect(game.filter(e => e === glyph).length).toBe(121);
  expect(game.filter((e,i) => e !== glyph || game[i - 1] !== glyph)).toEqual(GAME_GGXML_SHAPE);
  // Every glyph in the game's sheet has the values our one glyph uses, apart from its place on the sheet.
  const text = readFileSync(FONT_ICONS,'latin1');
  for (const g of text.matchAll(/<glyph ch="\d+" u="\d+" v="\d+" (.*?) \/>/g)) expect(g[1]).toBe('width="22" height="22" a="0" b="22" c="0" originx="0" originy="22"');
});

it('a script damaged or cut short in the project folder since it was read is exported with a warning', () => {
  const good = 'function GetMapScriptInfo()\n  return { Name = "Banks", CustomOptions = { { Name = "Size", Values = { "Small", "Large" }, DefaultValue = 1 } } }\nend\nfunction GeneratePlotTypes()\n  for i = 1, 3 do print(i) end\nend\n';
  const file: PackFile = { purpose: 'map', map: { ...newMapPack('Banks.lua'), name: 'Banks' }, name: 'Banks.lua', sourceAssetId: 'banks', target: '', ...readFromSource('Banks.lua', good) };
  const warnings = (text: string) => buildMod(project([file]), () => Buffer.from(text)).warnings.filter((w) => w.field === 'file:Banks.lua');
  const now = (text: string) => warnings(text).map((w) => w.message);
  expect(warnings(good)).toEqual([]);
  // Saved again with a byte order mark: the same words, no damage.
  expect(warnings('\ufeff' + good)).toEqual([]);
  // Cut inside the setup information, and after it, inside a later function.
  for (const at of [50, good.indexOf('print')]) expect(now(good.slice(0, at)), String(at)).toEqual([expect.stringMatching(/^Banks\.lua may not work in the game: it opens a part it never closes.*Maps and media/)]);
  // Closed, but another script: what it tells setup is gone, or differs.
  for (const other of ['', '-- nothing', good.replace('"Large"', '"Huge"')]) expect(now(other || ' '), other).toEqual([expect.stringMatching(/no longer the script 5CAM read/)]);
  expect(warnings(good.slice(0, 50))[0]).toMatchObject({ severity: 'warning', page: 'page:media' });
});
