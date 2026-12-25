/**
 * Keyboard shortcuts in Mod properties: every key
 * this mod gives an action, each a link to its box, what shares it at the same moment and who wins by the game's rule
 * (core/keyboardShortcuts.ts, worked out once per project and shared with the problems), then every key in use once
 * the mod is loaded, folded, so a free key is easy to find.
 */

import { possessive, quotedName } from '../../../core/format';
import { useMemo } from 'react';
import { useAppState } from '../state';
import { LazyDisclosure } from '../ui';
import { requestGoTo } from './shared';
import { keyboardShortcutReport, WHO_WINS_RULE, type ModShortcut } from '../../../core/keyboardShortcuts';
import { KEY_PRIORITY_ALT_HINT } from '../../../core/schema/tableFields/keyWords';
import { Terms } from '../terms';

/** One key of this mod's: a link named after the action and which key it is, the key, and what shares it. */
function MineRow({ s }: { s: ModShortcut }) {
  const { dispatch } = useAppState();
  const go = () => {
    dispatch({ type: 'select', selection: s.owner.componentId });
    requestGoTo(s.owner.field, s.owner.componentId);
  };
  // "The unit command “Upgrade”’s second key": each link and list named after its action and key, so none repeats.
  const which = `${s.action.words.charAt(0).toUpperCase()}${possessive(s.action.words.slice(1))} ${s.slot === 1 ? 'second key' : 'key'}`;
  return (
    <li data-field={`keys.${s.action.id}.${s.slot}`}>
      <p>
        <button type="button" className="rj-text-btn" onClick={go}>
          {which}
        </button>
        : <strong>{s.keyWords}</strong>
        {s.owner.componentName ? ` (set by ${quotedName(s.owner.componentName)})` : ''}.
        {!s.clash && ' Nothing else can be done with it at the same moment.'}
      </p>
      {s.clash && (
        <>
          <p>Also the key of:</p>
          <ul aria-label={`What shares ${which.charAt(0).toLowerCase()}${which.slice(1)}`}>
            {s.clash.rivals.map((r) => (
              <li key={`${r.action.id}:${r.slot}`}>
                {r.action.words}
                {r.slot === 1 ? ' (its second key)' : ''}, which {r.together}
                {r.inGame ? ' (shared in the game already)' : ''}
              </li>
            ))}
          </ul>
          <p>
            {s.clash.winnerWords}
            {s.clash.slipWords ? ` ${s.clash.slipWords}` : ''}
          </p>
        </>
      )}
    </li>
  );
}

export function KeyboardShortcuts() {
  const project = useAppState().state.project!;
  // The same report the problems read (memoised per project object in core).
  const report = useMemo(() => keyboardShortcutReport(project), [project]);
  return (
    <>
      <h2>Keyboard shortcuts</h2>
      {report.mine.length > 0 && <p className="rj-note">
        <Terms>{WHO_WINS_RULE} Keyboard controls (end turn, the screens) work whatever is selected; a unit’s actions only when that unit can do them. 5CAM cannot always tell whether one unit can do two actions: then it says a unit may also be able to do it. {KEY_PRIORITY_ALT_HINT.replace(/^As for the first key\. /, '')}</Terms>
      </p>}
      {report.mine.length > 0 ? (
        <ul className="fc-keys" aria-label="Keys this mod sets">
          {report.mine.map((s) => (
            <MineRow key={`${s.action.id}:${s.slot}:${s.owner.componentId}`} s={s} />
          ))}
        </ul>
      ) : (
        <p className="rj-note"><Terms>This mod changes no keys, and need not. To give an action a key, set it on the Keyboard tab of a change to a unit command, unit order, keyboard control, unit action, automation or build action; on Basics of a promotion, new or changed; and on How it is built of a new improvement.</Terms></p>
      )}
      <LazyDisclosure summary="Keys already in use" rememberKey="properties:keys" count={report.taken.length}>
        {() => (
          <ul className="fc-keys" aria-label="Keys in use">
            {report.taken.map((t) => (
              <li key={t.keyWords}>
                <strong>{t.keyWords}</strong>: {t.users.join('; ')}
              </li>
            ))}
          </ul>
        )}
      </LazyDisclosure>
    </>
  );
}
