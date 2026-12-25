/**
 * A new Great Work's hooks (its layout is data, src/core/schema/editorLayout.ts): its kind as a
 * choice of cards (writing, music, artifact, painting), the boxes each kind reads (a painting's picture among them), and how it reaches a
 * game: the names that carry it, the buildings that give it, and a way to give it to a Great Person's name from here.
 * The words and rules are core's (src/core/schema/greatWorks.ts); what the game's code does with each is in
 * docs/reference/game-code/religions-great-works-routes.md.
 */

import { possessive, quotedName } from '../../../../core/format';
import { useState } from 'react';
import type { GreatWorkComponent, ModComponent } from '../../../../core/types';
import { isNew, isTweak, textOf } from '../../../../core/types';
import { wordsOf } from '../../../../core/schema/tableFields';
import { fieldLabel } from '../../../../core/schema/fieldLabels';
import { ARTIFACT_ERAS, carriedKind, GREAT_WORK_KINDS, KIND_ONLY_COLUMNS, NO_ERA_WORDS, PAINTING, WRITING, greatWorkKind, isOn } from '../../../../core/schema/greatWorks';
import { greatWorkWhereWords, workMakers } from '../../../../core/greatWorkReach';
import { ERAS } from '../../../../core/schema/civ5data';
import { assetDrawn } from '../../../../core/schema/areas';
import { componentTypeName } from '../../../../core/ids';
import { newTweak } from '../../../../core/factory';
import { autoTweakName } from '../../../../core/schema/tweaks';
import { ChoiceCard, Field, Select, TextInput } from '../../ui';
import { useAppState } from '../../state';
import { requestGoTo, useTypePrefix, withChildEdit } from '../shared';
import { useChoiceUndo } from '../shared/choiceUndo';
import type { Hook, HookProps } from './index';
import { Terms } from '../../terms';

/** A box's words by its key (fieldLabels.ts). */
const L = (key: string) => fieldLabel('greatWork', key) ?? { label: key };

const NAMES = 'Unit_UniqueNames';
const KIND_UNDO = Symbol('great work kind');

const workOf = (p: HookProps) => p.component as GreatWorkComponent;
const kindOf = (p: HookProps) => (typeof p.cols.GreatWorkClassType === 'string' ? p.cols.GreatWorkClassType : '');
const isSet = (v: unknown) => v !== undefined && v !== null && v !== '';
/** Whether a box is shown: its kind reads one of these columns, or the item holds a value in one (so it can be seen and removed). */
const readsAny = (p: HookProps, columns: readonly string[]) => columns.some((col) => !!greatWorkKind(kindOf(p))?.reads.includes(col) || isSet(p.cols[col]));
/** Every era: those most games have dig sites of, then the later ones, said to be only in some games (lateEraWords). */
const eraOptions = () => ERAS.map((e) => ({ value: e.type, label: ARTIFACT_ERAS.some((a) => a.type === e.type) ? e.label : `${e.label} (only in some games)` }));

