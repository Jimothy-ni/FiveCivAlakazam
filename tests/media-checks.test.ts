/**
 * The structure of imported media: a file that holds nothing, or is cut short, is refused at import in words that say
 * what is wrong; one an older project already holds is exported with a warning.
 */
import { describe, expect, it } from 'vitest';
import { checkWav } from '../src/core/art/wav';
import { buildMod } from '../src/core/build';
import { newProject } from '../src/core/factory';
import { checkSource } from '../src/core/packFiles';
import { dds, mp3, ogg, png, wav } from './support/media';

const problem = (name: string, data: Uint8Array): string => {
  try { checkSource(name, data); return ''; } catch (e) { return (e as Error).message; }
};

describe('a WAV with no sound in it', () => {
  it('is refused, in words of its own; one frame is a recording', () => {
    expect(() => checkWav(wav(0))).toThrow(/no sound in it/);
    expect(checkWav(wav(1))).toBeCloseTo(1 / 44100);
    expect(() => checkWav(wav(4).subarray(0, 50))).toThrow(/damaged/);
    expect(problem('Empty.wav', wav(0))).toMatch(/no sound in it/);
  });
});

describe('media cut short or empty', () => {
  const picture = png(40, 40);
  const intact: [string, Uint8Array][] = [['A.ogg', ogg()], ['A.mp3', mp3(3)], ['A.dds', dds(16, 16)], ['A.png', picture],
    ['Tagged.mp3', mp3(1, { id3: 300 })], ['Mips.dds', dds(16, 16, { mips: 5 })], ['Plain.dds', dds(5, 3, { fourCC: '' })]];
  it('intact files pass', () => {
    for (const [name, data] of intact) expect(problem(name, data), name).toBe('');
  });
  it('the same files cut short do not', () => {
    const cut: [string, Uint8Array][] = [
      ['A.ogg', ogg().subarray(0, -10)], ['Headers.ogg', ogg({ audio: false })],
      ['A.mp3', mp3(1).subarray(0, 200)], ['Tag.mp3', mp3(0, { id3: 300 })],
      ['A.dds', dds(16, 16).subarray(0, -1)], ['Zero.dds', dds(0, 16)], ['Mips.dds', dds(16, 16, { mips: 5 }).subarray(0, 128 + 64)],
      ['A.png', picture.subarray(0, -12)], ['Head.png', picture.subarray(0, 33)],
    ];
    for (const [name, data] of cut) expect(problem(name, data), name).not.toBe('');
  });
  it('a signature alone is not a file', () => {
    for (const [ext, data] of [['ogg', 'OggSvorbis'], ['mp3', 'ID3'], ['dds', 'DDS '.padEnd(128)], ['png', Buffer.from([137, 80, 78, 71])]] as const) {
      expect(problem('A.' + ext, Buffer.from(data as string)), ext).not.toBe('');
    }
  });
});

it('a file an older project holds that the import check now refuses is exported, with a warning that says what to do', () => {
  const p = newProject('Old', 'A', { typePrefix: 'OLD' });
  p.pack = { files: [{ purpose: 'support', name: 'Tree.dds', target: '', sourceAssetId: 'd' }, { purpose: 'support', name: 'Hum.wav', target: '', sourceAssetId: 'w' }] };
  p.assets = p.pack.files.map((f) => ({ id: f.sourceAssetId, fileName: f.sourceAssetId + '.pack', originalName: f.name, width: 0, height: 0 }));
  const bytes: Record<string, Uint8Array> = { d: dds(16, 16).subarray(0, -1), w: wav(0) };
  const built = buildMod(p, (id) => Buffer.from(bytes[id]!));
  expect(built.files.find((f) => f.path === 'Art/Tree.dds')?.content).toEqual(Buffer.from(bytes.d!));
  const said = built.warnings.filter((w) => w.page === 'page:media');
  expect(said.map((w) => w.field)).toEqual(['file:Tree.dds', 'file:Hum.wav']);
  expect(said[0]!.message).toMatch(/^Tree\.dds .*(import|add) it again/i);
  // What was refused before is refused still, naming the file.
  bytes.d = Buffer.from('not a texture');
  expect(() => buildMod(p, (id) => Buffer.from(bytes[id]!))).toThrow(/Tree\.dds/);
});

it('a file of another kind under a wrong ending says what it is not, and what to save it as', () => {
  const text = new TextEncoder().encode('just some words, and nothing a game could play or show, long enough to be read');
  for (const [name, said] of [['a.mp3', /not an MP3 recording\. Save it as MP3/], ['a.ogg', /not an Ogg Vorbis recording\. Save it as/], ['a.dds', /not a DDS texture\. Save it as DDS/], ['a.png', /not a PNG picture\. Save it as PNG/]] as const) {
    expect(() => checkSource(name, text), name).toThrow(said);
  }
  expect(() => checkSource('a.gr2', text.subarray(0, 8))).toThrow(/This model is incomplete.*Copy or download it again/);
});
