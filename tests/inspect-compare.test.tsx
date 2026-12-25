// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { inspectModinfo } from '../src/core/inspect';
import { buttonByText, click, mountApp, unmountAll } from './support/renderer';

afterEach(unmountAll);

it('keeps distinct inspection reports through cancellation, refresh and closing a comparison', async () => {
  const picks = ['one', 'two', '', 'two'];
  const c = await mountApp(null, {
    inspectMod: async (sources) => {
      expect(sources).toBe(true);
      const file = picks.shift();
      if (!file) return null;
      const inspection = inspectModinfo(`<Mod><Properties><Name>${file}</Name></Properties>
        <Files><File import="1" md5="${(file === 'one' ? '1' : '2').repeat(32)}">Lib/X.lua</File></Files>
        <Actions><OnGetDLLPath><SetDllPath>${file}.dll</SetDllPath></OnGetDLLPath></Actions></Mod>`);
      return { file, inspection };
    },
  });
  const choose = buttonByText(c, /Choose the mod’s file/)!;
  await click(choose);
  // It opens below all else on the page: the focus goes there.
  expect(document.activeElement).toBe(c.querySelector('#inspect-name'));
  for (let i = 0; i < 3; i++) await click(choose);
  expect(c.textContent).toContain('Comparing 2 mods');
  expect(c.textContent).toContain('More than one of these mods replaces the game’s own program file');
  expect(c.textContent).toContain('each have a different file named x.lua');
  expect(c.textContent).toContain('by its name alone (import): yes');
  expect(c.textContent).toContain('OnGetDLLPath then SetDllPath');
  expect(c.querySelectorAll('#inspect-name')).toHaveLength(1);
  await click(buttonByText(c.querySelector('.fc-inspect[aria-labelledby]')!, 'Close')!);
  expect(c.textContent).not.toContain('More than one of these mods');
  expect(c.textContent).toContain('This mod replaces the game’s own program file (with one.dll)');
  expect(c.querySelector('#inspect-name')?.textContent).toBe('one');
});

it('opens the original declaration and focuses the right report from a warning', async () => {
  let picks = 0;
  const c = await mountApp(null, {
    inspectMod: async () => {
      const file = String(++picks);
      return { file, inspection: inspectModinfo(`<Mod id="same">
<EntryPoint type="InGameUIAddin" file="${file}.mp3"/>
</Mod>`) };
    },
  });
  const choose = buttonByText(c, /Choose the mod’s file/)!;
  await click(choose);
  await click(choose);
  expect(c.textContent).toContain('copies of the same mod');
  const first = c.querySelectorAll('.fc-inspect[aria-labelledby]')[1]!;
  await click(buttonByText(first, /Show line 2 of its description file/)!);
  expect(document.activeElement?.closest('details')?.open).toBe(true);
  expect(document.activeElement?.textContent).toContain('<EntryPoint type="InGameUIAddin" file="1.mp3"/>');
});

it('shows a mod’s own texts with their line breaks, not the game’s codes', async () => {
  const picks = ['a', 'b'];
  const c = await mountApp(null, {
    inspectMod: async () => ({
      file: picks.shift()!,
      inspection: inspectModinfo(`<Mod id="1a2b3c4d-0000-4000-8000-00000000abcd" version="1"><Properties><Name>[COLOR_CYAN]North[ENDCOLOR][NEWLINE]Pole</Name><Authors>Ann[NEWLINE]Bo</Authors>
        <Description>First line, +2 [ICON_GOLD] Gold.[NEWLINE][NEWLINE]Second
          line.</Description></Properties>
        <Dependencies><Mod id="2a2b3c4d-0000-4000-8000-00000000abcd" minversion="0" maxversion="999" title="Core[NEWLINE]Mod" /></Dependencies></Mod>`),
    }),
  });
  for (let i = 0; i < 2; i++) await click(buttonByText(c, /Choose the mod’s file/)!);
  expect(c.textContent).toContain('Comparing 2 mods');
  expect(c.textContent).not.toMatch(/\[(NEWLINE|COLOR|ENDCOLOR|ICON)/);
  expect(c.querySelector('#inspect-name')!.textContent).toBe('North\nPole');
  const said = [...c.querySelectorAll<HTMLElement>('dd span')].find((s) => s.textContent!.startsWith('First'))!;
  expect(said.textContent).toBe('First line, +2 Gold.\n\nSecond line.');
  expect(said.style.whiteSpace).toBe('pre-line');
  expect(c.textContent).toContain('Core Mod');
});

it('names a pack 5CAM does not know last, and starts no line with a dot', async () => {
  const c = await mountApp(null, {
    inspectMod: async () => ({
      file: 'a.modinfo',
      inspection: inspectModinfo(`<Mod><Properties><Name>A</Name></Properties>
        <Dependencies><Dlc id="11111111-2222-3333-4444-555555555555" minversion="0" maxversion="999"/><Dlc id="0E3751A1-F840-4e1b-9706-519BF484E59D" minversion="0" maxversion="999"/></Dependencies>
        <Files><File import="1" md5="${'1'.repeat(32)}">Lib/X.lua</File></Files></Mod>`),
    }),
  });
  await click(buttonByText(c, /Choose the mod’s file/)!);
  const packs = [...c.querySelectorAll('dt')].find((dt) => dt.textContent === 'Expansions and packs it needs')!;
  expect(packs.nextElementSibling!.textContent).toBe('Gods and Kings, one 5CAM does not know');
  // The space before each dot of the report does not break.
  const files = [...c.querySelectorAll('.fc-inspect details li')].map((li) => li.textContent!).join('\n');
  expect(files).toContain('\u00a0· MD5');
  expect(files).not.toMatch(/ ·/);
});

it('says what a mod loads after and what it cannot be used with, by name', async () => {
  const c = await mountApp(null, {
    inspectMod: async () => ({
      file: 'a',
      inspection: inspectModinfo('<Mod id="1a2b3c4d-0000-4000-8000-00000000abcd" version="1"><References><Mod id="r" title="Big Pack"/></References><Blocks><Mod id="b" minversion="3" maxversion="999" title="Old[NEWLINE]Pack"/><Mod id="c" title="Other Pack"/></Blocks></Mod>'),
    }),
  });
  await click(buttonByText(c, /Choose the mod’s file/)!);
  const said = Object.fromEntries([...c.querySelectorAll('.fc-inspect dt')].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]));
  expect(said).toMatchObject({ 'Other mods it loads after, if they are installed': 'Big Pack', 'Other mods it cannot be used with': 'Old Pack (from version 3), Other Pack' });
  expect(said).not.toHaveProperty('Other mods it needs');
});
