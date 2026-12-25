/**
 * Every recording the mod registers keeps its own row in the game's list of sounds (Audio_Sounds.SoundID), whatever
 * the order of the files and wherever the recording comes from.
 */
import { packErrors } from './support/pack';
import { describe, expect, it } from 'vitest';
import { newCivilization, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { planPack } from '../src/core/packPlan';
import type { PackFile } from '../src/core/packFiles';
import { validateProject } from '../src/core/validate';
import { rows } from './support/civ5dbReal';
import { applyUpdateFiles, freshRealDb } from './support/civ5dbState';
import { namesEdit } from './support/lists';
import { markedProject } from './support/ownFiles';

function project(files: PackFile[]) {
  const p = markedProject('Sounds', 'A', { typePrefix: 'SI' });
  p.pack = { files };
  p.assets = files.map(({ sourceAssetId: id, name }) => ({ id, fileName: id + '.pack', originalName: name, width: 0, height: 0 }));
  return p;
}
const modelSound = (name: string, tag: string): PackFile => ({ purpose: 'unitSound', name, target: '', tag, sourceAssetId: name.replace(/\W/g, '') });

/** Each registered name with the file the game would play for it. */
function played(p: ReturnType<typeof project>) {
  const db = freshRealDb();
  try {
    const errors = applyUpdateFiles(db, generateMod(p).files.filter((f) => f.updateDatabase).map((f) => ({ path: f.path, content: f.content })));
    expect(errors).toEqual([]);
    return Object.fromEntries(rows(db, `SELECT ScriptID, FileName FROM (SELECT ScriptID, SoundID FROM Audio_2DSounds UNION ALL SELECT ScriptID, SoundID FROM Audio_3DSounds)
      JOIN Audio_Sounds USING (SoundID) ORDER BY ScriptID`).map((r) => [r.ScriptID, r.FileName]));
  } finally {
    db.close();
  }
}

describe('one recording for each name', () => {
  it('a 2D and a 3D sound of one name after AS2D_ or AS3D_, in either order', () => {
    const two = [modelSound('Flat.wav', 'AS2D_UNIT_PUFFIN_TEST'), modelSound('Space.wav', 'AS3D_UNIT_PUFFIN_TEST')];
    for (const files of [two, [...two].reverse()]) {
      const p = project(files);
      expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
      expect(played(p)).toEqual({ AS2D_UNIT_PUFFIN_TEST: 'FC_AB12CD34_FLAT', AS3D_UNIT_PUFFIN_TEST: 'FC_AB12CD34_SPACE' });
    }
  });

  it('a model’s sound never takes the row of a game sound of the other kind', () => {
    // AS3D_UNIT_WARRIOR_FORTIFY is the game's; AS2D_UNIT_WARRIOR_FORTIFY is not.
    const plan = planPack(project([modelSound('Mine.wav', 'AS2D_UNIT_WARRIOR_FORTIFY')]));
    expect(packErrors(plan)).toEqual([]);
    expect(plan.text[0]!.content).not.toContain("'SND_UNIT_WARRIOR_FORTIFY'");
  });

  it('a model’s sound and an item’s recording', () => {
    const p = project([modelSound('Dawn.wav', 'AS3D_AMBIENCE_LEADER_SI_KETO_AMBIENCE')]);
    const civ = newCivilization('Atlantis');
    civ.ext.leader.name = 'Keto';
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    civ.assets.leaderAmbience = 'wind';
    p.assets.push({ id: 'wind', fileName: 'wind.wav', originalName: 'Wind.wav', width: 0, height: 0, duration: 1 });
    p.components.push(civ);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    expect(played(p)).toMatchObject({ AS3D_AMBIENCE_LEADER_SI_KETO_AMBIENCE: 'FC_AB12CD34_DAWN', AS2D_AMBIENCE_LEADER_SI_KETO_AMBIENCE: 'FC_AB12CD34_AMBIENCE_LEADER_SI_KETO_AMBIENCE' });
  });

  it('era music and civilization music never share a row, whatever the era music’s file is called', () => {
    const england = newTweak('England');
    england.area = 'civilization';
    england.row = { existing: 'CIVILIZATION_ENGLAND' };
    const files: PackFile[] = [
      { purpose: 'music', name: 'England peace 1.ogg', target: 'ERA_ANCIENT', sourceAssetId: 'a' },
      { purpose: 'track', name: 'Calm.ogg', target: england.id, sourceAssetId: 'b' },
    ];
    for (const order of [files, [...files].reverse()]) {
      const p = project(order);
      p.components.push(england);
      expect(packErrors(planPack(p))).toEqual([]);
      expect(Object.values(played(p)).sort()).toEqual(['FC_AB12CD34_CALM', 'FC_AB12CD34_ENGLAND_PEACE_1']);
    }
  });
});
