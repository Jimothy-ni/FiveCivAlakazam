// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { ColorInput, parseHex } from '../src/renderer/src/ui';
import type { RGBColor } from '../src/core/types';
import { render, typeInto as type } from './support/renderer';

// React's onBlur is delivered via the bubbling focusout event, not blur.
const blur = (el: Element) => act(async () => el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));

describe('parseHex', () => {
  it('parses full and shorthand hex, with or without #', () => {
    expect(parseHex('#336699')).toEqual({ r: 51, g: 102, b: 153 });
    expect(parseHex('336699')).toEqual({ r: 51, g: 102, b: 153 });
    expect(parseHex('#abc')).toEqual({ r: 170, g: 187, b: 204 });
    expect(parseHex('  #F0D79B  ')).toEqual({ r: 240, g: 215, b: 155 });
  });

  it('returns null for incomplete or invalid input', () => {
    expect(parseHex('#5A17')).toBeNull();
    expect(parseHex('')).toBeNull();
    expect(parseHex('#zzzzzz')).toBeNull();
  });
});

describe('ColorInput hex field', () => {
  const black: RGBColor = { r: 0, g: 0, b: 0 };

  it('shows the value as a #rrggbb hex string', async () => {
    const c = await render(<ColorInput value={{ r: 51, g: 102, b: 153 }} onChange={() => {}} />);
    const hex = c.querySelector('.rj-hex') as HTMLInputElement;
    expect(hex.value).toBe('#336699');
  });

  it('fires onChange once a typed hex is complete, not while partial', async () => {
    const onChange = vi.fn();
    const c = await render(<ColorInput value={black} onChange={onChange} />);
    const hex = c.querySelector('.rj-hex') as HTMLInputElement;
    await type(hex, '#5a17');
    expect(onChange).not.toHaveBeenCalled();
    await type(hex, '#336699');
    expect(onChange).toHaveBeenCalledWith({ r: 51, g: 102, b: 153 });
  });

  it('does not grab the three-digit prefix while typing a six-digit color', async () => {
    // Regression: #336 must not be committed as shorthand #55aa11 while the
    // user is on their way to typing #336699 (which would rewrite the field).
    const onChange = vi.fn();
    const c = await render(<ColorInput value={black} onChange={onChange} />);
    const hex = c.querySelector('.rj-hex') as HTMLInputElement;
    await type(hex, '#336');
    expect(onChange).not.toHaveBeenCalled();
    expect(hex.value).toBe('#336'); // draft is preserved, not expanded
    await type(hex, '#336699');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ r: 51, g: 102, b: 153 });
  });

  it('resolves three-digit shorthand on blur', async () => {
    const onChange = vi.fn();
    const c = await render(<ColorInput value={black} onChange={onChange} />);
    const hex = c.querySelector('.rj-hex') as HTMLInputElement;
    await type(hex, '#abc');
    expect(onChange).not.toHaveBeenCalled();
    await blur(hex);
    expect(onChange).toHaveBeenCalledWith({ r: 170, g: 187, b: 204 });
  });
});