/** "What kind": a card per kind, with what each is; what a change of kind takes out is said, with Undo. */
function KindCards({ p }: { p: HookProps }) {
  const component = workOf(p);
  const current = kindOf(p);
  const words = wordsOf('GreatWorks', 'GreatWorkClassType');
  const { state } = useAppState();
  const prefix = useTypePrefix();
  // What a change of kind took out, so "Undo" puts back the kind and those boxes only (what was typed since stays).
  const [undo, remember] = useChoiceUndo<{ kind: string; taken: Record<string, string | number | boolean | null>; words: string }>(KIND_UNDO);
  const names = workMakers(state.project ?? undefined, componentTypeName('greatWork', component, prefix)).names.length;
  const choose = (type: string, undoing = false) => {
    // Choosing the kind it had again brings its boxes back, as Undo does.
    const reads = greatWorkKind(type)?.reads ?? [];
    // Every box a change of kind took out waits for a kind that uses it, whichever kinds were tried between.
    const back = Object.fromEntries(Object.entries(undo?.taken ?? {}).filter(([col]) => reads.includes(col)));
    const cols = { ...p.cols, ...Object.fromEntries(Object.entries(back).filter(([col]) => !isSet(p.cols[col]))) };
    // The boxes the new kind never reads (GREAT_WORK_KINDS `reads`) go with the old kind, and the note says which, with
    // Undo; its words stay (a text is kept until removed).
    const gone = undoing ? [] : KIND_ONLY_COLUMNS.filter((col) => !reads.includes(col) && isSet(cols[col]));
    const next: Record<string, string | number | boolean | null> = { ...cols, GreatWorkClassType: type };
    for (const col of gone) delete next[col];
    const one = (greatWorkKind(type)?.one ?? 'it').replace(/^./, (ch) => ch.toUpperCase());
    const words = [
      ...(gone.length ? [`${one} does not use ${gone.map((col) => `“${wordsOf('GreatWorks', col).label}”`).join(' or ')}, so ${gone.length === 1 ? 'it was' : 'they were'} removed.`] : []),
      // A name carrying it stays, and the game lets it, but no Great Person of the game makes this kind (validation says so).
      ...(names > 0 && !carriedKind(type) ? [`${names === 1 ? 'The name of a Great Person still carries' : 'Names of Great People still carry'} it, but none of the game’s Great People makes ${greatWorkKind(type)?.one ?? 'this kind'}: see “${L('carriedBy').label}”.`] : []),
    ].join(' ');
    const taken = { ...Object.fromEntries(Object.entries(undo?.taken ?? {}).filter(([col]) => !(col in back))), ...Object.fromEntries(gone.map((col) => [col, cols[col]!])) };
    if (undoing) remember(Object.keys(taken).length ? { kind: current, taken, words: '' } : null);
    // An arrow key goes through several kinds at once: what an earlier one took out stays on offer while this one takes nothing.
    else if (undo && undo.kind !== type && !gone.length && Object.keys(taken).length) remember({ ...undo, taken, words: words || undo.words });
    else remember({ kind: current, taken, words });
    p.setCols(next);
  };
  const back = (e: { currentTarget: HTMLElement }) => {
    if (!undo) return;
    // Focus on the card of the kind it goes back to (the Undo button goes).
    e.currentTarget.closest('[data-field="GreatWorkClassType"]')?.querySelector<HTMLInputElement>(`input[aria-label="${greatWorkKind(undo.kind)?.label ?? ''}"]`)?.focus();
    choose(undo.kind, true);
  };
  return (
    <Field compound label={words.label} fieldKey="GreatWorkClassType" hint={words.hint}>
      <div className="rj-choices">
        {GREAT_WORK_KINDS.map((k) => (
          <ChoiceCard key={k.type} group={`great-work-kind-${component.id}`} label={k.label} hint={k.hint} checked={current === k.type} onChoose={() => choose(k.type)} />
        ))}
      </div>
      {current && !greatWorkKind(current) && (
        // A value no card shows (a hand edit): said, so it can be replaced by choosing a card.
        <p className="rj-note"><Terms>It holds “{current}”, which is not a kind of Great Work. Choose one above.</Terms></p>
      )}
      <p className="rj-note" role="status">{undo?.words}</p>
      {undo && undo.kind !== current && greatWorkKind(undo.kind) && (
        <p className="rj-note">
          <Terms><button type="button" className="rj-btn rj-secondary rj-small" onClick={back}>
            Undo: put back {greatWorkKind(undo.kind)!.label.toLowerCase()}
          </button></Terms>
        </p>
      )}
    </Field>
  );
}

/** Its Great Person by kind: the game's (the Great Writer for a writing) and this mod's new units based on it. */
function carriers(p: HookProps, components: readonly ModComponent[]): { value: string; label: string }[] {
  const person = greatWorkKind(kindOf(p))?.carrier;
  if (!person) return [];
  const own = components.filter((c) => isNew(c, 'unit') && c.row.new === person.unit).map((c) => ({ value: `item:${c.id}`, label: `${c.name.trim() || 'Unnamed'} (this mod)` }));
  return [{ value: `game:${person.unit}`, label: `The game’s ${person.words}` }, ...own];
}

