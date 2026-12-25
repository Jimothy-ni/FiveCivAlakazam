/**
 * The Culture Overview's slot pictures, the eras of artifacts and
 * works changed into one. The game's code behind each: docs/reference/game-code/religions-great-works-routes.md,
 * "More on religions and Great Works".
 */
import { decodeDds } from '../src/core/art/ddsCompressed';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { newBuilding, newGreatWork, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { buildMod } from '../src/core/build';
import { COMPONENT_DEFS } from '../src/core/registry';
import { DIG_SITE_KINDS } from '../src/core/schema/greatWorks';
import { childTableSpec } from '../src/core/schema/childTables';
import { withText, type GreatWorkComponent, type ModComponent, type ModProject, type TweakComponent } from '../src/core/types';
import { markedProject } from './support/ownFiles';

const projectOf = (...cs: ModComponent[]): ModProject => {
  const p = markedProject('GW', 'T');
  p.components.push(...cs);
  return p;
};
const work = (name: string, columns: GreatWorkComponent['columns'] = {}, quote?: string) => {
  const w = newGreatWork(name);
  w.columns = { ...w.columns, ...columns };
  if (quote) w.texts = withText(w.texts, 'Quote', quote);
  return w;
};
const change = (area: 'unit' | 'building' | 'technology' | 'defines', row: string, fill: (t: TweakComponent) => void): TweakComponent => {
  const t = newTweak(`${row} changes`);
  t.area = area;
  t.row = { existing: row };
  fill(t);
  return t;
};
const issues = (p: ModProject, c: ModComponent) => validateProject(p).filter((i) => i.componentId === c.id);
const details = (p: ModProject, c: ModComponent) => generateMod(p).explain.find((e) => e.componentId === c.id)!.details.join(' ');

describe('the Culture Overview’s slot pictures', () => {
  it('a change to the Museum with 3 slots, or the Amphitheater with 2, is refused with Go to', () => {
    for (const [row, n, limit] of [['BUILDING_MUSEUM', 3, 2], ['BUILDING_AMPHITHEATER', 2, 1]] as const) {
      const t = change('building', row, (x) => (x.columns = { GreatWorkCount: n }));
      const e = issues(projectOf(t), t).filter((i) => i.severity === 'error' && i.field === 'GreatWorkCount');
      expect(e.map((i) => i.message).join(), row).toMatch(new RegExp(`the Culture Overview draws ${limit} for this building`));
    }
  });

  it('a new national wonder with slots is said to be missing from the Culture Overview; a world wonder is not', () => {
    const nat = newBuilding('Saga Hall');
    nat.ext.availability = { mode: 'national' };
    nat.columns = { GreatWorkSlotType: 'GREAT_WORK_SLOT_LITERATURE', GreatWorkCount: 2 };
    expect(issues(projectOf(nat), nat).find((i) => i.field === 'GreatWorkCount' && i.severity === 'warning')?.message).toMatch(/Culture Overview, where players move works between buildings by hand, lists only world wonders/);
    const wonder = newBuilding('Saga Spire');
    wonder.ext.availability = { mode: 'wonder' };
    wonder.columns = { GreatWorkSlotType: 'GREAT_WORK_SLOT_LITERATURE', GreatWorkCount: 2 };
    expect(issues(projectOf(wonder), wonder).filter((i) => /Culture Overview/.test(i.message))).toEqual([]);
  });
});

describe('artifact eras', () => {
  it('a later era names the technology that reveals dig sites, as this mod leaves it', () => {
    const late = work('Late', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_RAZED_CITY', EraType: 'ERA_POSTMODERN' });
    const msg = issues(projectOf(late), late).find((i) => i.field === 'EraType')!;
    expect(msg.severity).toBe('warning');
    expect(msg.message).toMatch(/only appear in a game started in a later era. The map stops recording what happened on it once someone learns Archaeology \(Industrial era\)/);
    // The preview says the same, not "may give it".
    expect(details(projectOf(late), late)).toMatch(/Found by archaeologists, but dig sites of the Atomic era only appear in a game started in a later era/);
  });

  it('a no-era artifact is warned when an Industrial one of the same dig site takes that era over', () => {
    const general = work('General', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_ANCIENT_RUIN' });
    const industrial = work('Rails', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_ANCIENT_RUIN', EraType: 'ERA_INDUSTRIAL' });
    const p = projectOf(general, industrial);
    expect(issues(p, general).find((i) => i.field === 'EraType')?.message).toMatch(/“Rails” of this mod is made for the Industrial era, so this one is not found there.*clear the era of the other one/);
    expect(issues(p, industrial).filter((i) => i.field === 'EraType')).toEqual([]);
  });

  it('ruins and camps are invented equally often; camps also come from cleared camps', () => {
    const hint = (t: string) => DIG_SITE_KINDS.find((d) => d.type === t)!.hint;
    expect(hint('ARTIFACT_ANCIENT_RUIN')).toMatch(/as often as barbarian camps/);
    expect(hint('ARTIFACT_BARBARIAN_CAMP')).toMatch(/cleared, or a site the game invents \(as often as ruins\)/);
    expect(DIG_SITE_KINDS.map((d) => d.hint).join()).not.toMatch(/commonest/);
  });
});

describe('words', () => {
  it('culture and tourism follow the mod’s global rules, else are said to be the default', () => {
    const w = work('Saga', {}, 'Words.');
    expect(details(projectOf(w), w)).toMatch(/it gives 2 culture and 2 tourism in the city that holds it, by default, before policies and themes/);
    const rules = change('defines', '', (t) => (t.columns = { BASE_CULTURE_PER_GREAT_WORK: 5 }));
    expect(details(projectOf(w, rules), w)).toMatch(/it gives 5 culture and 2 tourism in the city that holds it \(this mod’s game rules\)/);
  });

  it('a building with no slot of the work’s kind is not said to place it', () => {
    const song = work('Song', { GreatWorkClassType: 'GREAT_WORK_MUSIC' });
    const hall = newBuilding('Hall');
    hall.columns = { FreeGreatWork: 'GREAT_WORK_SONG' };
    const d = details(projectOf(song, hall), song);
    expect(d).toMatch(/Given free with “Hall”, which cannot hold it: there is no slot of its kind there/);
    expect(d).not.toMatch(/in the building’s first slot/);
  });

  it('a no-era artifact’s preview has no stray colon', () => {
    const w = work('Shard', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_ANCIENT_RUIN' });
    expect(details(projectOf(w), w)).toMatch(/from the era: none, so it can be found from any era the game has no such find for \(the Industrial era and later\)\./);
  });

  it('the Add menu and the names hint include paintings', () => {
    expect(COMPONENT_DEFS.greatWork.addLabel).toMatch(/painting/);
    expect(COMPONENT_DEFS.greatWork.description).toMatch(/painting/);
    expect(childTableSpec('Unit_UniqueNames')!.hint).toMatch(/book, painting or piece of music/);
  });
});

describe('a carried work switched to an artifact', () => {
  it('is a warning on the work and on the name, and the preview does not say the name makes it', () => {
    const w = work('Saga', { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_ANCIENT_RUIN' });
    const t = change('unit', 'UNIT_WRITER', (x) => (x.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Bede', GreatWorkType: 'GREAT_WORK_SAGA' }] } }));
    const p = projectOf(w, t);
    expect(issues(p, w).find((i) => i.field === 'carriedBy')?.message).toMatch(/“Bede” on UNIT_WRITER changes still carries it, but it is an artifact, which no Great Person of the game makes/);
    expect(issues(p, t).filter((i) => i.severity === 'error')).toEqual([]);
    const d = details(p, w);
    expect(d).toMatch(/The name “Bede” \((UNIT_WRITER|Great Writer) changes\) still carries it, but it is an artifact, which no Great Person of the game makes/);
    expect(d).not.toMatch(/a Great Person with that name makes it/);
  });
});

describe('a painting’s picture', () => {
  const build = (w: number, h: number) => {
    const png = new PNG({ width: w, height: h });
    png.data.fill(200);
    const g = work('Fen', { GreatWorkClassType: 'GREAT_WORK_ART' });
    g.assets = { image: 'img1' };
    const t = change('unit', 'UNIT_ARTIST', (x) => (x.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Hild', GreatWorkType: 'GREAT_WORK_FEN' }] } }));
    const p = projectOf(g, t);
    p.assets.push({ id: 'img1', fileName: 'img1.png', originalName: 'fen.png', width: w, height: h });
    return { p, g, built: buildMod(p, () => PNG.sync.write(png)) };
  };

  it('is made straight at its size: no Dawn of Man warning, no black bar', () => {
    for (const [w, h] of [[301, 401], [1000, 800], [3000, 1000]] as const) {
      const { built } = build(w, h);
      expect(built.warnings.map((x) => x.message).join(), `${w}x${h}`).not.toMatch(/Dawn of Man|letterboxed/);
      const dds = built.files.find((f) => f.path === 'Art/FC_AB12CD34_GreatWork_Fen.dds')!.content as Uint8Array;
      // Every corner is the picture's grey (within the compression's one step): no black bar.
      const img = decodeDds(dds);
      const px = (x: number, y: number) => img.data[(y * img.width + x) * 4]!;
      for (const v of [px(0, 0), px(0, img.height - 1), px(img.width - 1, 0), px(img.width - 1, img.height - 1)]) expect(Math.abs(v - 200), `${w}x${h}`).toBeLessThanOrEqual(2);
    }
  });

  it('a picture lower than 576 is warned in the editor, with Go to on the picker', () => {
    const g = work('Small', { GreatWorkClassType: 'GREAT_WORK_ART' });
    g.assets = { image: 'img1' };
    const p = projectOf(g);
    p.assets.push({ id: 'img1', fileName: 'img1.png', originalName: 's.png', width: 300, height: 400 });
    expect(issues(p, g).find((i) => i.field === 'assets.image' && i.severity === 'warning')?.message).toMatch(/its picture is 300 by 400, smaller than the 432 by 576 it is made at/);
  });
});
