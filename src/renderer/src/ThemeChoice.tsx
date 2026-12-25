/** Light, dark, or as the computer is set: on the start page and under Settings. The main process keeps it (main/index.ts, `app:setTheme`). */
import { useEffect, useId, useState } from 'react';
import type { Theme } from '../../preload/api';

const CHOICES: readonly [Theme, string][] = [['system', 'As the computer'], ['light', 'Light'], ['dark', 'Dark']];

/** `stacked`: one under the other, in the narrow side list. */
export function ThemeChoice({ stacked = false }: { stacked?: boolean }) {
  const [theme, setTheme] = useState<Theme | null>(null);
  const label = useId();
  useEffect(() => {
    let gone = false;
    window.fiveCam.theme().then((now) => { if (!gone) setTheme((chosen) => chosen ?? now); }, () => undefined);
    return () => { gone = true; };
  }, []);
  return (
    <div className={stacked ? 'rj-field fc-theme' : 'rj-field fc-theme fc-theme-line'} role="group" aria-labelledby={label}>
      <span className="rj-name" id={label}>Light or dark</span>
      <div className={stacked ? 'rj-segmented rj-list' : 'rj-segmented'}>
        {CHOICES.map(([value, words]) => (
          <button key={value} type="button" aria-pressed={theme === value} onClick={() => {
            setTheme(value);
            void window.fiveCam.setTheme(value).catch(() => undefined);
          }}>{words}</button>
        ))}
      </div>
    </div>
  );
}
