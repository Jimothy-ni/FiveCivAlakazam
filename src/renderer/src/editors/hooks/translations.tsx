/**
 * An item's "Other languages" section (placed at the end of the tab that holds its words by
 * src/core/schema/editorLayout.ts `withLanguagesTab`): every text the item writes (src/core/translationTexts.ts), one
 * entry per English and use, named by its box, the words of a list (city names, a leader's lines) under the list's
 * heading, with a box per ticked language. A translation is found by its text's role (types.ts `Translation`), so a
 * rename keeps it; one whose English changed is marked to review, one whose text is gone is listed to remove. The rules
 * are in src/core/languages.ts; the checks in src/core/validate/translations.ts, each with Go to on its text.
 */

import { useEffect, useMemo, useState, type FocusEvent } from 'react';
import type { ModComponent, Translation } from '../../../../core/types';
import {
  GAME_LANGUAGES,
  TEXT_GENDERS,
  gameLanguage,
  mergedTranslation,
  reviewedTranslation,
  translationOf,
  translationState,
  withoutTranslation,
  withTranslation,
  type GameLanguage,
  type TranslatableText,
  type TranslationPart,
  type TranslationVariant,
} from '../../../../core/languages';
import { shortened } from '../../../../core/format';
import { itemTranslatables } from '../../../../core/translationTexts';
import { useAnalysis } from '../../analysis';
import { useAppState } from '../../state';
import { Checkbox, Field, LazyDisclosure, RemoveButton, Select, TextArea } from '../../ui';
import { removeKeepingFocus } from '../shared/columns';
import { useFocusAfterRemove } from '../shared/fieldEditors';
import { UndoNote, useReplaced } from '../shared/choiceUndo';
import type { Hook, HookProps } from './index';
import { Terms } from '../../terms';

const GENDER_WORDS: Record<string, string> = { masculine: 'Masculine', feminine: 'Feminine', neuter: 'Neuter' };
const USE_WORDS: Record<TranslatableText['use'], string> = { words: 'as a name or text', adjective: 'as an adjective', abbreviation: 'as its abbreviation' };

type SetList = (next: ModComponent['translations']) => void;

/** One of an entry's translations in words: French “Allez”, German “Geh”; or that it has none. */
const variantWords = (v: TranslationVariant) =>
  v.translation
    ? Object.entries(v.translation.words)
        .filter(([code, w]) => gameLanguage(code) && w.trim() !== '')
        .map(([code, w]) => `${gameLanguage(code)!.name} “${shortened(w, 41)}”`)
        .join(', ') || 'only words in a language the game does not have'
    : 'no translation: the English shows';
const hasWords = (t: Translation | undefined) => !!t && Object.values(t.words).some((w) => w.trim() !== '');
const fieldOf = (text: TranslatableText) => `translations#${text.keys[0]!}`;

/** "3 of 19 translated, 1 in part": texts with words in every language in use, and those with words in some. */
const translatedWords = (all: number, some: number, complete: number): string =>
  `${complete} of ${all} translated${some > complete ? `, ${some - complete} in part` : ''}`;

function Translations({ p }: { p: HookProps }) {
  const { component, update } = p;
  const { analysis } = useAnalysis();
  const generated = analysis?.generated;
  const texts = useMemo(() => itemTranslatables(component, generated), [generated, component]);
  const list = component.translations ?? [];
  const translated = texts?.filter((t) => t.keys.some((k) => hasWords(translationOf(list, k)))).length ?? 0;
  // As the section's own count has it: a text still missing one of the languages in use is not done.
  const used = GAME_LANGUAGES.filter((l) => list.some((t) => (t.words[l.code] ?? '').trim() !== ''));
  const complete = texts?.filter((t) => used.length > 0 && used.every((l) => t.keys.every((k) => (translationOf(list, k)?.words[l.code] ?? '').trim() !== ''))).length ?? 0;
  const state = texts ? translationState(list, texts) : undefined;
  const set: SetList = (next) => update({ translations: next } as Partial<ModComponent>);
  const attention = (state?.orphans.length ?? 0) + (state?.changed.length ?? 0) + (state?.unknown.length ?? 0);
  return (
    <div data-fields="translations">
      <LazyDisclosure
        summary="Other languages"
        rememberKey="translations"
        countWords={texts && texts.length > 0 && translated > 0 ? translatedWords(texts.length, translated, complete) : undefined}
        defaultOpen={translated > 0 || attention > 0}
      >
        {() =>
          texts && state ? (
            <TranslationsBody texts={texts} list={list} state={state} set={set} />
          ) : (
            <p className="fc-note" data-field="translations">
              <Terms>Its texts cannot be listed until the problem above is fixed: the mod, or this item, cannot be written as it is. Its translations are kept.</Terms>
            </p>
          )
        }
      </LazyDisclosure>
    </div>
  );
}

