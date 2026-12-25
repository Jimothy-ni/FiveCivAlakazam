/** The inspector reads a .modinfo as XML: legal spacing, empty elements, entities and quoted attributes mean what they do to the game. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockedVersions, compareInspections, inspectModinfo } from '../src/core/inspect';
import { learnModAt } from '../src/main/otherModFiles';

const inspect = (body: string) => inspectModinfo(`<Mod id="X" version="3">${body}</Mod>`);

describe('the inspector', () => {
  it('reads elements the same with legal spaces in their tags', () => {
    const compact = `<Mod id="X" version="3"><Properties><Name>ABC</Name><Teaser>T</Teaser><Description>D</Description><Authors>Me</Authors><AffectsSavedGames>1</AffectsSavedGames></Properties>
<Dependencies><Dlc id="D"/><Mod id="Y" title="Why"/></Dependencies><References><Mod id="Z"/></References>
<Files><File md5="0" import="1">A.sql</File></Files><Actions><OnModActivated><UpdateDatabase>A.sql</UpdateDatabase></OnModActivated></Actions>
<EntryPoints><EntryPoint type="InGameUIAddin" file="B.lua"></EntryPoint></EntryPoints></Mod>`;
    const spaced = compact.replace(/<(\/?)(\w+)([^<>]*?)(\/?)>/g, (_, close, name, attrs, end) => `<${close}${name}${attrs.replace(/=/g, ' = ')}  ${end}>`);
    expect(spaced).toContain('</Dependencies  >');
    const blankSources = (x: ReturnType<typeof inspectModinfo>) => ({ ...x, entrySources: x.entrySources.map((e) => ({ ...e, declaration: '' })) });
    expect(blankSources(inspectModinfo(spaced))).toEqual(blankSources(inspectModinfo(compact)));
    expect(inspectModinfo(spaced)).toMatchObject({ name: 'ABC', affectsSavedGames: true, dlcDependencies: ['D'], modDependencies: [{ id: 'Y', title: 'Why' }] });
    // Elements holding an attribute of their own, and across lines.
    expect(inspect('<Properties a="1"\n><Name\n lang="en">ABC</Name\n></Properties>').name).toBe('ABC');
  });

  it('warns about a file entry with no path and keeps the next one', () => {
    for (const empty of ['<File import="1"/>', '<File import="1"></File>', '<File import="1" >  </File>']) {
      const got = inspect(`<Files>${empty}<File import="0">A.sql</File></Files><Actions><OnModActivated><UpdateDatabase>A.sql</UpdateDatabase></OnModActivated></Actions>`);
      expect(got.files).toMatchObject([{ path: 'A.sql', importIntoVFS: false, updatesDatabase: true }]);
      expect(got.counts.sql).toBe(1);
      expect(got.warnings).toEqual(['Entry 1 in the mod’s list of files is empty, so the game has nothing to load for it.']);
    }
  });

  it('decodes each entity once', () => {
    const name = (x: string) => inspect(`<Properties><Name>${x}</Name></Properties>`).name;
    expect(name('A&#x26;#65;B')).toBe('A&#65;B');
    expect(name('A&#38;lt;B')).toBe('A&lt;B');
    expect(name('A&amp;lt;B')).toBe('A&lt;B');
    expect(name('A&amp;#65;B')).toBe('A&#65;B');
    expect(name('&lt;&gt;&quot;&apos;&amp;&#65;&#x42;')).toBe('<>"\'&AB');
    expect(name('&#x110000;&nothing;')).toBe('&#x110000;&nothing;');
    expect(name('<![CDATA[&#65; &amp; <b>]]>')).toBe('&#65; &amp; <b>');
    expect(inspect('<Dependencies><Mod id="Y" title="A &#x26;#65;"/></Dependencies>').modDependencies[0]!.title).toBe('A &#65;');
  });

  it('keeps a > inside a quoted attribute, in either quotes and any order', () => {
    for (const tag of [`<Mod id="Y" title="A > B"/>`, `<Mod title="A > B" id="Y"/>`, `<Mod title='A > "B" /' id='Y'></Mod>`]) {
      const [dep] = inspect(`<Dependencies>${tag}<Mod id="Z"/></Dependencies>`).modDependencies;
      expect(dep!.id).toBe('Y');
      expect(dep!.title).toMatch(/^A > "?B/);
      expect(inspect(`<Dependencies>${tag}<Mod id="Z"/></Dependencies>`).modDependencies).toHaveLength(2);
    }
    const entry = inspect(`<EntryPoints><EntryPoint file="a>b.lua" type="InGameUIAddin"/></EntryPoints>`);
    expect(entry.entryPoints).toEqual([{ type: 'InGameUIAddin', file: 'a>b.lua' }]);
    expect(entry.entrySources[0]!.declaration).toBe('<EntryPoint file="a>b.lua" type="InGameUIAddin"/>');
    // An attribute whose name only ends like the one looked for, or whose value holds it, is another.
    expect(inspect(`<Dependencies><Mod title="id='N'" old-id="O" id="Y"/></Dependencies>`).modDependencies[0]!.id).toBe('Y');
  });

  it('ignores commented declarations and stays quick on a broken file', () => {
    expect(inspect('<!-- <Dependencies><Mod id="N"/></Dependencies> --><Dependencies><!-- > --><Mod id="Y"/></Dependencies>').modDependencies).toEqual([{ id: 'Y' }]);
    const started = performance.now();
    for (const bad of ['<File '.repeat(25_000), '<a>'.repeat(25_000), '<!--'.repeat(25_000), '</a>'.repeat(25_000), '<a b="'.repeat(25_000), '<Dependencies>'.repeat(25_000), `${'<a>'.repeat(20_000)}${'</b>'.repeat(20_000)}`]) {
      expect(inspectModinfo(bad).id).toBeNull();
    }
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('what a mod needs and what it only loads after', () => {
  const body = `<Dependencies><Mod id="R" title="Required one"/></Dependencies><References><Mod id="O" title="Optional one"/></References><Blocks><Mod id="B" title="Refused"/></Blocks>`;

  it('are kept apart by the inspector', () => {
    const got = inspect(body);
    expect(got.modDependencies).toEqual([{ id: 'R', title: 'Required one' }]);
    expect(got.modReferences).toEqual([{ id: 'O', title: 'Optional one' }]);
    expect(got.modBlocks).toEqual([{ id: 'B', title: 'Refused', min: 0, max: 2147483647 }]);
  });

  it('a block holds for the versions it names, in words where it is not for all', () => {
    const versions = (attrs: string) => blockedVersions(inspect(`<Blocks><Mod id="B" ${attrs}/></Blocks>`).modBlocks[0]!);
    for (const all of ['', 'minversion="0" maxversion="999"', 'minversion="1" maxversion="2147483647"', 'minversion="" maxversion="x"']) expect(versions(all), all).toBe('');
    expect([versions('minversion="3" maxversion="999"'), versions('maxversion="2"'), versions('minversion="2" maxversion="5"'), versions('minversion="4" maxversion="4"')]).toEqual([' (from version 3)', ' (up to version 2)', ' (versions 2 to 5)', ' (version 4)']);
  });

  it('two mods compared: one that blocks the other is said once, whichever says it, and only for the versions it names', () => {
    const [A, B] = ['1a2b3c4d-0000-4000-8000-00000000000a', '2a2b3c4d-0000-4000-8000-00000000000b'];
    const mod = (id: string, name: string, version: string, blocks = '') => ({ file: `${name}.modinfo`, inspection: inspectModinfo(`<Mod id="${id}"${version}><Properties><Name>${name}</Name></Properties><Blocks>${blocks}</Blocks></Mod>`) });
    const names = (id: string, limits = '') => `<Mod id="${id.toUpperCase()}" ${limits}/>`;
    const said = 'Alpha (Alpha.modinfo) cannot be used with Beta (Beta.modinfo): the game does not let you turn on both.';
    const [alpha, beta] = [mod(A, 'Alpha', ' version="1"', names(B)), mod(B, 'Beta', ' version="4"')];
    expect(compareInspections([alpha, beta])).toEqual([said]);
    expect(compareInspections([beta, alpha])).toEqual([said]);
    expect(compareInspections([alpha, mod(B, 'Beta', ' version="4"', names(A))])).toEqual([said]);
    expect(compareInspections([mod(A, 'Alpha', ' version="1"', names(B, 'minversion="1" maxversion="3"')), beta])).toEqual([]);
    expect(compareInspections([mod(A, 'Alpha', ' version="1"', names(B, 'minversion="1" maxversion="3"')), mod(B, 'Beta', '')])).toEqual([said]);
    // Beside a mod it does not name, or a copy of itself, nothing is said of blocking.
    expect(compareInspections([alpha, mod('3a2b3c4d-0000-4000-8000-00000000000c', 'Gamma', ' version="1"')])).toEqual([]);
    expect(compareInspections([mod(A, 'Alpha', ' version="1"', names(A)), mod(A, 'Alpha', ' version="2"')]).join()).not.toContain('cannot be used with');
  });

  it('are kept apart when a mod is read for its settings', async () => {
    const dir = await mkdtemp(join(tmpdir(), '5cam-inspect-'));
    try {
      await writeFile(join(dir, 'A.modinfo'), `<Mod id="X" version="3"><Properties><Name>A</Name></Properties>${body}</Mod>`);
      expect(await learnModAt(join(dir, 'A.modinfo'))).toMatchObject({ buildsOn: ['Required one'], loadsAfter: ['Optional one'] });
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});
