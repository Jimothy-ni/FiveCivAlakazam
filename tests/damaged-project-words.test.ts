/**
 * A project file 5CAM refuses says what is wrong in the app's own words, whether the work is safe and what to do, with the
 * file's own names apart at the end. Each case damages one place of a whole project; none may speak in field names, kinds'
 * codes or a programmer's words before "(In the file: …)".
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { DamagedProjectError } from '../src/core/damagedProject';
import { newCivilization, newProject, newTweak, newUnit } from '../src/core/factory';
import { loadProject } from '../src/core/migrate';
import { PROJECT_FILE, readProjectAt } from '../src/main/projectFiles';

type Loose = Record<string, unknown>;
interface Raw { formatVersion: unknown; properties: Loose; components: Loose[]; assets: unknown; pack?: unknown }

function whole(): Raw {
  const p = newProject('M', 'Me');
  p.components.push(newCivilization('Atlantis'), newUnit('Guard'), newTweak('Rules'));
  p.assets = [{ id: 'a', fileName: 'a.png', originalName: 'a.png', width: 1, height: 1 }];
  return JSON.parse(JSON.stringify(p)) as Raw;
}

const DAMAGE: Record<string, (p: Raw) => void> = {
  'no format': (p) => (p.formatVersion = 'x'),
  'no properties': (p) => (p.properties = null as never),
  'no assets': (p) => (p.assets = {}),
  'a number for a word': (p) => (p.properties.teaser = 5),
  'a word for a number': (p) => (p.properties.version = '2'),
  'a word for a box': (p) => (p.properties.supportsHotSeat = 'yes'),
  'an unknown picture choice': (p) => (p.properties.pictureFiles = 'tiny'),
  'rules that are no list': (p) => (p.properties.modRelationships = {}),
  'a rule with no words': (p) => (p.properties.modRelationships = [{ relation: 'block', target: 'mod', id: 5 }]),
  'a reading of another mod': (p) => (p.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: 'x', learned: { version: 'x', columns: [], tables: [], unread: [] } }]),
  'an unknown choice for a pack': (p) => (p.properties.packages = { korea: 'maybe' }),
  'an unknown pack': (p) => (p.properties.packages = { atlantisPack: 'auto' }),
  'the old tick box': (p) => (p.properties.requiresGodsAndKings = true),
  'a part that is no part': (p) => (p.components[1] = 5 as never),
  'a part with no id': (p) => delete p.components[1]!.id,
  'a part with no name': (p) => delete p.components[1]!.name,
  'an unknown kind': (p) => (p.components[1]!.area = 'spaceship'),
  'a part with no row': (p) => delete p.components[1]!.row,
  'a new change': (p) => Object.assign(p.components[2]!, { area: 'trait', row: { new: 'X' } }),
  'a wrong text': (p) => (p.components[1]!.texts = { Help: 5 }),
  'a wrong list': (p) => (p.components[1]!.lists = { Unit_FreePromotions: { added: 5 } }),
  'a wrong list switch': (p) => (p.components[1]!.lists = { Unit_FreePromotions: { removedAll: 1 } }),
  'wrong translations': (p) => (p.components[1]!.translations = {}),
  'wrong extra settings': (p) => (p.components[1]!.ext = 5),
  'a wrong who can build it': (p) => (p.components[1]!.ext = { availability: 5 }),
  'no leader': (p) => delete (p.components[0]!.ext as Loose).leader,
  'a wrong leader': (p) => ((p.components[0]!.ext as Loose).leader = { columns: {} }),
  'two parts of one id': (p) => (p.components[1]!.id = p.components[0]!.id),
  'two pictures of one id': (p) => (p.assets = [...(p.assets as Loose[]), ...(p.assets as Loose[])]),
  'a picture with no file': (p) => delete (p.assets as Loose[])[0]!.fileName,
  'a wrong Maps and media': (p) => (p.pack = { files: 5 }),
};

it.each(Object.entries(DAMAGE))('%s', (_, damage) => {
  const p = whole();
  damage(p);
  let error: unknown;
  try {
    loadProject(p);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DamagedProjectError);
  const [said, where] = (error as DamagedProjectError).withNextStep.split(' (In the file: ');
  expect(where).toMatch(/\S\.\)$/);
  expect(said).toMatch(/^This project file is damaged: .+\. 5CAM has not changed the file.+another copy of the folder.+open project\.5cam\.json in a text editor/);
  // Not a field's name, a game list's or a kind's code, nor what a programmer calls these.
  expect(said!.replace('project.5cam.json', '')).not.toMatch(/\b[a-z]+[A-Z]\w*|\w_\w|\b(?:asset|row|column|field|corrupt|invalid|boolean|string|component|undefined|null|internal id|ext)s?\b|—/);
});

it('a damaged file whose backup opens is set aside, and says only what was wrong: there is nothing left to do', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'damaged-words-'));
  try {
    const p = whole();
    await writeFile(join(dir, `${PROJECT_FILE}.bak`), JSON.stringify(p));
    DAMAGE['a wrong text']!(p);
    await writeFile(join(dir, PROJECT_FILE), JSON.stringify(p));
    const opened = await readProjectAt(join(dir, PROJECT_FILE));
    expect(opened.recovered).toBe(true);
    expect(opened.recovery!.details).toMatch(/a unit named “Guard”, cannot be opened, because its texts cannot be read\. \(In the file: part 2, texts\.Help\.\)$/);
    expect(opened.recovery!.details).not.toMatch(/text editor|backup/);
    // With no backup, the same file says what to do, and is left as it is.
    await rm(join(dir, `${PROJECT_FILE}.bak`));
    await writeFile(join(dir, PROJECT_FILE), JSON.stringify(p));
    await expect(readProjectAt(join(dir, PROJECT_FILE))).rejects.toThrow(/found no backup copy that opens.*text editor/);
    expect(await readFile(join(dir, PROJECT_FILE), 'utf8')).toBe(JSON.stringify(p));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('a 0.5.0 project with another mod’s settings opens as it is, with what 0.5.0 had read of that mod', () => {
  // As 0.5.0 saved it: without which column a link holds, what must not be empty and what no two lines may share.
  const learned = {
    version: 3,
    columns: [{ table: 'Units', column: 'Foo', kind: 'whole', default: 0 }, { table: 'Units', column: 'Bar', kind: 'text', reference: 'Buildings' }],
    tables: [{ table: 'Unit_X', columns: [{ column: 'UnitType', kind: 'text', required: true }, { column: 'N', kind: 'whole', default: 1 }], ifNotExists: true }],
    unread: [],
  };
  const p = whole();
  p.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: '11111111-2222-3333-4444-555555555555', title: 'Other', learned }];
  p.components[1]!.columns = { Foo: 5 };
  const opened = loadProject(p);
  expect(opened.properties.modRelationships![0]!.learned).toEqual(learned);
  expect(opened.components[1]!.columns).toEqual({ Foo: 5 });
});