/** The languages ticked in each item of the open project, by session and item. Never saved: a language with words in it is ticked by them. */
const tickedLanguages = new Map<string, ReadonlySet<string>>();

/** The section's body: the languages to translate into, every text with a box per language, and what needs a look. */
function TranslationsBody({ texts, list, state, set }: { texts: TranslatableText[]; list: Translation[]; state: ReturnType<typeof translationState>; set: SetList }) {
  const inUse = new Set(list.flatMap((t) => Object.entries(t.words).filter(([, w]) => w !== '').map(([code]) => code)));
  const focus = useFocusAfterRemove('.field-row > button[aria-label^="Remove"]');
  // What was ticked stays ticked when the tab or the item is left before a word is typed.
  const { state: { session, selection } } = useAppState();
  const ticks = `${session}:${selection}`;
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set([...inUse, ...(tickedLanguages.get(ticks) ?? [])]));
  useEffect(() => void tickedLanguages.set(ticks, picked), [ticks, picked]);
  const [onlyUntranslated, setOnlyUntranslated] = useState(false);
  // The texts the typist is in: kept listed under "untranslated only" while focus is inside them, so a text that becomes
  // translated as it is typed does not vanish under the typist; it goes once focus leaves it.
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  const hold = (id: string, on: boolean) =>
    setHeld((was) => {
      if (was.has(id) === on) return was;
      const next = new Set(was);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const shown = GAME_LANGUAGES.filter((l) => picked.has(l.code) || inUse.has(l.code));
  const pick = (code: string, on: boolean) =>
    setPicked((was) => {
      const next = new Set(was);
      if (on) next.add(code);
      else next.delete(code);
      return next;
    });
  // An entry is untranslated while a ticked language has no words for one of its roles (that one is written in English).
  const untranslated = (t: TranslatableText) => shown.some((l) => t.keys.some((k) => (translationOf(list, k)?.words[l.code] ?? '').trim() === ''));
  const listed = texts.filter((t) => !onlyUntranslated || untranslated(t) || held.has(fieldOf(t)));
  // The words of one list (city names, a leader's lines) under one heading, where the list first comes.
  const groups: { heading?: string | undefined; texts: TranslatableText[] }[] = [];
  for (const t of listed) {
    const g = t.list ? groups.find((x) => x.heading === t.box) : undefined;
    if (g) g.texts.push(t);
    else groups.push({ heading: t.list ? t.box : undefined, texts: [t] });
  }
  return (
    <div className="fc-groups" data-field="translations" ref={focus.ref}>
      <p className="fc-note">
        <Terms>A player whose game is set to another language reads these words in it, where you give them. A text you leave empty shows that player your
        English words. Every text is written in each language (its translation, else its English), so the game always finds one in the player’s
        language. A language shows only to a player who has it installed.</Terms>
      </p>
      <Field compound label="Languages you translate into" hint="Tick a language to add a box for it under each text. A language with words in it stays ticked.">
        <div className="fc-ticks">
          {GAME_LANGUAGES.map((l) => (
            <Checkbox key={l.code} label={l.name} checked={picked.has(l.code) || inUse.has(l.code)} onChange={(on) => pick(l.code, on)} />
          ))}
        </div>
      </Field>
      {texts.length === 0 && <p className="fc-note"><Terms>It writes no words yet: give it a name or a text first.</Terms></p>}
      {shown.length === 0 && texts.length > 0 && <p className="fc-note"><Terms>Tick a language above to translate its {texts.length === 1 ? 'one text' : `${texts.length} texts`}.</Terms></p>}
      {shown.length > 0 && texts.length > 0 && (
        <Checkbox label={`Show untranslated texts only (${texts.filter(untranslated).length} of ${texts.length})`} checked={onlyUntranslated} onChange={setOnlyUntranslated} />
      )}
      {shown.length > 0 &&
        groups.map((g, i) =>
          g.heading ? (
            <section key={`list-${g.heading}`} className="rj-field" aria-label={g.heading}>
              <h3>{g.heading}</h3>
              <p className="fc-note"><Terms>If you leave one empty, someone playing in that language sees the English.</Terms></p>
              {g.texts.map((t) => (
                <OneText key={t.keys[0]} text={t} languages={shown} list={list} state={state} set={set} hold={hold} inList />
              ))}
            </section>
          ) : (
            <OneText key={g.texts[0]!.keys[0] ?? i} text={g.texts[0]!} languages={shown} list={list} state={state} set={set} hold={hold} />
          )
        )}
      {state.orphans.length > 0 && (
        <section className="fc-note" aria-label="Translations of texts it no longer writes">
          <h3>Translations of texts it no longer writes</h3>
          <p>A list entry was removed or a box emptied, so these are not written. Remove each, or keep it while you put the text back.</p>
          {state.orphans.map((o, i) => (
            <div key={o.key} className="field-row rj-form-grid rj-auto" data-field={`translations#${o.key}`}>
              <p className="rj-words">
                For “{shortened(o.of, 61)}”:{' '}
                {Object.entries(o.words).filter(([, w]) => w !== '').map(([code, w]) => `${gameLanguage(code)?.name ?? 'a language the game does not have'}: ${w}`).join(' · ')}
              </p>
              <RemoveButton what={`the translation of “${o.of.slice(0, 40)}”`} onClick={() => { set(withoutTranslation(list, o.key)); focus.after(i); }} />
            </div>
          ))}
        </section>
      )}
      {state.unknown.length > 0 && (
        <section className="fc-note" aria-label="Words in a language the game does not have">
          <h3>Words in a language the game does not have</h3>
          <p>The project file holds these (changed by hand, or from another app). The game never shows them.</p>
          {state.unknown.map(({ translation, code }, i) => (
            <div key={`${translation.key}:${code}`} className="field-row rj-form-grid rj-auto" data-field={`translations#${translation.key}`}>
              <p className="rj-words">
                “{code}” for “{shortened(translation.of, 61)}”: {translation.words[code]}
              </p>
              <RemoveButton what={`the words in “${code}” for “${translation.of.slice(0, 40)}”`} onClick={() => { set(withoutTranslation(list, translation.key, code)); focus.after(state.orphans.length + i); }} />
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

/** One text: its English, then a box per language, and for a name its grammar in the languages that give names a gender. */
function OneText({
  text,
  languages,
  list,
  state,
  set,
  hold,
  inList,
}: {
  text: TranslatableText;
  languages: readonly GameLanguage[];
  list: Translation[];
  state: ReturnType<typeof translationState>;
  set: SetList;
  hold: (id: string, on: boolean) => void;
  inList?: boolean;
}) {
  const entry = text.keys.map((k) => translationOf(list, k)).find(Boolean);
  const long = text.of.includes('\n') || text.of.length > 80;
  const where = `${text.box ?? 'Words 5CAM fills in while a box is empty'}${text.shared ? ` (${USE_WORDS[text.use]})` : ''}`;
  const gendered = languages.filter((l) => l.gender);
  // A name's grammar goes with what the text is (a name), not with how tall its box is.
  const name = !!text.name && gendered.length > 0;
  const changed = state.changed.find((c) => c.text === text);
  const divergent = state.divergent.find((d) => d.text === text);
  const id = fieldOf(text);
  const left = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hold(id, false);
  };
  const edit = (code: string, part: TranslationPart) => set(withTranslation(list, text.keys, text.of, code, part));
  const blanks = Object.keys(text.shape?.blanks ?? {});
  // Choosing one translation for all its roles takes the others out: they can be put back.
  const own = (from: Translation[] | undefined) => Object.fromEntries(text.keys.flatMap((k) => { const t = translationOf(from, k); return t ? [[k, t]] : []; })) as Record<string, Translation>;
  const merged = useReplaced(Symbol.for(`one translation for all of ${id}`), own(list));
  const mergeInto = (chosen: Translation | undefined) => {
    const next = mergedTranslation(list, text.keys, chosen);
    merged.replace(own(next), 'The other translations of this text were removed.');
    set(next);
  };
  return (
    <section className="rj-field fc-one-text" aria-label={inList ? text.of : where} data-field={id} onFocus={() => hold(id, true)} onBlur={left}>
      {!inList && <h3>{where}</h3>}
      <p className="rj-words" style={{ whiteSpace: 'pre-line' }}>
        {text.of}
      </p>
      {changed && (
        <div className="rj-notice rj-warn">
          <p className="rj-words">
            {text.box ? 'Its English' : 'The text 5CAM fills in'} has changed since you translated it. It was “{changed.was}”. Check the translation, then keep it.
          </p>
          <button type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => removeKeepingFocus(e.currentTarget, () => set(reviewedTranslation(list, text.keys, text.of)))}>
            Keep the translation
          </button>
        </div>
      )}
      {divergent && (
        <div className="rj-notice rj-warn">
          <p className="rj-words">
            {text.keys.length} texts have this English but different translations: {divergent.variants.map(variantWords).join('; ')}. Each is written as it is, but the boxes below show only the first. Choose one for all of them, or type the translation again (what you type is written for all of them).
          </p>
          {divergent.variants.map((v) => (
            <button key={v.keys[0]} type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => removeKeepingFocus(e.currentTarget, () => mergeInto(v.translation))}>
              {v.translation ? `Use ${variantWords(v)} for all` : 'Leave them all in English'}
            </button>
          ))}
        </div>
      )}
      <UndoNote
        said={merged.said}
        button="Undo: put back the others"
        onUndo={(button) =>
          removeKeepingFocus(button, () => {
            const back = merged.back();
            set([...list.filter((t) => !text.keys.includes(t.key)), ...text.keys.flatMap((k) => (back[k] ? [back[k]] : []))]);
          })
        }
      />
      {languages.map((l) => {
        const value = entry?.words[l.code] ?? '';
        // What the game reads as one line (a name, an adjective) stays on one, but a line break it already has is its author's.
        const onChange = (words: string) => edit(l.code, { words: text.oneLine && !/\n|\[NEWLINE\]/i.test(value) ? words.replace(/\s*\n\s*/g, ' ') : words });
        // A list's rows share one note under its heading; a text of its own says it at its box.
        const hint = [value === '' && !inList ? `If you leave this empty, someone playing in ${l.name} sees the English above.` : '', blanks.length ? `Keep its blanks (${blanks.join(', ')}) as they are: the game fills them in.` : '']
          .filter(Boolean)
          .join(' ');
        return (
          <Field key={l.code} optional label={l.name} hint={hint || undefined}>
            {/* A list's rows are told apart by their English, for a screen reader. */}
            {long ? (
              <TextArea value={value} onChange={onChange} rows={Math.min(8, text.of.split('\n').length + 1)} {...(inList ? { label: `${l.name}: ${text.of}` } : {})} />
            ) : (
              // Its translation may be longer than the English: the box grows with it.
              <TextArea grows value={value} onChange={onChange} {...(inList ? { label: `${l.name}: ${text.of}` } : {})} />
            )}
          </Field>
        );
      })}
      {name && (
        <LazyDisclosure
          summary="Grammar of a name"
          countWords={(() => {
            const n = gendered.filter((l) => entry?.gender?.[l.code] || entry?.plural?.[l.code]).length;
            return n ? `given in ${n} ${n === 1 ? 'language' : 'languages'}` : undefined;
          })()}
          defaultOpen={false}
        >
          {() => (
            <>
              <p className="fc-note">
                <Terms>Some languages build the game’s sentences around a name (for example French “le” or “la”, “l’” before a vowel), from its gender and
                whether it is plural. Leave a gender empty and the game treats the name as neuter. Not tried in a game yet.</Terms>
              </p>
              {gendered.map((l) => (
                <div key={l.code} className="field-row rj-form-grid rj-auto fc-language-row">
                  <Field optional label={`Gender in ${l.name}`} hint="(Modders: Gender and Plurality columns)">
                    <Select
                      value={entry?.gender?.[l.code] ?? ''}
                      allowEmpty="None given"
                      options={TEXT_GENDERS.map((g) => ({ value: g, label: GENDER_WORDS[g]! }))}
                      onChange={(gender) => edit(l.code, { gender })}
                    />
                  </Field>
                  {l.articles && (
                    <Field optional label={`Article in ${l.name}`} hint={entry?.gender?.[l.code] ? undefined : 'Choose its gender first: the game reads this with it.'}>
                      <Select
                        value={entry?.article?.[l.code] ?? ''}
                        allowEmpty="As usual"
                        options={l.articles.map((a) => ({ value: a.id, label: a.label }))}
                        onChange={(article) => edit(l.code, { article })}
                      />
                    </Field>
                  )}
                  <Checkbox label={`A plural word in ${l.name}`} checked={!!entry?.plural?.[l.code]} onChange={(plural) => edit(l.code, { plural })} />
                </div>
              ))}
            </>
          )}
        </LazyDisclosure>
      )}
    </section>
  );
}

export const hooks: Record<string, Hook> = {
  translations: { render: (p) => <Translations p={p} /> },
};
