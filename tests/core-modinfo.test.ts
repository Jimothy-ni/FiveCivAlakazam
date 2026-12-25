import { describe, expect, it } from 'vitest';
import { renderModinfo } from '../src/core/modinfo';
import { newProject } from '../src/core/factory';

describe('modinfo', () => {
  it('renders a complete manifest with dependencies and actions', () => {
    const project = newProject('Test Mod', 'Author & Friends');
    project.properties.modRelationships = [
      { relation: 'dependency', target: 'mod', id: '11111111-2222-3333-4444-555555555555', title: 'Base & Co', minVersion: 2 },
      { relation: 'reference', target: 'dlc', id: '293C1EE3-1176-44F6-AC1F-59663826DE74' },
      { relation: 'block', target: 'mod', id: '66666666-7777-8888-9999-000000000000', title: 'Rival' },
    ];
    const modinfo = renderModinfo({
      properties: project.properties,
      files: [
        { path: 'XML/A.xml', md5: 'ABC', importIntoVFS: false },
        { path: 'Art/B.dds', md5: 'DEF', importIntoVFS: true },
        { path: 'SQL/C.sql', md5: '123', importIntoVFS: false },
      ],
      updateDatabase: ['XML/A.xml', 'SQL/C.sql'],
    });
    expect(modinfo).toContain(`<Mod id="${project.properties.guid}" version="1">`);
    expect(modinfo).toContain('<Authors>Author &amp; Friends</Authors>');
    expect(modinfo).toContain('<Dlc id="6DA07636-4123-4018-B643-6575B4EC336B" minversion="0" maxversion="999" />');
    expect(modinfo).toContain('<File md5="ABC" import="0">XML/A.xml</File>');
    expect(modinfo).toContain('<File md5="DEF" import="1">Art/B.dds</File>');
    // Dependencies: the expansion requirement first, then the authored mod dependency.
    const section = (tag: string) => modinfo.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? '';
    const deps = section('Dependencies');
    expect(deps).toMatch(/<Dlc id="6DA07636-4123-4018-B643-6575B4EC336B"[^>]*\/>[\s\S]*<Mod id="11111111-2222-3333-4444-555555555555" minversion="2" maxversion="999" title="Base &amp; Co" \/>/);
    expect(section('References')).toContain('<Dlc id="293C1EE3-1176-44F6-AC1F-59663826DE74" minversion="0" maxversion="999" />');
    expect(section('Blocks')).toContain('<Mod id="66666666-7777-8888-9999-000000000000" minversion="0" maxversion="999" title="Rival" />');
    // Actions: every UpdateDatabase file, in run order, under OnModActivated.
    const actions = section('OnModActivated');
    expect(actions.match(/<UpdateDatabase>[^<]*<\/UpdateDatabase>/g)).toEqual([
      '<UpdateDatabase>XML/A.xml</UpdateDatabase>',
      '<UpdateDatabase>SQL/C.sql</UpdateDatabase>',
    ]);
  });
});