/** "How it reaches a game": what makes it now, with Open on each, and a name on a Great Person added from here. */
function CarriedBy({ p }: { p: HookProps }) {
  const { state, dispatch } = useAppState();
  const prefix = useTypePrefix();
  const component = workOf(p);
  const components = state.project?.components ?? [];
  const type = componentTypeName('greatWork', component, prefix);
  const ctx = { project: state.project ?? undefined, prefix };
  const makers = workMakers(ctx.project, type, ctx);
  const lines = greatWorkWhereWords(component, makers, ctx);
  const kind = greatWorkKind(kindOf(p));
  const hidden = kindOf(p) === WRITING && isOn(component.columns.ArchaeologyOnly);
  const choices = carriers(p, components);
  const [whose, setWhose] = useState('');
  const [name, setName] = useState('');
  const [said, setSaid] = useState('');
  // The chosen Great Person while it is still one of this kind's (a change of kind changes the choices).
  const target = choices.some((ch) => ch.value === whose) ? whose : (choices[0]?.value ?? '');
  const open = (id: string, names: boolean) => {
    dispatch({ type: 'select', selection: id });
    if (names) requestGoTo(NAMES, id);
  };
  // Each item that makes it, once: a holder of names opens on its names, a building on its own editor.
  const holders = [
    ...makers.names.map((n) => ({ id: n.componentId, item: n.item, names: true })),
    ...makers.buildings.map((b) => ({ id: b.componentId, item: b.item, names: false })),
  ].filter((h, i, all) => all.findIndex((x) => x.id === h.id) === i);
  const add = (button: HTMLElement) => {
    // The button is disabled once the name box is emptied: focus goes back to the name box, ready for another name.
    button.closest('.field-row')?.querySelector<HTMLElement>('input')?.focus();
    const words = name.trim();
    if (!words || !target) return;
    const row = { UniqueName: words, GreatWorkType: type };
    const [how, which] = [target.slice(0, target.indexOf(':')), target.slice(target.indexOf(':') + 1)];
    // The item that holds the name: this mod's own unit, else its last change to the game's Great Person, else a new change.
    const holder = how === 'item' ? components.find((c) => c.id === which) : [...components].reverse().find((c) => isTweak(c) && c.area === 'unit' && c.row.existing === which);
    const taken = (holder?.lists?.[NAMES]?.added ?? []).some((r) => String(r.UniqueName).trim().toLowerCase() === words.toLowerCase());
    if (taken) {
      setSaid(`${quotedName(words)} is already one of the names of ${quotedName(holder!.name)}. Choose another name.`);
      return;
    }
    if (holder) {
      const edit = holder.lists?.[NAMES];
      dispatch({ type: 'updateComponent', id: holder.id, patch: { lists: withChildEdit(holder.lists, NAMES, { ...(edit ?? {}), added: [...(edit?.added ?? []), row] }) } });
      setSaid(`Added ${quotedName(words)} to the names of ${holder.name.trim() || 'Unnamed'}.`);
    } else {
      const change = newTweak(autoTweakName('unit', which));
      change.row = { existing: which };
      change.lists = { [NAMES]: { added: [row] } };
      dispatch({ type: 'addComponent', component: change, keepSelection: true });
      setSaid(`Added ${quotedName(words)} to the names of the game’s ${kind?.carrier?.words ?? 'Great Person'}, in a new change, ${quotedName(change.name)}, which is now under Your mod.`);
    }
    setName('');
  };
  const w = L('carriedBy');
  return (
    <Field compound label={w.label} fieldKey="carriedBy" hint={w.hint}>
      {lines.map((l) => (
        <p key={l} className="rj-note">
          {l}
        </p>
      ))}
      {holders.length > 0 && (
        // The items that make it, each opened in place of this one (the lines above say how each makes it).
        <ul className="fc-keeps-list">
          {holders.map((h) => (
            <li key={h.id}>
              <button type="button" className="rj-text-btn" onClick={() => open(h.id, h.names)}>
                Open {h.item}
              </button>
            </li>
          ))}
        </ul>
      )}
      {kind?.carrier && !hidden && (
        // Enter in the name box gives the name, as the button does.
        <div
          className="field-row rj-form-grid rj-auto"
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement) || !name.trim()) return;
            e.preventDefault();
            const button = e.currentTarget.querySelector<HTMLButtonElement>('button:not(.rj-help)');
            if (button) add(button);
          }}
        >
          <Field label={`Name of the ${kind.carrier.words}`}><TextInput value={name} label={`Name of the ${kind.carrier.words} who carries it`} onChange={(v) => { setName(v); setSaid(''); }} /></Field>
          {choices.length > 1 && <Field label="Whose name it is"><Select value={target} label="Whose name it is" options={choices} onChange={setWhose} /></Field>}
          <div className="rj-span-all"><button type="button" className="rj-btn rj-secondary" disabled={!name.trim()} onClick={(e) => add(e.currentTarget)}>
            Give it this name
          </button></div>
        </div>
      )}
      {kind?.carrier && !hidden && (
        <p className="rj-note">
          <Terms>The name joins the {possessive(kind.carrier.words)} names. A building of this mod can also give it free when built, under the building’s “Free Great Work when built”.</Terms>
        </p>
      )}
      <p className="rj-note" role="status">{said}</p>
    </Field>
  );
}

export const hooks: Record<string, Hook> = {
  'greatWork.intro': {
    render: () => (
      <>
        A new Great Work, like the Odyssey or the Rosetta Stone, for the game’s Great Work slots.{'\n'}Choose what kind it is first, then how it reaches a game: a
        Great Person whose name carries it, a building that gives it, or archaeologists who dig it up.
      </>
    ),
  },
  'greatWork.kind': { render: (p) => <KindCards p={p} /> },
  // Each kind's boxes, and any other kind's while they hold a value (so a value its kind ignores is seen and removed).
  // A painting's picture, which it must have; a writing's or music's, which it may; an artifact's only while it holds one
  // (so it can be seen and removed).
  'greatWork.picture': { when: (p) => kindOf(p) === PAINTING },
  'greatWork.ownPicture': { when: (p) => kindOf(p) !== PAINTING && (assetDrawn(workOf(p), 'image') || !!p.component.assets.image) },
  'greatWork.words': { when: (p) => !!greatWorkKind(kindOf(p))?.showsWords || textOf(p.component, 'Quote') !== '' },
  'greatWork.dig': { when: (p) => readsAny(p, ['ArtifactClassType', 'EraType']) },
  'greatWork.hidden': { when: (p) => readsAny(p, ['ArchaeologyOnly']) },
  // An artifact's boxes: the dig site to choose, the era with "no era" as its blank.
  'greatWork.choose': { useBox: () => ({ allowEmpty: 'Choose…' }) },
  'greatWork.era': { useBox: () => ({ allowEmpty: NO_ERA_WORDS, options: eraOptions() }) },
  'greatWork.carriedBy': { render: (p) => <CarriedBy p={p} /> },
};
