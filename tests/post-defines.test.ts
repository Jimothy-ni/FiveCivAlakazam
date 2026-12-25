/**
 * The game defaults (POST_DEFINE_AREA_LABEL): the game's PostDefines as a change area keyed by the
 * rule's name, its one box the row it points at, whose choices are the rows of the rule's table, the game's and this
 * mod's; the rows nothing reads left out, each with its file:line; the SQL as the game's database takes it, and the
 * game's own lookup (CvDllDatabaseUtility.cpp 192-234) run on the result.
 */
import { noteBeside } from './support/reasonNotes';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newHandicap, newProject, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { POST_DEFINE_ROWS, POST_DEFINES_LEFT_OUT, postDefineChoices } from '../src/core/schema/postDefines';
import { componentTypeName } from '../src/core/ids';
import { freshRealDb, applyUpdateFiles, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import type { ModComponent, ModProject, TweakComponent, ValidationIssue } from '../src/core/types';

function project(...components: ModComponent[]): ModProject {
  const p = newProject('PostDefines', 'T', { typePrefix: '' });
  p.components.push(...components);
  return p;
}
const issuesOf = (c: ModComponent, ...others: ModComponent[]): ValidationIssue[] => validateProject(project(...others, c)).filter((i) => i.componentId === c.id);
function change(existing: string, key?: string): TweakComponent {
  const t = newTweak(`${existing} changes`);
  t.area = 'postDefine';
  t.row = { existing };
  if (key !== undefined) t.columns = { Key: key };
  return t;
}
const sqlOf = (c: ModComponent, ...others: ModComponent[]) =>
  generateMod(project(...others, c))
    .files.filter((f) => f.path.endsWith('.sql'))
    .map((f) => f.content)
    .join('\n');

/** The game's post-processing on the mod's database: each rule set to the ROWID of the row it names (CvDllDatabaseUtility.cpp 207-232). */
function postProcessed(p: ModProject, names: string[]): Record<string, unknown> {
  const files = modUpdateFiles(p);
  const db = freshRealDb(replacedTexts(files));
  try {
    expect(applyUpdateFiles(db, files)).toEqual([]);
    const out: Record<string, unknown> = {};
    for (const name of names) {
      const row = db.prepare('SELECT "Key", "Table" FROM PostDefines WHERE Name = ?').get(name) as { Key: string; Table: string };
      // The game's statement with the row number named (ROWID is the table's ID, its INTEGER PRIMARY KEY).
      const hit = db.prepare(`select ROWID AS n from ${row.Table} where Type = ? LIMIT 1`).get(row.Key) as { n: number } | undefined;
      out[name] = { key: row.Key, rowid: hit ? hit.n : null };
    }
    return out;
  } finally {
    db.close();
  }
}

describe('the area', () => {
  const csv = readFileSync(join(process.cwd(), 'docs/reference/civ5db/PostDefines.csv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));

  it('offers every row of the game but the seven nothing reads, each with the game’s own row and table', () => {
    expect(csv).toHaveLength(48);
    const offered = new Map(POST_DEFINE_ROWS.map((r) => [r.name, r]));
    const left = new Map(POST_DEFINES_LEFT_OUT.map((r) => [r.name, r]));
    expect(offered.size + left.size).toBe(48);
    for (const [name, key, table] of csv) {
      const r = offered.get(name!) ?? left.get(name!);
      expect(r, name).toBeDefined();
      expect([r!.key, r!.table], name).toEqual([key, table]);
    }
    expect([...left.keys()].sort()).toEqual(['MANHATTAN_PROJECT', 'STANDARD_CALENDAR', 'STANDARD_CLIMATE', 'STANDARD_HANDICAP_QUICK', 'STANDARD_SEALEVEL', 'STANDARD_TURNTIMER', 'STANDARD_WORLD_SIZE']);
    for (const r of POST_DEFINES_LEFT_OUT) expect(noteBeside(r.reason), r.name).toMatch(/Cv\w+\.(cpp|h) \d+/);
    const info = tweakTargetInfo('postDefine');
    expect([...info.types].sort()).toEqual([...offered.keys()].sort());
    expect(info.keyColumn).toBe('Name');
    expect(info.columns).toEqual(['Key']);
    expect(info.hidden.map((h) => h.column)).toEqual(['Table']);
  });

  it('says each row in plain words, every one different', () => {
    const labels = POST_DEFINE_ROWS.map((r) => r.label);
    expect(new Set(labels).size).toBe(labels.length);
    for (const r of POST_DEFINE_ROWS) {
      expect(r.label, r.name).not.toMatch(/[A-Z]{2,}_/);
      expect(r.hint, r.name).not.toMatch(/[A-Z]{2,}_/);
    }
    const label = (name: string) => POST_DEFINE_ROWS.find((r) => r.name === name)!.label;
    expect(label('AI_HANDICAP')).toBe('Difficulty every computer player plays at');
    expect(label('MINOR_CIV_HANDICAP')).toBe('City-states’ difficulty');
    expect(label('BARBARIAN_HANDICAP')).toBe('Barbarians’ difficulty');
  });

  it('offers the rows of the rule’s table, this mod’s new ones after the game’s', () => {
    const hard = newHandicap('Grim');
    hard.row = { new: 'HANDICAP_DEITY' };
    const p = project(hard);
    const choices = postDefineChoices('AI_HANDICAP', p, '');
    expect(choices.filter((c) => !c.own).map((c) => c.value)).toContain('HANDICAP_AI_DEFAULT');
    expect(choices.filter((c) => !c.own).every((c) => c.value.startsWith('HANDICAP_'))).toBe(true);
    expect(choices.filter((c) => c.own)).toEqual([{ value: componentTypeName('handicap', hard, ''), label: 'Grim (this mod)', own: true }]);
    // A rule of another table offers none of them.
    expect(postDefineChoices('STANDARD_ERA', p, '').some((c) => c.own)).toBe(false);
    expect(postDefineChoices('STANDARD_CLIMATE', p, '')).toEqual([]);
  });
});

describe('what it writes and what the game makes of it', () => {
  it('writes UPDATE PostDefines SET "Key" … WHERE Name …, quoting the keyword column', () => {
    expect(sqlOf(change('MINOR_CIV_HANDICAP', 'HANDICAP_KING'))).toMatch(/UPDATE PostDefines SET "Key" = 'HANDICAP_KING' WHERE Name = 'MINOR_CIV_HANDICAP';/);
  });

  it('points the computer players’ difficulty at a new difficulty level of this mod, and the game finds it', () => {
    const hard = newHandicap('Grim');
    hard.row = { new: 'HANDICAP_DEITY' };
    const ai = change('AI_HANDICAP', componentTypeName('handicap', hard, ''));
    const minor = change('MINOR_CIV_HANDICAP', 'HANDICAP_KING');
    const p = project(hard, ai, minor);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const got = postProcessed(p, ['AI_HANDICAP', 'MINOR_CIV_HANDICAP', 'BARBARIAN_HANDICAP']) as Record<string, { key: string; rowid: number | null }>;
    expect(got.AI_HANDICAP!.key).toBe(componentTypeName('handicap', hard, ''));
    expect(got.AI_HANDICAP!.rowid).toBe(9);
    expect(got.MINOR_CIV_HANDICAP).toEqual({ key: 'HANDICAP_KING', rowid: 4 });
    expect(got.BARBARIAN_HANDICAP).toEqual({ key: 'HANDICAP_CHIEFTAIN', rowid: 1 });
  });

  it('refuses a row the rule cannot point at, and a rule nothing reads', () => {
    const wrong = issuesOf(change('AI_HANDICAP', 'ERA_MODERN'));
    expect(wrong.find((i) => i.field === 'Key')).toMatchObject({ severity: 'error' });
    expect(wrong.find((i) => i.field === 'Key')!.message).toMatch(/Difficulty every computer player plays at/);
    const dead = issuesOf(change('STANDARD_CLIMATE', 'CLIMATE_ARID'));
    expect(dead.find((i) => i.field === 'row')!.message).toMatch(/Every new game starts with the temperate climate, whatever this rule says/);
    expect(issuesOf(change('AI_HANDICAP', 'HANDICAP_DEITY')).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('points the global rules’ refusal here', () => {
    const t = newTweak('Rules');
    t.area = 'defines';
    t.row = { existing: '' };
    t.columns = { AI_HANDICAP: 5, STANDARD_CLIMATE: 1 };
    const issues = issuesOf(t);
    expect(issues.find((i) => i.field === 'AI_HANDICAP')!.message).toMatch(/“Choose game defaults”.*“Difficulty every computer player plays at”/);
    expect(issues.find((i) => i.field === 'STANDARD_CLIMATE')!.message).toMatch(/Every new game starts with the temperate climate/);
  });
});
