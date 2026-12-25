// @vitest-environment jsdom
import { useState } from 'react';
import { expect, it } from 'vitest';
import { newMapPack } from '../src/core/mapPacks';
import { MapOptions } from '../src/renderer/src/MapOptions';
import { chooseOption, click, render } from './support/renderer';

it('offers another size of an existing map, copying its settings and avoiding a taken size', async () => {
  const fileName = 'Maps/RiverLarge.Civ5Map';
  const pack = { ...newMapPack('River.Civ5Map'), size: 'WORLDSIZE_DUEL', folder: 'Streams', picture: 12 };
  function Editor() {
    const [value, onChange] = useState(newMapPack(fileName));
    return <MapOptions value={value} onChange={onChange} fileName={fileName} all={[{ fileName: 'Maps/River.Civ5Map', pack }]} />;
  }
  const c = await render(<Editor />);
  await click(c.querySelector('button')!);
  expect(c.querySelector('input')!.value).toBe('River');
  expect(c.querySelectorAll<HTMLInputElement>('input:not([role=combobox])')[1]!.value).toBe('Streams');
  expect(c.querySelector('select')!.value).toBe('WORLDSIZE_TINY');
  expect(c.querySelector<HTMLInputElement>('input[role=combobox]')!.value).toBe('Inland Sea');
  await chooseOption(c.querySelector('select')!, '');
  expect(c.textContent).not.toContain('Setup folder');
});
