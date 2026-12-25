/**
 * A new kind of item, the Great Work (table GreatWorks), names each with a Great Work on the
 * game's own Great Writer, Artist and Musician, the building's cap of four Great Work slots, and four tables left out
 * with their reasons. What the game's code does with each is in docs/reference/game-code/religions-great-works-routes.md.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newGreatWork, newTweak, newUnit } from '../src/core/factory';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { loadProject } from '../src/core/migrate';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { areaSpec } from '../src/core/schema/areas';
import { allSettings } from '../src/core/settings';
import { componentMethodsUsed } from '../src/core/methodCatalog';
import { OFFERED_GREAT_WORK_KINDS, paintingSize } from '../src/core/schema/greatWorks';
import { GREAT_WORK_KIND_CHOICES } from '../src/core/schema/tableFields/greatWorks';
import { childTableSpec } from '../src/core/schema/childTables';
import { CURRENT_FORMAT_VERSION, withText, type GreatWorkComponent, type ModComponent, type ModProject, type TweakComponent } from '../src/core/types';
import { markedProject } from './support/ownFiles';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = markedProject('Great Works', 'Test');
  p.components.push(...components);
  return p;
};
const issuesOf = (p: ModProject, c: ModComponent) => validateProject(p).filter((i) => i.componentId === c.id);
const work = (name: string, columns: GreatWorkComponent['columns'] = {}, quote?: string): GreatWorkComponent => {
  const w = newGreatWork(name);
  w.columns = { ...w.columns, ...columns };
  if (quote) w.texts = withText(w.texts, 'Quote', quote);
  return w;
};
const writerChange = (rows: Record<string, string>[], unit = 'UNIT_WRITER'): TweakComponent => {
  const t = newTweak(`${unit} changes`);
  t.row = { existing: unit };
  t.lists = { Unit_UniqueNames: { added: rows } };
  return t;
};
/** The one Great Work file of a project holding one Great Work. */
const fileOf = (p: ModProject) => generateMod(p).files.find((f) => f.path.startsWith('XML/GreatWork_'))?.content ?? '';
const explainOf = (p: ModProject, c: ModComponent) => generateMod(p).explain.find((e) => e.componentId === c.id)!;

describe('the Great Work kind', () => {
  it('is a new kind with its own editor, no change area, and a fresh row of GreatWorks', () => {
    expect(COMPONENT_KINDS).toContain('greatWork');
    expect(COMPONENT_DEFS.greatWork.label).toBe('Great Work');
    // The game's own works are never renamed or removed (religions-great-works-routes.md W2): no change area.
    expect(TWEAK_TARGETS.some((t) => (t.target as string) === 'greatWork')).toBe(false);
    const spec = areaSpec('greatWork', 'new');
    expect(spec.table).toBe('GreatWorks');
    expect(spec.columns).toEqual(['GreatWorkClassType', 'ArtifactClassType', 'EraType', 'ArchaeologyOnly']);
    expect(spec.texts.map((t) => t.column)).toEqual(['Quote']);
    expect(spec.assets).toEqual([{ place: 'image', column: 'Image', onlyWhen: { column: 'GreatWorkClassType', values: ['GREAT_WORK_LITERATURE', 'GREAT_WORK_MUSIC', 'GREAT_WORK_ART'] } }]);
    const w = newGreatWork();
    expect(w.row).toEqual({ new: null });
    // "What kind" first: it starts as a writing, which needs no picture.
    expect(w.columns).toEqual({ GreatWorkClassType: 'GREAT_WORK_LITERATURE' });
  });

  it('offers writing, music, artifact and painting', () => {
    expect(OFFERED_GREAT_WORK_KINDS.map((k) => k.type)).toEqual(['GREAT_WORK_LITERATURE', 'GREAT_WORK_MUSIC', 'GREAT_WORK_ARTIFACT', 'GREAT_WORK_ART']);
    expect((GREAT_WORK_KIND_CHOICES.options ?? []).map((o) => o.value)).toContain('GREAT_WORK_ART');
  });

  it('is in the settings index, with every box keyed, and in the method catalogue', () => {
    const own = allSettings().filter((s) => s.owner === 'greatWork');
    expect(own.map((s) => s.id).sort()).toEqual(
      ['greatWork/GreatWorks.ArchaeologyOnly', 'greatWork/GreatWorks.ArtifactClassType', 'greatWork/GreatWorks.Audio', 'greatWork/GreatWorks.Description', 'greatWork/GreatWorks.EraType', 'greatWork/GreatWorks.GreatWorkClassType', 'greatWork/GreatWorks.Image', 'greatWork/GreatWorks.Quote'].sort()
    );
    const w = work('Saga', {}, 'A line.');
    expect(componentMethodsUsed(w).map((m) => m.id)).toEqual(expect.arrayContaining(['greatwork.new_work', 'greatwork.kind_and_find', 'words.great_work']));
  });
});

