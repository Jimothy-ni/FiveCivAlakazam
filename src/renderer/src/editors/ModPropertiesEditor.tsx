/**
 * Mod properties: how the mod appears in Civilization V's Mods screen. One page:
 * About your mod and Compatibility open (with What players need: the expansions
 * and packs it requires), then Pictures, Keyboard shortcuts (every key this mod
 * sets and what shares it, ./KeyboardShortcuts.tsx) and Advanced (the mod id, the
 * identifier prefix, other mods it needs or conflicts with).
 */

import { flushSync } from 'react-dom';
import { trackFile } from '../exportsInFlight';
import { useSayIfGone } from '../sayIfGone';
import { WORDS } from '../../../core/vocabulary';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAppState } from '../state';
import { ADD_TO_MOD } from '../addChoices';
import { useAnalysis } from '../analysis';
import { normalizeTypePrefix } from '../../../core/ids';
import { useFocusAfterRemove } from './shared/fieldEditors';
import type { ModProperties, ModRelation, ModRelationTarget, ModRelationship, PackageChoice, PackageId } from '../../../core/types';
import { Checkbox, ChoiceCard, EntryForm, Field, foldSearch, SEARCHABLE_THRESHOLD, LazyDisclosure, NumberInput, Path, Select, TextArea, TextInput } from '../ui';
import { UndoNote, useKept } from './shared/choiceUndo';
import { stillAsLeft } from './shared/undoing';
import { ChoiceGroup, EditorShell, requestGoTo } from './shared';
import { cleanGuid, DLC_PACKAGES, handRequired, packageByGuid, packageChoice, type DlcPackage, type PackageReason } from '../../../core/schema/packages';
import { plural } from '../../../core/format';
import { failureWords } from '../../../core/failureWords';
import { DEFAULT_PICTURE_FILES, PICTURE_FILES_CHOICES } from '../../../core/art/artFormat';
import { KeyboardShortcuts } from './KeyboardShortcuts';
import { hasScriptEffects } from '../../../core/gameplay';
import { SCRIPT_WORDS } from '../../../core/schema/ruleWords';
import { BLANK_HIGHEST, BLANK_LOWEST, HIGHEST_VERSION } from '../../../core/modinfo';
import { changeRule, pickedRule, ruleKey, type PickedMod } from '../../../core/modRules';
import { editedRule, ownSpelling, otherModColumnLabel, otherModName, otherModTableLabel, type OtherModSchema } from '../../../core/otherMods';
import { notOffered, offeredTable } from '../../../core/otherModItems';
import { newGuid } from '../../../core/ids';
import { isModId } from '../../../core/validate';
import { otherModUses } from '../../../core/validate/otherMods';
import { Terms } from '../terms';

const RELATION_OPTIONS = [
  { value: 'dependency', label: 'Needs it' },
  { value: 'reference', label: 'Loads after it, if it is installed' },
  { value: 'block', label: 'Cannot be used with it' },
];
const TARGET_OPTIONS = [
  { value: 'mod', label: 'A mod' },
  { value: 'dlc', label: 'A download (DLC)' },
];


type VersionLimits = Pick<ModRelationship, 'minVersion' | 'maxVersion'>;

/** The limits a rule lost, in words, with their verb: "versions 2 to 3 were". */
function limitWords({ minVersion, maxVersion }: VersionLimits): string {
  if (minVersion === undefined) return `highest version (${maxVersion}) was`;
  return maxVersion === undefined ? `lowest version (${minVersion}) was` : `versions ${minVersion} to ${maxVersion} were`;
}

// What an Undo of the rules gives back, kept while the project is open.
const POINTED = Symbol('rules pointed elsewhere');
const DROPPED = Symbol('versions dropped');
const REMOVED = Symbol('rules removed');

/** What a read of a mod says beyond what it adds. */
/** `before`: what it was about before that, gone back to next. */
interface Pointed { was: ModRelationship; left: ModRelationship; /** Made by an Undo: undone again, it is offered in turn too. */ turn?: boolean; before?: Pointed | undefined }
interface ReadNotes {
  lost: string[];
  buildsOn: string[];
  loadsAfter: string[];
}
const NOTHING_READ: ReadNotes = { lost: [], buildsOn: [], loadsAfter: [] };

/** The last read asked for each rule (by its key): one that ends after a later one was asked for is dropped, though the page was left between. */
const latestRead = new Map<number, symbol>();

/**
 * The .modinfo's Dependencies / References / Blocks: other mods (or downloads)
 * this one needs, loads after, or cannot be used with. A mod is picked from its
 * .modinfo in the MODS folder (inspectMod); typing its id stays as a fallback.
 */