describe('what a Great Work writes', () => {
  it('a writing: the writers’ background, its words, no sound; found only by archaeologists when set', () => {
    const w = work('Saga of the Fens', { ArchaeologyOnly: 1 }, 'The water rose.');
    const p = projectOf(w);
    const xml = fileOf(p);
    expect(xml).toMatch(/<Type>GREAT_WORK_SAGA_OF_THE_FENS<\/Type>/);
    expect(xml).toMatch(/<GreatWorkClassType>GREAT_WORK_LITERATURE<\/GreatWorkClassType>/);
    expect(xml).toMatch(/<Image>GreatWriter_Background\.dds<\/Image>/);
    expect(xml).toMatch(/<Quote>TXT_KEY_GREAT_WORK_SAGA_OF_THE_FENS_QUOTE<\/Quote>/);
    expect(xml).toMatch(/<ArchaeologyOnly>true<\/ArchaeologyOnly>/);
    expect(xml).not.toMatch(/Audio|ArtifactClassType|EraType/);
    const d = explainOf(p, w).details;
    expect(d.join(' ')).toMatch(/Found only by archaeologists: yes\. It is hidden at a dig site, at most once in a game/);
    expect(issuesOf(p, w).filter((i) => i.field === 'carriedBy')).toEqual([]);
  });

  it('a writing a Great Writer makes is silent too, unlike the game’s own books (their readings); a written find is not said to be', () => {
    const carried = work('Saga', {}, 'Words.');
    expect(explainOf(projectOf(carried), carried).details.join(' ')).toMatch(/Silent when opened: the game plays a recording for each of its own books/);
    const found = work('Scroll', { ArchaeologyOnly: 1 }, 'Words.');
    expect(explainOf(projectOf(found), found).details.join(' ')).not.toMatch(/Silent/);
  });

  it('music: the musicians’ background, and said to be silent', () => {
    const w = work('Reed Song', { GreatWorkClassType: 'GREAT_WORK_MUSIC' });
    const p = projectOf(w);
    expect(fileOf(p)).toMatch(/<Image>GreatMusician_Background\.dds<\/Image>/);
    expect(explainOf(p, w).details.join(' ')).toMatch(/Silent when opened: .*yours has none/);
  });

  it('an artifact: its dig site and era, no picture; a box its kind never reads is not written', () => {
    const w = work('Rifle Shard', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_BATTLE_RANGED', EraType: 'ERA_INDUSTRIAL' });
    const p = projectOf(w);
    const xml = fileOf(p);
    expect(xml).toMatch(/<ArtifactClassType>ARTIFACT_BATTLE_RANGED<\/ArtifactClassType>/);
    expect(xml).toMatch(/<EraType>ERA_INDUSTRIAL<\/EraType>/);
    expect(xml).not.toMatch(/<Image>/);
    expect(explainOf(p, w).details.join(' ')).toMatch(/Dug up at: a battle with ranged attacks; from the era: Industrial/);
    expect(issuesOf(p, w)).toEqual([]);
    const writing = work('Odd Saga', { ArtifactClassType: 'ARTIFACT_RAZED_CITY', EraType: 'ERA_ANCIENT', ArchaeologyOnly: 1 }, 'Words.');
    expect(fileOf(projectOf(writing))).not.toMatch(/ArtifactClassType|EraType/);
  });
});

describe('a painting', () => {
  const painting = (withPicture: boolean, w = 1200, h = 1600) => {
    const g = work('Fen at Dusk', { GreatWorkClassType: 'GREAT_WORK_ART' });
    const p = projectOf(g);
    if (withPicture) {
      g.assets = { image: 'img1' };
      p.assets.push({ id: 'img1', fileName: 'img1.png', originalName: 'fen.png', width: w, height: h });
    }
    return { g, p };
  };

  it('writes its own picture at the game’s paintings’ height, its shape kept, and the game’s one painting sound', () => {
    const { g, p } = painting(true);
    const gen = generateMod(p);
    expect(gen.imageJobs).toEqual([{ kind: 'painting', fit: 'fit', assetId: 'img1', fileName: 'FC_AB12CD34_GreatWork_Fen_At_Dusk.dds', width: 432, height: 576, componentId: g.id }]);
    const xml = fileOf(p);
    expect(xml).toMatch(/<Image>FC_AB12CD34_GreatWork_Fen_At_Dusk\.dds<\/Image>/);
    expect(xml).toMatch(/<Audio>AS2D_GREAT_ARTIST_ARTWORK<\/Audio>/);
    expect(issuesOf(p, g).filter((i) => i.severity === 'error')).toEqual([]);
    expect(componentMethodsUsed(g).map((m) => m.id)).toContain('greatwork.picture');
  });

  it('576 high as most game paintings, a wide one at most 976 wide, both sides multiples of 4', () => {
    expect(paintingSize(3000, 1000)).toEqual({ width: 976, height: 324 });
    expect(paintingSize(800, 576)).toEqual({ width: 800, height: 576 });
    // An odd shape rounds to multiples of 4 (block compression needs them).
    for (const [w, h] of [[301, 401], [1001, 799], [5000, 7], [7, 5000]] as const) {
      const s = paintingSize(w, h);
      expect([s.width % 4, s.height % 4, s.width <= 976, s.height <= 576], `${w}x${h}`).toEqual([0, 0, true, true]);
    }
  });

  it('needs a picture, with Go to on the picker; an artifact’s is not written and said so', () => {
    const { g, p } = painting(false);
    expect(issuesOf(p, g).filter((i) => i.field === 'assets.image').map((i) => i.severity)).toEqual(['error']);
    const w = work('Saga', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_RAZED_CITY' });
    w.assets = { image: 'img1' };
    const q = projectOf(w);
    q.assets.push({ id: 'img1', fileName: 'img1.png', originalName: 'x.png', width: 10, height: 10 });
    expect(issuesOf(q, w).filter((i) => i.field === 'assets.image').map((i) => i.severity)).toEqual(['warning']);
    expect(generateMod(q).imageJobs).toEqual([]);
  });

  it('a writing or a piece of music may have a picture of its own, and shows the game’s background without one', () => {
    for (const [kind, background] of [['GREAT_WORK_LITERATURE', 'GreatWriter_Background.dds'], ['GREAT_WORK_MUSIC', 'GreatMusician_Background.dds']] as const) {
      const w = work('Saga', { GreatWorkClassType: kind }, 'Words.');
      const q = projectOf(w);
      expect(fileOf(q)).toContain(`<Image>${background}</Image>`);
      expect(issuesOf(q, w).filter((i) => i.field === 'assets.image')).toEqual([]);
      w.assets = { image: 'img1' };
      q.assets.push({ id: 'img1', fileName: 'img1.png', originalName: 'x.png', width: 1200, height: 1600 });
      expect(fileOf(q)).toContain('<Image>FC_AB12CD34_GreatWork_Saga.dds</Image>');
      expect(generateMod(q).imageJobs).toMatchObject([{ kind: 'painting', fileName: 'FC_AB12CD34_GreatWork_Saga.dds' }]);
      expect(issuesOf(q, w).filter((i) => i.field === 'assets.image')).toEqual([]);
    }
  });
});

describe('Great Work checks', () => {
  const fields = (w: GreatWorkComponent, ...others: ModComponent[]) => issuesOf(projectOf(w, ...others), w).map((i) => `${i.severity}:${i.field}`);

  it('needs a kind, and an artifact its dig site; no era is the game’s general finds, a later era than the Industrial has no dig sites', () => {
    expect(fields(work('Nothing', { GreatWorkClassType: null }))).toContain('error:GreatWorkClassType');
    const a = fields(work('Bare Find', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT' }));
    expect(a).toContain('error:ArtifactClassType');
    // The game's six "other era" artifacts have no era (GetArtifact falls back to them): allowed.
    expect(a).not.toContain('error:EraType');
    expect(a).not.toContain('warning:EraType');
    // Dig sites stop being recorded once anyone learns Archaeology (CvPlot.cpp 10484, CvTeam.cpp 5978).
    const modern = work('Modern Find', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_RAZED_CITY', EraType: 'ERA_MODERN' });
    // A later era's dig sites exist only in some games (a later start; CvGame.cpp 4885, 11330-11334): a warning naming the technology.
    expect(issuesOf(projectOf(modern), modern).find((i) => i.field === 'EraType')?.message).toMatch(/is the Modern era: dig sites of the Modern era only appear in a game started in a later era\. The map stops recording what happened on it once someone learns Archaeology \(Industrial era\)/);
    // A mod that moves "Places the dig sites" to Radio (Modern) has Modern dig sites: no warning.
    const radio = newTweak('Radio changes');
    radio.area = 'technology';
    radio.row = { existing: 'TECH_RADIO' };
    radio.columns = { TriggersArchaeologicalSites: 1 };
    expect(issuesOf(projectOf(modern, radio), modern).filter((i) => i.field === 'EraType')).toEqual([]);
    // The written kind of dig site is never searched (CvCultureClasses.cpp 5007-5017): refused.
    expect(fields(work('Scroll', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_WRITING', EraType: 'ERA_ANCIENT' }))).toContain('error:ArtifactClassType');
  });

  it('says what its kind never reads, and refuses "found only by archaeologists" on anything but a writing', () => {
    expect(fields(work('Odd Saga', { ArtifactClassType: 'ARTIFACT_RAZED_CITY', EraType: 'ERA_ANCIENT', ArchaeologyOnly: 1 }, 'Words.'))).toEqual(
      expect.arrayContaining(['warning:ArtifactClassType', 'warning:EraType'])
    );
    expect(fields(work('Buried Song', { GreatWorkClassType: 'GREAT_WORK_MUSIC', ArchaeologyOnly: 1 }))).toContain('error:ArchaeologyOnly');
    expect(fields(work('Talking Shard', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_RAZED_CITY', EraType: 'ERA_ANCIENT' }, 'Words.'))).toContain('warning:texts.Quote');
    expect(fields(work('Mute Saga', { ArchaeologyOnly: 1 }))).toContain('warning:texts.Quote');
  });

  it('warns when nothing makes it, until a name carries it or a building gives it', () => {
    const w = work('Saga', {}, 'Words.');
    const p = projectOf(w);
    const none = issuesOf(p, w).filter((i) => i.field === 'carriedBy');
    expect(none.map((i) => i.message)).toEqual([expect.stringMatching(/nothing in this mod makes it: no Great Writer’s name carries it .* never appears in a game/)]);
    expect(fields(w, writerChange([{ UniqueName: 'Aelfric', GreatWorkType: 'GREAT_WORK_SAGA' }]))).not.toContain('warning:carriedBy');
    const hall = newBuilding('Hall');
    hall.columns = { FreeGreatWork: 'GREAT_WORK_SAGA', GreatWorkSlotType: 'GREAT_WORK_SLOT_LITERATURE', GreatWorkCount: 1 };
    expect(fields(w, hall)).not.toContain('warning:carriedBy');
    // Found only by archaeologists and carried by a name: it could exist twice.
    const both = work('Saga', { ArchaeologyOnly: 1 }, 'Words.');
    expect(issuesOf(projectOf(both, writerChange([{ UniqueName: 'Aelfric', GreatWorkType: 'GREAT_WORK_SAGA' }])), both).find((i) => i.field === 'carriedBy')?.message).toMatch(/could exist twice/);
  });

  it('a work named like a kind or a slot of the game takes a name the game has', () => {
    // GREAT_WORK_ART is the class of paintings: one map of names for works, classes and slots (religions-great-works-routes.md W2).
    for (const name of ['Art', 'Slot Music']) {
      const w = work(name, {}, 'Words.');
      expect(issuesOf(projectOf(w), w).some((i) => /base game already uses/.test(i.message)), name).toBe(true);
    }
  });

  it('a work whose words would take the label of a game quote is refused (the text-key check covers every key)', () => {
    // TXT_KEY_GREAT_WORK_QUOTE_ODYSSEY is the Odyssey's own passage: a work named "Quote Odyssey" would take it.
    const w = work('Quote Odyssey', {}, 'Words.');
    expect(issuesOf(projectOf(w), w).some((i) => i.severity === 'error' && /the game already uses for words of its own \(Modders: TXT_KEY_GREAT_WORK_QUOTE_ODYSSEY/.test(i.message))).toBe(true);
  });

  it('this file format: no change of format of its own; an older file holding a Great Work is refused', () => {
    // Great Works came with format 10; format 11 (what players need) changed only the properties.
    // (Formats 15 and 16 changed other parts: a Great Work's shape is as format 10 left it.)
    expect(CURRENT_FORMAT_VERSION).toBe(16);
    const w = work('Saga', {}, 'Words.');
    const saved = JSON.parse(JSON.stringify(projectOf(w))) as ModProject;
    expect(loadProject(saved).components[0]).toEqual(w);
    // A format 10 file holding one: upgraded to the current format, the Great Work as it was.
    const ten = { ...saved, formatVersion: 10, properties: { ...Object.fromEntries(Object.entries(saved.properties).filter(([k]) => k !== 'packages')), requiresGodsAndKings: false, requiresBraveNewWorld: true } };
    const up = loadProject(ten as unknown as ModProject);
    expect(up.formatVersion).toBe(CURRENT_FORMAT_VERSION);
    expect(up.components[0]).toEqual(w);
    const old = { ...saved, formatVersion: 9, components: [{ id: 'x', kind: 'greatWork', name: 'Saga' }] };
    expect(() => loadProject(old as unknown as ModProject)).toThrow(/does not know its kind.*greatWork/);
  });
});

describe('names, each with a Great Work, on the game’s Great People', () => {
  const spec = childTableSpec('Unit_UniqueNames')!;
  const col = spec.columns.find((c) => c.column === 'GreatWorkType')!;

  it('the picker offers this mod’s writings and music, and says an added name joins a random draw', () => {
    expect(col.ref?.own).toEqual(['carriedWork']);
    expect(spec.hint).toMatch(/at random[^]* not sure to come up in a game/);
  });

  it('a name carrying this mod’s artifact, one found only by archaeologists, or of another kind, is warned', () => {
    const shard = work('Shard', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_RAZED_CITY', EraType: 'ERA_ANCIENT' });
    const hidden = work('Scroll', { ArchaeologyOnly: 1 }, 'Words.');
    const song = work('Song', { GreatWorkClassType: 'GREAT_WORK_MUSIC' });
    const writer = writerChange([
      { UniqueName: 'Ann', GreatWorkType: 'GREAT_WORK_SHARD' },
      { UniqueName: 'Bea', GreatWorkType: 'GREAT_WORK_SCROLL' },
      { UniqueName: 'Cal', GreatWorkType: 'GREAT_WORK_SONG' },
      { UniqueName: 'Dee', GreatWorkType: 'GREAT_WORK_FAUST' },
    ]);
    const found = issuesOf(projectOf(shard, hidden, song, writer), writer).filter((i) => i.field?.startsWith('Unit_UniqueNames'));
    const say = found.map((i) => `${i.severity}: ${i.message}`).join('\n');
    // Not an error: the game lets it (the slot follows the work), and what the Great Person's page shows is not known.
    expect(say).toMatch(/warning: .*“Shard” is an artifact, which archaeologists dig up and no Great Person of the game carries\. The game allows it/);
    expect(say).toMatch(/warning: .*“Scroll” is found only by archaeologists, and this name carries it too/);
    expect(say).toMatch(/warning: .*“Song” is a piece of music, carried by a Great Writer\. The game lets it/);
    // A game book on the Great Writer is what the game does: nothing to say.
    expect(say).not.toMatch(/Faust/);
  });

  it('a name carrying one of the game’s artifacts (a hand edit) is warned as this mod’s is, not refused', () => {
    const writer = writerChange([{ UniqueName: 'Eve', GreatWorkType: 'GREAT_WORK_ANCIENT_ERA_ANCIENT_RUIN' }]);
    expect(issuesOf(projectOf(writer), writer).some((i) => i.severity === 'warning' && /is an artifact, which archaeologists dig up/.test(i.message))).toBe(true);
  });

  it('a new Great Musician of this mod carrying this mod’s music is the kind the game makes', () => {
    const song = work('Song', { GreatWorkClassType: 'GREAT_WORK_MUSIC' });
    const piper = newUnit('Piper');
    piper.row = { new: 'UNIT_MUSICIAN' };
    piper.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Wulf', GreatWorkType: 'GREAT_WORK_SONG' }] } };
    const p = projectOf(song, piper);
    expect(issuesOf(p, piper).filter((i) => i.field?.startsWith('Unit_UniqueNames'))).toEqual([]);
    expect(issuesOf(p, song).filter((i) => i.field === 'carriedBy')).toEqual([]);
    expect(explainOf(p, song).details.join(' ')).toMatch(/Carried by the name “Wulf” \(Piper\): a Great Person with that name makes it\. The game picks each new Great Person’s name at random/);
  });
});

describe('a building’s Great Work slots: at most 4', () => {
  // CityView.lua 377-396 fills BuildingFilledGreatWorkSlot1..N, and CityView.xml 201-204 has four.
  it('a new building with 5 is refused, with Go to on the box and the reason', () => {
    const b = newBuilding('Big Gallery');
    b.columns = { GreatWorkSlotType: 'GREAT_WORK_SLOT_ART_ARTIFACT', GreatWorkCount: 5 };
    const errs = issuesOf(projectOf(b), b).filter((i) => i.field === 'GreatWorkCount' && i.severity === 'error');
    expect(errs).toHaveLength(1);
    expect(errs[0]!.message).toMatch(/must be a number from 0 to 4, but it is set to 5: the city screen draws only four Great Work slots/);
    b.columns = { ...b.columns, GreatWorkCount: 4 };
    expect(issuesOf(projectOf(b), b).filter((i) => i.field === 'GreatWorkCount' && i.severity === 'error')).toEqual([]);
  });

  it('a change to a game building with 5 is refused the same way', () => {
    const t = newTweak('Louvre changes');
    t.area = 'building';
    t.row = { existing: 'BUILDING_LOUVRE' };
    t.columns = { GreatWorkCount: 5 };
    expect(issuesOf(projectOf(t), t).filter((i) => i.field === 'GreatWorkCount').map((i) => i.severity)).toEqual(['error']);
  });
});

describe('a painting’s picture, exported', () => {
  it('is a DDS of one level, 576 high, its shape kept, imported into the game', async () => {
    const { PNG } = await import('pngjs');
    const { buildMod } = await import('../src/core/build');
    const png = new PNG({ width: 300, height: 400 });
    png.data.fill(180);
    for (let i = 3; i < png.data.length; i += 4) png.data[i] = 255; // opaque, as a painting is
    const g = work('Fen at Dusk', { GreatWorkClassType: 'GREAT_WORK_ART' });
    g.assets = { image: 'img1' };
    const p = projectOf(g, writerChange([{ UniqueName: 'Hild', GreatWorkType: 'GREAT_WORK_FEN_AT_DUSK' }], 'UNIT_ARTIST'));
    p.assets.push({ id: 'img1', fileName: 'img1.png', originalName: 'fen.png', width: 300, height: 400 });
    const built = buildMod(p, () => PNG.sync.write(png));
    const dds = built.files.find((f) => f.path === 'Art/FC_AB12CD34_GreatWork_Fen_At_Dusk.dds')!;
    expect(dds.importIntoVFS).toBe(true);
    const { readDdsHeader } = await import('../src/core/art/ddsCompressed');
    // Compressed by default, as 78 of the game's 79 packed paintings are (DXT1; one level).
    const h = readDdsHeader(dds.content as Uint8Array);
    expect([h.height, h.width]).toEqual([576, 432]);
    expect(h.fourCC).toBe('DXT1');
    // "Exact colours": the same picture as uncompressed 32-bit, like the 19 loose game paintings.
    p.properties.pictureFiles = 'exact';
    const exact = buildMod(p, () => PNG.sync.write(png)).files.find((f) => f.path === 'Art/FC_AB12CD34_GreatWork_Fen_At_Dusk.dds')!;
    const he = readDdsHeader(exact.content as Uint8Array);
    expect([he.height, he.width, he.fourCC]).toEqual([576, 432, '']);
  });
});