function ModRelationshipsEditor({ value, edit }: { value: ModRelationship[]; edit: (change: (rules: ModRelationship[]) => ModRelationship[]) => void }) {
  const change = (key: number, to: (r: ModRelationship) => ModRelationship) => edit((rules) => changeRule(rules, key, to));
  // A rule pointed at another mod drops what was read of the one before (otherMods.ts editedRule).
  const update = (r: ModRelationship, patch: Partial<ModRelationship>) => {
    const key = ruleKey(r);
    const next = editedRule(r, patch);
    if (r.learned && !next.learned) setPointed((p) => ({ ...p, [key]: { was: r, left: next, before: p[key] } }));
    // The id is typed letter by letter: what the rule was about stays on offer meanwhile.
    else if ('id' in patch || 'target' in patch) setPointed((p) => (p[key] ? { ...p, [key]: { ...p[key], left: { ...p[key].left, ...patch } } } : p));
    change(key, (now) => editedRule(now, patch));
  };
  /** What a rule was before it was pointed at something else, by its key: the mod, and what was read of it, can be put back. */
  const [pointed, setPointed] = useKept<Record<number, Pointed>>(POINTED, {}, 'mod rules');
  const latest = useRef(value);
  useEffect(() => { latest.current = value; });
  const add = () => {
    const made: ModRelationship = { relation: 'dependency', target: 'mod', id: '', title: '' };
    edit((rules) => [...rules, made]);
  };
  const focus = useFocusAfterRemove('.fc-entry-form > .rj-head > button');
  const [modsFolder, setModsFolder] = useState<string | null>(null);
  const sayIfGone = useSayIfGone();
  // What is said under a rule goes by its key, not its place, which moves when a rule above is removed.
  const [pickError, setPickError] = useState<{ key: number; text: string } | null>(null);
  /** The versions a rule lost when it was pointed at a download instead of a mod, or back: offered again. */
  const [dropped, setDropped] = useKept<Record<number, VersionLimits>>(DROPPED, {}, 'mod rules');
  // What a mod read again no longer adds, and the mods a mod that adds nothing builds on: said under its
  // rule, kept by the mod's id.
  const [readNotes, setReadNotes] = useState<Record<string, ReadNotes>>({});
  useEffect(() => {
    let live = true;
    void window.fiveCam?.detectModsFolders?.()?.then((found) => live && setModsFolder(found[0] ?? null)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const setLimits = (r: ModRelationship, limits: { minVersion?: number | null; maxVersion?: number | null }) =>
    change(ruleKey(r), (now) => {
      const next = { ...now };
      for (const [key, v] of Object.entries(limits) as ['minVersion' | 'maxVersion', number | null][]) {
        if (v === null) delete next[key];
        else next[key] = v;
      }
      return next;
    });
  const setTarget = (r: ModRelationship, target: ModRelationTarget) => {
    if (r.minVersion !== undefined || r.maxVersion !== undefined) {
      const { minVersion, maxVersion } = r;
      setDropped((d) => ({ ...d, [ruleKey(r)]: { ...(minVersion !== undefined ? { minVersion } : {}), ...(maxVersion !== undefined ? { maxVersion } : {}) } }));
    }
    update(r, { target });
  };
  // A rule nothing was filled in on is not worth taking back, nor worth losing the one before it for.
  const saysSomething = (r: ModRelationship) => !!(r.id.trim() || r.title?.trim() || r.learned || r.minVersion !== undefined || r.maxVersion !== undefined);
  /** Whether a rule holds something typed after `left`, but for what the mod does with it. */
  const typedSince = (left: ModRelationship, now: ModRelationship) => stillAsLeft({ ...left, relation: 0 }, { ...now, relation: 0 }, { ...now, relation: 0 }).length > 0;
  /** The rules removed and their places, each until it is put back: it can hold what was read of a mod. */
  const [removed, setRemoved] = useKept<{ rule: ModRelationship; at: number }[]>(REMOVED, [], 'mod rules');
  const offered = removed.filter(({ rule }) => !rule.id.trim() || !value.some((r) => r.target === rule.target && cleanGuid(r.id) === cleanGuid(rule.id)));
  const forget = (key: number) => setDropped((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== String(key))));
  /**
   * Pick a mod's .modinfo (the picker opens in the MODS folder) and take its id and title, and what its database files
   * add: its settings are then offered on the items they belong to, and its version becomes the lowest this
   * mod accepts. Reading can take a while: only the last read asked for a rule counts, and it changes the rule as it is
   * by then (modRules.ts pickedRule).
   */
  const choose = async (asked: ModRelationship): Promise<string | void> => {
    const key = ruleKey(asked);
    const ticket = Symbol('read');
    const earlier = latestRead.get(key);
    latestRead.set(key, ticket);
    setPickError(null);
    let mod: (PickedMod & { notes: Omit<ReadNotes, 'lost'> }) | { name: string } | null = null;
    let failed = false;
    let why = '';
    try {
      if (window.fiveCam?.learnMod) {
        const read = await window.fiveCam.learnMod();
        // Its id as its own .modinfo spells it (case kept, as the game's own ids are: game test G516 asks whether case matters).
        mod = read && (read.id ? { id: read.id, name: read.name, learned: read.learned, notes: { buildsOn: read.buildsOn ?? [], loadsAfter: read.loadsAfter ?? [] } } : { name: read.name });
      } else {
        const inspection = (await window.fiveCam?.inspectMod?.())?.inspection;
        mod = inspection ? (inspection.id ? { id: ownSpelling(inspection.id), name: inspection.name, notes: { buildsOn: [], loadsAfter: [] } } : { name: inspection.name }) : null;
      }
    } catch (err) {
      failed = true;
      // Why, when it is said in words (too large, too slow), not a system's own code ("ENOENT: …").
      const { said } = failureWords(err);
      if (said) why = `${said} `;
    }
    if (latestRead.get(key) !== ticket) return;
    // Closed without a mod: a read still running for the rule counts again.
    if (!mod && !failed && earlier) latestRead.set(key, earlier);
    else latestRead.delete(key);
    if (failed) {
      const text = `5CAM could not read the mod. ${why}Choose its .modinfo file again or type its id.`;
      setPickError({ key, text });
      sayIfGone(text);
      return text;
    }
    if (!mod) return;
    if (!('id' in mod)) {
      const text = `${mod.name || 'That mod'} does not record an id in its files, so it cannot be named here. Type its id if you know it.`;
      setPickError({ key, text });
      sayIfGone(text);
      return text;
    }
    const picked = mod;
    const before = latest.current.find((x) => ruleKey(x) === key);
    if (before && before.id.trim() && cleanGuid(before.id) !== cleanGuid(picked.id)) {
      const left = pickedRule(before, asked, picked);
      if (left !== before) setPointed((p) => ({ ...p, [key]: { was: before, left, before: p[key] } }));
    }
    // Drawn at once: closing waits for this read, and saves what it finds here.
    flushSync(() => change(key, (now) => pickedRule(now, asked, picked)));
    if (picked.learned) {
      const lost = asked.learned && cleanGuid(asked.id) === cleanGuid(picked.id) ? lostSettings(asked.learned, picked.learned) : [];
      setReadNotes((n) => ({ ...n, [cleanGuid(picked.id)]: { lost, ...picked.notes } }));
    }
  };
  return (
    <div className="relationship-list" ref={focus.ref}>
      {value.map((r, i) => {
        // One of the game's expansions or packs: What players need chooses it (a rule that it is needed counts as Always require there).
        const known = r.target === 'dlc' ? packageByGuid(r.id) : undefined;
        const n = i + 1;
        const key = ruleKey(r);
        const lost = dropped[key];
        const earlier = pointed[key];
        const open = earlier ? stillAsLeft({ ...earlier.was }, { ...earlier.left }, { ...r }) : [];
        const goBack = open.includes('id') || open.includes('learned') || open.includes('target') ? earlier : undefined;
        const wasName = goBack && (goBack.was.title?.trim() || goBack.was.id.trim());
        return (
          // data-field: a problem with this rule leads here (validation gives its place).
          <EntryForm key={key} title={`Rule ${n}`} what={`rule ${n}`} fieldKey={`modRelationships#${i}`}
            onRemove={() => { if (saysSomething(r)) setRemoved((all) => [...all, { rule: r, at: i }]); edit((rules) => rules.filter((x) => ruleKey(x) !== key)); focus.after(i); }}
            after={<>
            <span className="rj-error" role="status">{pickError?.key === key && pickError.text}</span>
            {!goBack && lost && r.minVersion === undefined && r.maxVersion === undefined && (
              <span className="rj-note" role="status">
                Its {limitWords(lost)} removed when you changed what the rule is about.{' '}
                <button type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => {
                  e.currentTarget.closest('.fc-entry-form')?.querySelector<HTMLElement>(`[aria-label$="${lost.minVersion === undefined ? 'highest' : 'lowest'} version"]`)?.focus();
                  setLimits(r, lost);
                  forget(key);
                }}>
                  Undo: put back the {lost.minVersion === undefined || lost.maxVersion === undefined ? 'version' : 'versions'}
                </button>
              </span>
            )}
            <UndoNote
              said={goBack && `This rule was about ${wasName}${goBack.was.learned ? ', with the settings 5CAM had read from it' : ''}.`}
              button={`Undo: put back ${wasName}`}
              onUndo={(button) => {
                button.closest('.fc-entry-form')?.querySelector<HTMLElement>('select, input')?.focus();
                // Its name, versions and what was read are of one mod: they come back together, never beside those of
                // another. What was typed about the other mod since is offered in turn.
                const back: ModRelationship = { ...goBack!.was, relation: r.relation };
                const typed = saysSomething(r) && (goBack!.turn || typedSince(goBack!.left, r));
                change(key, () => back);
                setPointed((p) => {
                  const rest = Object.fromEntries(Object.entries(p).filter(([k]) => k !== String(key)));
                  // The one before it next; what this takes out comes after every one of them.
                  const last: Pointed | undefined = typed ? { was: r, left: back, turn: true } : undefined;
                  const chain = (x: Pointed | undefined, left: ModRelationship): Pointed | undefined => (x ? { ...x, left, before: chain(x.before, x.was) } : last && { ...last, left });
                  const next = chain(goBack!.before, back);
                  return next ? { ...rest, [key]: next } : rest;
                });
                forget(key);
              }}
            />
            {r.target === 'mod' && r.learned && <LearnedSummary rule={r} notes={readNotes[cleanGuid(r.id)] ?? NOTHING_READ} />}
            {/* A pack that is needed is chosen under What players need; the other kinds of rule are written as they are. */}
            {known && r.relation === 'dependency' && (
              <span className="rj-note">
                <Terms>Remove this rule, then choose Always require for {known.name} under What players need (Compatibility).
                {r.minVersion !== undefined || r.maxVersion !== undefined ? ' Or keep this rule if you need its version numbers.' : ''}</Terms>
              </span>
            )}
            </>}>
            <Field label="What this mod does">
              <Select label={`Rule ${n}: what this mod does`} value={r.relation} onChange={(v) => update(r, { relation: v as ModRelation })} options={RELATION_OPTIONS} />
            </Field>
            <Field label="With what">
              <Select label={`Rule ${n}: with what`} value={r.target} onChange={(v) => setTarget(r, v as ModRelationTarget)} options={TARGET_OPTIONS} />
            </Field>
            {r.target === 'mod' && (
              <div className="rj-span-all"><button type="button" className="rj-btn rj-secondary rj-small" onClick={() => trackFile(choose(r))}>
                Choose an installed mod…
              </button></div>
            )}
            {r.target === 'mod' && (
              <Field label="Mod name">
                <TextInput label={`Rule ${n}: mod name`} value={r.title ?? ''} onChange={(title) => update(r, { title })} placeholder="Its name in the Mods list" />
              </Field>
            )}
            <div className="rj-span-all">
              <Field label={r.target === 'dlc' ? 'Download id (or type it)' : 'Mod id (or type it)'}>
                <TextInput label={`Rule ${n}: ${r.target === 'dlc' ? 'download' : 'mod'} id (or type it)`} value={r.id} onChange={(id) => { update(r, { id }); setPickError((e) => (e?.key === key ? null : e)); }} placeholder="For example, 1A2B3C4D-…" />
              </Field>
            </div>
            <Field label="Lowest version">
              <NumberInput label={`Rule ${n}: lowest version`} value={r.minVersion ?? null} allowEmpty integer min={0} max={HIGHEST_VERSION} placeholder={`${BLANK_LOWEST} if empty`} onChange={(v) => setLimits(r, { minVersion: v })} />
            </Field>
            <Field label="Highest version">
              <NumberInput label={`Rule ${n}: highest version`} value={r.maxVersion ?? null} allowEmpty integer min={0} max={HIGHEST_VERSION} placeholder={`${BLANK_HIGHEST} if empty`} onChange={(v) => setLimits(r, { maxVersion: v })} />
            </Field>
          </EntryForm>
        );
      })}
      {/* Not one about a mod another rule names by now: that is the newer choice. One with nothing to say stands here from the start, so the first is announced too. */}
      {(offered.length ? offered : [undefined]).map((gone) => {
        const { rule, at } = gone ?? {};
        const about = rule && (rule.title?.trim() || packageByGuid(rule.id)?.name || rule.id.trim() || 'no mod yet');
        return (
          <UndoNote key={rule ? ruleKey(rule) : 'none'}
            said={rule && `Removed the rule about ${about}.`}
            button={offered.length > 1 ? `Undo: put back the rule about ${about}` : 'Undo: put back the rule'}
            onUndo={(button) => {
              button.closest('.relationship-list')?.querySelector<HTMLElement>('.rj-add')?.focus();
              edit((rules) => [...rules.slice(0, at), rule!, ...rules.slice(at)]);
              setRemoved((all) => all.filter((x) => x !== gone));
            }}
          />
        );
      })}
      <button type="button" className="rj-add" onClick={add}>
        Add a rule
      </button>
      <p className="rj-note">
        <Terms>“Choose an installed mod…” opens {modsFolder ? <><Path at={modsFolder} />: go</> : 'a window to find your MODS folder in: go there, then'} into the mod’s folder and choose the one
        file the window lets you pick there, and its id and name are filled in, with the settings it adds to the game: they are then offered on
        the items they belong to, under “From” and the mod’s name. You can also type the id.</Terms>
      </p>
    </div>
  );
}

/** The settings `before` added that `after` does not, in words ("Game speeds: Example column"). */
function lostSettings(before: OtherModSchema, after: OtherModSchema): string[] {
  const cols = before.columns.filter((c) => !after.columns.some((a) => a.table === c.table && a.column === c.column)).map((c) => `${otherModTableLabel(c.table)}: ${otherModColumnLabel(c.column)}`);
  const tables = before.tables.filter((t) => !after.tables.some((a) => a.table === t.table)).map((t) => otherModTableLabel(t.table));
  return [...cols, ...tables];
}

/**
 * What 5CAM read of a mod: what it adds and where each is offered, what it adds that no box offers and why,
 * whether it was read whole, what a newer version no longer has, and, for a mod adding nothing, the mods it builds on.
 */
function LearnedSummary({ rule, notes: { lost, buildsOn, loadsAfter } }: { rule: ModRelationship; notes: ReadNotes }) {
  const l = rule.learned!;
  const name = otherModName(rule);
  const skipped = notOffered(l);
  const offeredCols = l.columns.filter((c) => offeredTable(c.table));
  const kinds = new Set(offeredCols.map((c) => c.table)).size;
  const shared = l.tables.filter((t) => t.ifNotExists).map((t) => otherModTableLabel(t.table));
  const adds = [
    offeredCols.length ? `${plural(offeredCols.length, 'setting', 'settings')} on ${plural(kinds, 'game list', 'game lists')}` : '',
    l.tables.length ? plural(l.tables.length, 'list of its own', 'lists of its own') : '',
  ].filter(Boolean);
  return (
    <div className="rj-note">
      <Terms><p>
        Read {l.version !== null ? `at version ${l.version}` : 'from its files'}: {adds.length ? `it adds ${adds.join(' and ')}` : 'it adds no settings 5CAM can offer'}.
        {offeredCols.length > 0 && ` Its settings are offered on the items and lists they belong to, under “From ${name}”.`}
        {l.tables.length > 0 && ` Add entries to its lists on the item they belong to. For a list that belongs to no item, choose “${ADD_TO_MOD}”, then “Add entries to another mod’s list”.`}
        {adds.length > 0 && ' 5CAM keeps what it read, so this project opens without the mod.'}
        {l.unread.length > 0 && ` ${plural(l.unread.length, 'file', 'files')} could not be read, so any settings there are not offered.`}
        {(l.unclear?.length ?? 0) > 0 && ' 5CAM could not follow everything it changes in the game’s lists.'}
      </p>
      {skipped.length > 0 && <p>Not offered: {skipped.map((x) => `${x.what} (${x.why})`).join('; ')}.</p>}
      {shared.length > 0 && <p>Shared between mods: {shared.join(', ')}. Another mod may make {shared.length === 1 ? 'it' : 'them'} first, with different settings. Use only the settings that every one of those mods has.</p>}
      {adds.length === 0 && buildsOn.length > 0 && (
        <p>It only changes what {buildsOn.join(' and ')} {buildsOn.length === 1 ? 'adds' : 'add'}: choose {buildsOn.length === 1 ? 'that mod' : 'those mods'} too, in a rule of {buildsOn.length === 1 ? 'its' : 'their'} own, to set {buildsOn.length === 1 ? 'its' : 'their'} settings.</p>
      )}
      {adds.length === 0 && loadsAfter.length > 0 && (
        <p>It loads after {loadsAfter.join(' and ')} when {loadsAfter.length === 1 ? 'that mod is' : 'those mods are'} on too, and does not need {loadsAfter.length === 1 ? 'it' : 'them'}.</p>
      )}
      {rule.relation === 'reference' && adds.length > 0 && (
        <p>This mod only loads after {name} when both are on. For players without it, the settings of it you use do nothing, and the rest of your mod should still work. Choose “Needs it” if this mod should not run without it.</p>
      )}
      {rule.relation === 'block' && adds.length > 0 && <p>This mod cannot be used with {name}, so none of its settings can be set.</p>}
      {lost.length > 0 && (
        <p role="status">
          This version no longer has: {lost.join('; ')}. Items that set {lost.length === 1 ? 'it now show a problem' : 'them now show problems'}.
        </p>
      )}</Terms>
    </div>
  );
}

/**
 * The other mods this mod needs, under What players need: each with the settings of it this mod's items
 * set, each a link to its box. The game's Mods screen does not turn the mod on without them (InstalledPanel.lua
 * 308-327).
 */
function OtherModsNeeded() {
  const { state, dispatch } = useAppState();
  const project = state.project!;
  const needed = (project.properties.modRelationships ?? []).filter((r) => r.relation === 'dependency' && r.target === 'mod');
  if (needed.length === 0) return null;
  const uses = otherModUses(project);
  return (
    <ul className="fc-packages" aria-label="Mods it needs">
      {needed.map((r, i) => {
        const its = uses.find((u) => u.id === r.id)?.uses ?? [];
        const name = otherModName(r);
        return (
          <li key={i}>
            <p>
              <strong>{name}</strong> (another mod). Required: {its.length ? `${plural(its.length, 'setting of it is', 'settings of it are')} set in this mod` : 'a rule under “If this mod needs another mod” (Advanced) says so'}.
              The game’s Mods screen should not let a player turn this mod on without it. Not tried in a game yet.
            </p>
            {its.length > 0 && (
              <ul aria-label={`What needs ${name}`}>
                {its.map((u, j) => (
                  <li key={j}>
                    <button type="button" className="rj-text-btn" onClick={() => {
                      dispatch({ type: 'select', selection: u.componentId });
                      requestGoTo(u.field, u.componentId);
                    }}>
                      {u.words}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The rules about other mods, folded shut: a beginner's mod stands alone. It
 * starts open when rules exist, so they are not hidden from the person who made
 * them; after that it stays as the user leaves it.
 */
function RelationshipsFold({ count, children }: { count: number; children: ReactNode }) {
  const [startOpen] = useState(count > 0);
  return (
    <details className="rj-disclosure" open={startOpen || undefined}>
      <summary>
        If this mod needs another mod
        {count > 0 ? <span className="rj-count"> {count} set</span> : null}
      </summary>
      <div className="rj-body rj-form">
        <p className="rj-note">
          <Terms>Only for a mod made to go with a mod you downloaded. Each rule names that mod and says what yours does with it:
          needs it to run, loads after it when both are on, or refuses to run beside it.</Terms>
        </p>
        {children}
      </div>
    </details>
  );
}

/* ------------------------------------------------------------------ */

const PACKAGE_CHOICE_OPTIONS: { value: PackageChoice; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'require', label: 'Always require' },
  { value: 'dontRequire', label: "Don’t require" },
];

const KIND_WORDS: Record<DlcPackage['kind'], string> = { expansion: 'expansion', civPack: 'civilization pack', wondersPack: 'wonders pack' };

/** What the choice means for this package now, in words. */
function packageStatus(choice: PackageChoice, count: number, byRule: boolean): string {
  const things = plural(count, 'thing in this mod needs it', 'things in this mod need it');
  if (byRule) return 'Required by a rule under “If this mod needs another mod” (Advanced).';
  if (choice === 'require') return count ? `Always required. ${things}.` : 'Always required, though nothing in this mod needs it.';
  if (choice === 'dontRequire') return count ? `Not required, though ${things}. For players without it, ${count === 1 ? 'that does' : 'those do'} nothing or ${count === 1 ? 'uses' : 'use'} something from the base game instead.` : 'Not required.';
  return count ? `Required: ${things}.` : 'Not needed.';
}

/** A thing that needs a package, as a link to its box (the mod as a whole: words only). */
function ReasonLink({ reason }: { reason: PackageReason }) {
  const { dispatch } = useAppState();
  const componentId = reason.componentId;
  if (componentId === null) return <>{reason.words}</>;
  return (
    <button
      type="button"
      className="rj-text-btn"
      onClick={() => {
        dispatch({ type: 'select', selection: componentId });
        requestGoTo(reason.field ?? 'name', componentId);
      }}
    >
      {reason.words}
    </button>
  );
}

/**
 * What players need: one row per expansion or pack the mod needs or is set to
 * require, with the things that need it (each a link to its box) and a choice of Automatic, Always require or Don't
 * require. The rest are folded under "Add a requirement". What the export writes is this list
 * (schema/packages.ts requiredPackages), read from the same checks as the warnings.
 */
function WhatPlayersNeed({ properties, set }: { properties: ModProperties; set: (patch: Partial<ModProperties>) => void }) {
  const { packageNeeds } = useAnalysis();
  const byRule = handRequired(properties);
  const reasonsOf = (id: PackageId) => packageNeeds.find((n) => n.package.id === id)?.reasons ?? [];
  const choose = (id: PackageId, choice: PackageChoice) => {
    const packages = { ...properties.packages };
    if (choice === 'auto') delete packages[id];
    else packages[id] = choice;
    set({ packages });
  };
  const shown = DLC_PACKAGES.filter((pkg) => reasonsOf(pkg.id).length > 0 || packageChoice(properties, pkg.id) !== 'auto');
  const rest = DLC_PACKAGES.filter((pkg) => !shown.includes(pkg));
  const [query, setQuery] = useState('');
  const [focusPackage, setFocusPackage] = useState<PackageId | null>(null);
  useEffect(() => {
    if (!focusPackage) return;
    const picker = document.querySelector<HTMLElement>(`[data-field="packages.${focusPackage}"] select`);
    (picker ?? document.querySelector<HTMLElement>('[data-field="packages"] summary'))?.focus();
    setFocusPackage(null);
  }, [focusPackage]);
  const matches = rest.filter((pkg) => foldSearch(pkg.name).includes(foldSearch(query)));
  return (
    <Field
      compound
      label="What players need"
      fieldKey="packages"
      hint={'The expansions, packs and mods this mod needs. Not tried in a game yet.\nAutomatic: required when something in the mod needs it. The game’s Mods screen should not let a player turn the mod on without one it requires.'}
    >
      <OtherModsNeeded />
      {shown.length > 0 ? (
        <ul className="fc-packages">
          {shown.map((pkg) => {
            const choice = packageChoice(properties, pkg.id);
            const reasons = reasonsOf(pkg.id);
            return (
              <li key={pkg.id} data-field={`packages.${pkg.id}`}>
                <p>
                  <strong>{pkg.name}</strong> ({KIND_WORDS[pkg.kind]}). {packageStatus(choice, reasons.length, byRule.has(pkg.id))}
                  {pkg.id === 'braveNewWorld' && ' 5CAM is built on Brave New World: keep it required.'}
                  {reasons.some((r) => r.instead?.length) &&
                    ' Another pack has some of these too: to require it instead, choose Always require for it and Don’t require here.'}
                </p>
                {!byRule.has(pkg.id) && (
                  <Field label="Required?">
                    <Select label={`${pkg.name}: required?`} value={properties.packages?.[pkg.id] ?? 'auto'} onChange={(v) => {
                      if (v === 'auto' && !reasons.length) setFocusPackage(pkg.id);
                      choose(pkg.id, v as PackageChoice);
                    }} options={PACKAGE_CHOICE_OPTIONS} />
                  </Field>
                )}
                {reasons.length > 0 && (
                  <ul aria-label={`What needs ${pkg.name}`}>
                    {reasons.map((r, i) => (
                      <li key={i}>
                        <ReasonLink reason={r} />
                        {/* The first is true of every mod; what it needs besides, item by item, follows. */}
                        {r.componentId === null && (reasons.length > i + 1 ? '. Also:' : '.')}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rj-note"><Terms>Nothing in this mod needs an expansion or pack.</Terms></p>
      )}
      {rest.length > 0 && (
        <details className="rj-disclosure">
          <summary>Add a requirement</summary>
          <div className="rj-body rj-form">
            <p className="rj-note"><Terms>Nothing in this mod needs these. Require one only if the mod is meant to be played with it.</Terms></p>
            {(rest.length >= SEARCHABLE_THRESHOLD || query) && (
              <input type="search" aria-label="Search packs" placeholder="Search packs" value={query} onChange={(e) => setQuery(e.target.value)} />
            )}
            <p className="rj-note" role="status">{!matches.length && WORDS.noMatch(query)}</p>
            <ul className="fc-packages">
              {matches.map((pkg) => (
                <li key={pkg.id}>
                  <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => {
                    setFocusPackage(pkg.id);
                    choose(pkg.id, 'require');
                  }}>
                    Always require {pkg.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </details>
      )}
    </Field>
  );
}

export function ModPropertiesEditor() {
  const { state, dispatch } = useAppState();
  const p = state.project!.properties;
  const script = hasScriptEffects(state.project!);
  const set = (patch: Partial<typeof p>) => dispatch({ type: 'setProperties', properties: patch });
  const prefix = normalizeTypePrefix(p.typePrefix);
  const prefixChanged = p.frozenTypePrefix !== undefined && prefix !== p.frozenTypePrefix;
  const relationships = p.modRelationships ?? [];
  return (
    <EditorShell title="Mod properties" intro={<>How your mod appears in Civilization V’s Mods screen.</>}>
      <h2>About your mod</h2>
      <Field label="Mod name" fieldKey="name">
        <TextInput value={p.name} onChange={(name) => set({ name })} />
      </Field>
      <Field label="One-line summary" fieldKey="teaser" hint="Shown under the name in the Mods list. For example, “Adds the Atlantean civilization.”">
        <TextInput value={p.teaser} onChange={(teaser) => set({ teaser })} />
      </Field>
      <Field label="Description" fieldKey="description" hint="Shown when the mod is selected in the Mods screen. Say what it adds or changes.">
        <TextArea value={p.description} onChange={(description) => set({ description })} rows={4} />
      </Field>
      <div className="field-row rj-form-grid rj-auto">
        <Field label="Your name (author)" fieldKey="authors">
          <TextInput value={p.authors} onChange={(authors) => set({ authors })} />
        </Field>
        <Field label="Version" fieldKey="version" hint="Raise it by one when you release an update.">
          <NumberInput value={p.version} integer min={1} max={HIGHEST_VERSION} onChange={(version) => version !== null && set({ version })} />
        </Field>
      </div>
      <h2>Compatibility</h2>
      <WhatPlayersNeed properties={p} set={set} />
      <ChoiceGroup legend="Saved games" fieldKey="affectsSavedGames" hint="Leave this ticked if the mod adds anything: a game saved with it then needs it to load.">
        <Checkbox checked={p.affectsSavedGames} onChange={(affectsSavedGames) => set({ affectsSavedGames })} label="Games saved with this mod need it to load" />
      </ChoiceGroup>
      <ChoiceGroup legend="Game modes it supports" fieldKey="supportsSinglePlayer">
        <Checkbox checked={p.supportsSinglePlayer} onChange={(supportsSinglePlayer) => set({ supportsSinglePlayer })} label="Single player" />
        {script ? (
          // Its effects that run as a script make it single player only (modinfo.ts): said, not offered.
          <p className="rj-note" role="note"><Terms>{SCRIPT_WORDS.multiplayer}</Terms></p>
        ) : (
          <>
            <Checkbox checked={p.supportsMultiplayer} onChange={(supportsMultiplayer) => set({ supportsMultiplayer })} label="Multiplayer" />
            <Checkbox checked={p.supportsHotSeat} onChange={(supportsHotSeat) => set({ supportsHotSeat })} label="Hot seat" />
          </>
        )}
      </ChoiceGroup>
      <KeyboardShortcuts />
      <h2>Pictures</h2>
      <Field
        compound
        label="Saving big pictures"
        fieldKey="pictureFiles"
        hint={'For big pictures only: icons are always saved exactly. Smaller files is the default. The game’s own icons are exact too.'}
      >
        <div className="rj-choices">
          {PICTURE_FILES_CHOICES.map((o) => (
            <ChoiceCard key={o.value} group="picture-files" label={o.label} hint={o.hint} checked={(p.pictureFiles ?? DEFAULT_PICTURE_FILES) === o.value} onChoose={() => set({ pictureFiles: o.value })} />
          ))}
        </div>
      </Field>
      {prefixChanged && (
        <div className="rj-notice rj-bad">
          {/* Only the fixed words are announced: the values below change with every keystroke. */}
          <div className="rj-words">
            <strong role="status">Export is blocked: the identifier prefix changed.</strong> It was <code>{p.frozenTypePrefix || 'none'}</code> and is
            now <code>{prefix || 'none'}</code>. A new prefix renames the game’s internal name of everything this mod makes, so games saved
            with the old prefix no longer load.
          </div>
          <div className="rj-actions">
            <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => { set({ typePrefix: p.frozenTypePrefix ?? '' }); requestGoTo('typePrefix'); }}>
              Restore {p.frozenTypePrefix ? <code>{p.frozenTypePrefix}</code> : 'no prefix'}
            </button>
            <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => { set({ frozenTypePrefix: prefix }); requestGoTo('typePrefix'); }}>
              Keep the new prefix
            </button>
          </div>
        </div>
      )}
      {/* data-fields: a problem's "Go to" opens the fold that holds these boxes. */}
      <div data-fields="guid typePrefix modRelationships">
        <LazyDisclosure summary="Advanced" rememberKey="properties:advanced" count={relationships.length} defaultOpen={relationships.length > 0 || prefixChanged}>
          {() => (
            <>
              {/* Read-only: the id is made once. Keyed so a problem with it ("Go to") lands here. */}
              <Field label="Mod id" fieldKey="guid" hint={'Made once and never changes, so the game knows a new version is the same mod.\nAn old version stays in your MODS folder until you delete it.'}>
                <input type="text" style={{ fontFamily: 'var(--font-mono)' }} readOnly value={p.guid ?? ''} spellCheck={false} />
              </Field>
              {!isModId(p.guid) && (
                <div className="rj-notice rj-bad">
                  <div className="rj-words">
                    <strong>{p.guid ? 'The mod id is damaged.' : 'The mod has no id.'}</strong> With a new id the game takes this for a different mod: games saved
                    with the old one will not work with it, and people who have the old one should remove it before they add this one. If you have an earlier copy
                    of the project, open that instead.
                  </div>
                  <div className="rj-actions">
                    <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => { set({ guid: newGuid() }); requestGoTo('guid'); }}>
                      Make a new mod id
                    </button>
                  </div>
                </div>
              )}
              <Field
                label="Identifier prefix"
                fieldKey="typePrefix"
                hint={`Part of the names of everything this mod makes. Change it only before your first export.\nIt keeps those names unique${prefix ? `: UNIT_${prefix}_WARRIOR, for example` : ''}. 5CAM fills it in for you.`}
              >
                <TextInput value={p.typePrefix ?? ''} onChange={(typePrefix) => set({ typePrefix })} placeholder="None" />
              </Field>
              <RelationshipsFold count={relationships.length}>
                <Field
                  compound
                  optional
                  fieldKey="modRelationships"
                  label="Rules"
                  hint="The game’s expansions and packs are not set here: they are under What players need (Compatibility)."
                >
                  <ModRelationshipsEditor value={relationships} edit={(edit) => dispatch({ type: 'editModRules', session: state.session, edit })} />
                </Field>
              </RelationshipsFold>
            </>
          )}
        </LazyDisclosure>
      </div>
    </EditorShell>
  );
}
