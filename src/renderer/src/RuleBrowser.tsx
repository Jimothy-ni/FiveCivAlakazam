import { joinHints } from '../../core/hintParts';
import { plainSigns, quotedName } from '../../core/format';
import React, { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { RuleBox, useDefaultChoices, useRuleEdits } from './GlobalRules';
import { fieldLabel } from '../../core/schema/fieldLabels';
import type { TweakComponent } from '../../core/types';
import { GAME_RULES_CHANGE, POST_DEFINE_NAMES } from '../../core/schema/tweaks';
import { POST_DEFINE_ROWS } from '../../core/schema/postDefines';
import {
  BROWSE_RULES, DEAD_RULES_BY_TOPIC, DEAD_RULES_NOTE, GOAL_TOPICS, LIVE_RULES_BY_TOPIC, MOST_CHANGED_GROUPS, MOST_CHANGED_RULES, TOPIC_HEADS,
  PLAYER_RULE_GROUPS, RULE_TOPICS, RULES_OF_EMPTY_GOALS, ruleIsLive, ruleTitle, searchRules, THINKING_RULE_GROUPS, type BrowseRule,
} from '../../core/schema/ruleTopics';
import { Field, LazyDisclosure, RemoveButton, Select } from './ui';
import { useKept } from './editors/shared/choiceUndo';
import { useListSearch } from './listSearch';
import { useChosenInView } from './chosenInView';
import { useAppState } from './state';
import { useShowGameNames } from './gameNames';
import { focusEditorHeading, formatCount, plural } from './analysis';
import './ruleBrowser.css';
import { PlainNames, Terms } from './terms';

interface Props {
  initialTopic?: string;
  initialRule?: string | undefined;
  /** Where to put a rule the mod does not yet change. */
  change?: TweakComponent;
  /** What the page of its own showed when it was left, for the next visit. */
  kept?: { current: KeptRules | null };
}
/** The topic or search the page showed, and how much of it. */
export interface KeptRules { title: string; query: string; more: number; result: BrowseRule | undefined }

// Counts are of the rules that change the game; the rest are folded away in each goal.
const thinkingCount = GOAL_TOPICS.filter((t) => (THINKING_RULE_GROUPS as readonly string[]).includes(t.group))
  .reduce((sum, t) => sum + LIVE_RULES_BY_TOPIC.get(t)!.length, 0);
const goals = new Set(GOAL_TOPICS);
/** The goals of computer players and city-states: a fold of their own in the list of topics. */
const thinkingGoals = new Set(GOAL_TOPICS.filter((t) => (THINKING_RULE_GROUPS as readonly string[]).includes(t.group)).map((t) => t.title));
/** The rules of the goals that hold none that changes the game. */
const NOTHING = 'Rules that change nothing';
const byTitle = new Map(RULE_TOPICS.map((topic) => [topic.title, topic]));
const page = 24;
const searchPage = 80; // preserve the Find a rule match count for existing project filters
const byName = new Map(BROWSE_RULES.map((r) => [r.name, r]));
const mostChanged = MOST_CHANGED_RULES.map((m) => ({ ...m, rule: byName.get(m.name)! })).filter((m) => m.rule);
const otherRules = BROWSE_RULES.filter((r) => !r.common).sort((a, b) => a.name.localeCompare(b.name));
const CLEARED = Symbol('rules cleared');
const filterWords = fieldLabel('tweak', 'ext.ruleFilter')!;

/** Browsing is transient. Only setting a value creates a project change. */
export function RuleBrowser(props: Props) {
  return <PlainNames.Provider value={true}><Rules key={props.initialRule} {...props} /></PlainNames.Provider>;
}

function Rules({ initialTopic, initialRule, change, kept }: Props) {
  const { state, dispatch } = useAppState();
  const [title, setTitle] = useState(initialRule ? (POST_DEFINE_NAMES.has(initialRule) ? 'Defaults' : 'Selected rule') : kept?.current?.title ?? initialTopic ?? '');
  const [query, setQuery] = useState(kept?.current?.query ?? '');
  const filter = change ? change.ext.ruleFilter ?? '' : query;
  const setFilter = (text: string) => {
    if (text === filter) return;
    if (change) dispatch({ type: 'updateComponent', id: change.id, patch: { ext: { ...change.ext, ruleFilter: text || undefined } } });
    else setQuery(text);
  };
  const [focused, setFocused] = useState<{ name: string; id: string }>();
  const edits = useRuleEdits(change, focused);
  const { owners } = edits;
  // What the box being typed in held when it was entered: every key is saved, so the last one is not what the user had.
  const entered = useRef<{ name: string; value: unknown } | null>(null);
  // The rules cleared, here or in the change they are in, each with its value, while the project is open.
  const [cleared, setCleared] = useKept<{ name: string; id: string; value: string | number }[]>(CLEARED, [], 'game rules');
  const setRule: typeof edits.set = (name, value) => {
    const owner = owners.get(name);
    const was = entered.current?.name === name ? entered.current.value : owner?.columns[name];
    if (owner && (value === null || value === '') && was !== undefined && was !== null && was !== '')
      setCleared((all) => [...all.filter((c) => c.name !== name || c.id !== owner.id), { name, id: owner.id, value: typeof was === 'boolean' ? Number(was) : was as string | number }]);
    edits.set(name, value);
  };
  const [selectedResult, setSelectedResult] = useState<BrowseRule | undefined>(kept?.current?.result);
  const [more, setMore] = useState(kept?.current?.more ?? 0);
  useLayoutEffect(() => {
    if (kept) kept.current = { title, query, more, result: selectedResult };
  }, [kept, title, query, more, selectedResult]);
  const searchBox = useRef<HTMLDivElement>(null);
  const destination = useRef<HTMLHeadingElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const nextRule = useRef<number | null>(null);
  /** The next picture shows another part: bring its heading in view, and with 'focus' move the focus there. */
  const navigating = useRef<'focus' | 'look' | null>(null);
  // Only explicit navigation moves focus. Editing a value can also change the results.
  useLayoutEffect(() => {
    if (nextRule.current !== null) {
      results.current?.children[nextRule.current]?.querySelector('input')?.focus();
      nextRule.current = null;
    }
    if (!navigating.current) return;
    const how = navigating.current;
    navigating.current = null;
    const heading = destination.current;
    if (how === 'focus') heading?.focus({ preventScroll: true });
    // Beside the topics the heading is mostly in sight already: the page moves only when it is not.
    const pane = heading?.closest('main');
    if (how === 'focus' || (heading && pane && heading.getBoundingClientRect().top < pane.getBoundingClientRect().top)) heading?.scrollIntoView?.({ block: 'start' });
  });
  // "Game rules" chosen in the side list while here: back to the topics, as "All topics" does.
  const restart = state.pageRestart;
  const restarted = useRef(restart);
  useLayoutEffect(() => {
    if (restarted.current === restart) return;
    restarted.current = restart;
    if (change) return;
    navigating.current = 'focus';
    setSelectedResult(undefined);
    setTitle('');
    setQuery('');
    setMore(0);
  }, [restart, change]);
  // An Undo or Redo of a rule that is not on the page now: its topic opens (UndoRedo.tsx then marks the box).
  const browser = useRef<HTMLElement>(null);
  const travelled = state.history?.said;
  useLayoutEffect(() => {
    const name = travelled?.field ?? '';
    const rule = byName.get(name);
    const starting = POST_DEFINE_NAMES.has(name);
    if (!(rule || starting) || browser.current?.querySelector(`[data-field="${name}"]`)) return;
    if (change) setFilter('');
    setQuery('');
    setMore(0);
    setSelectedResult(rule);
    setTitle(starting ? 'Defaults' : rule?.topic && goals.has(rule.topic) ? rule.topic.title : 'Selected rule');
    // Only for the Undo itself, not for what is opened after it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [travelled]);
  const showNames = useShowGameNames();
  const project = state.project;
  if (!project) return null;
  const sidebar = !change;
  const topic = byTitle.get(title);
  const go = (next: string, result?: BrowseRule, how: 'focus' | 'look' = 'focus') => {
    setSelectedResult(result);
    navigating.current = how;
    setTitle(next);
    setFilter('');
    setMore(0);
  };
  // Keep the player's original wording (including saved comma-separated alternatives).
  // The rule index uses spaces for word ranking and special cases such as "XP".
  const normal = plainSigns(filter).normalize('NFKD').replace(/\p{M}/gu, '');
  const matches = searchRules(normal) ??
    (title === 'Selected rule' ? BROWSE_RULES.filter((r) => r.name === (selectedResult?.name ?? initialRule)) : undefined);
  const changed = BROWSE_RULES.filter((r) => owners.has(r.name));
  // A goal lists the rules that change the game; those that do not are in a closed fold below them.
  const goalRules = topic && LIVE_RULES_BY_TOPIC.get(topic);
  const deadRules = (!matches && topic && DEAD_RULES_BY_TOPIC.get(topic)) || [];
  // Keep a result in view even when its normal position falls on a later page.
  const rows = matches ?? (goalRules && selectedResult && selectedResult.topic === topic && ruleIsLive(selectedResult.name)
    ? [selectedResult, ...goalRules.filter((rule) => rule !== selectedResult)]
    : goalRules ?? (title === 'Changed rules' ? changed : title === NOTHING ? RULES_OF_EMPTY_GOALS : undefined));
  const relatedItems = topic ? project.components.filter((c) => c.id !== state.selection && c.id !== state.toolOrigin && topic.areas.includes(c.area)) : [];
  const open = (id: string) => {
    dispatch({ type: 'select', selection: id });
    if (typeof requestAnimationFrame === 'function') focusEditorHeading();
  };
  const batch = matches ? searchPage : page;
  const limit = batch + more;
  const visible = rows?.slice(0, limit);
  const common = !rows && title !== 'Defaults' ? mostChanged.map((m) => m.rule) : [];
  const others = project.components.filter((c): c is TweakComponent => c.area === 'defines' && c !== edits.dedicated
    && Object.values(c.columns).some((v) => v != null && v !== ''));
  // Keep a route for Go to even while a search or goal is hiding a changed field.
  const listed = new Set((visible ?? common).map((r) => r.name));
  const hidden = Object.keys(change?.columns ?? {}).filter((name) => !listed.has(name));
  if (focused && focused.id === change?.id && !listed.has(focused.name) && !hidden.includes(focused.name)) {
    hidden.push(focused.name);
  }
  // One being typed over is blank for a moment: it is offered once its box is left.
  const undoable = cleared.filter((c) => {
    const holder = project.components.find((x) => x.id === c.id);
    return !!holder && (holder.columns[c.name] ?? '') === '' && focused?.name !== c.name;
  });
  const box = (rule: BrowseRule) => {
    const owner = owners.get(rule.name);
    const overwritten = change && owner !== change && Object.hasOwn(change.columns, rule.name);
    const empty = change?.columns[rule.name] == null || change.columns[rule.name] === '';
    return (
      <div key={rule.name} data-rule={rule.name}
        onFocus={event => {
          if (!(event.target instanceof HTMLInputElement)) return;
          entered.current = { name: rule.name, value: owner?.columns[rule.name] };
          if (owner) setFocused({ name: rule.name, id: owner.id });
        }}
        onBlur={() => {
          entered.current = null;
          setFocused(undefined);
        }}>
        <RuleBox rule={rule} onChange={setRule} owner={owner} earlier={edits.earlier.get(rule.name)} currentId={(change ?? edits.dedicated)?.id} />
        {matches && rule.topic && goals.has(rule.topic) && <button type="button" className="rj-text-btn fc-rule-topic" onClick={() => go(rule.topic!.title, rule)}>In: {rule.topic.title}</button>}
        {owner && owner !== (change ?? edits.dedicated) && owner.id !== state.toolOrigin && <button type="button" className="rj-text-btn" onClick={() => open(owner.id)}>Open {owner.name}</button>}
        {overwritten && <div className="fc-note"><Terms>{empty ? 'This empty value is skipped.' : 'This change’s earlier value is overwritten.'} <RemoveButton what={empty ? 'the empty value' : 'the earlier value'} onClick={(e) => {
          e.currentTarget.closest('[data-rule]')?.querySelector('input')?.focus();
          edits.removeHere(rule.name);
        }} /></Terms></div>}
      </div>
    );
  };
  const clearedNote = (c: (typeof undoable)[number]) => {
    const rule = byName.get(c.name);
    const scale = rule?.common?.scale ?? 1;
    const words = rule ? ruleTitle(rule) : c.name;
    return (
      <p key={`${c.id}:${c.name}`} className="rj-note">
        “{words}” is cleared. It was {typeof c.value === 'number' ? c.value / scale : c.value}.{' '}
        <button type="button" className="rj-btn rj-secondary rj-small" aria-label={`Undo clearing “${words}”`} onClick={() => {
          searchBox.current?.querySelector('input')?.focus();
          edits.putBack(c.id, c.name, c.value);
          setCleared((all) => all.filter((x) => x.name !== c.name || x.id !== c.id));
        }}>Undo</button>
      </p>
    );
  };
  // On the page of its own the topics stay beside the boxes; in a change, which has less room, they are the start page.
  const beside = (parts: React.ReactNode) => change ? parts : <div className="fc-rule-columns">
    <Topics title={matches ? undefined : title} changed={changed} defaults={edits.defaults.size} go={go} />
    <div className="fc-rule-boxes">{parts}</div>
  </div>;
  const main = (
    <section ref={browser} className="fc-groups fc-rule-browser" aria-label="Browse the game rules">
      <p className="fc-intro"><Terms>These rules apply across the game. Clear a box to restore the previous value. Some rules depend on game mode or expansion.</Terms></p>
      {!change && (title !== 'Defaults' || matches) && <p className="fc-note">
        <Terms>{edits.dedicated ? <>Your rule changes are kept in {quotedName(edits.dedicated.name)} in your mod.</>
          : <>Your first rule change adds “{GAME_RULES_CHANGE}” to your mod, to keep them in.</>}
        {others.length > 0 && <> Rules already set in {others.map((o, i) => <span key={o.id}>{i ? ', ' : ''}{quotedName(o.name)}</span>)} stay there.</>}</Terms>
      </p>}
      {change && <div className="rj-actions">
        {(title || matches) && <button type="button" className="rj-btn rj-quiet" onClick={() => go('')}>All topics</button>}
        {!!changed.length && (title !== 'Changed rules' || matches) && <button type="button" className="rj-btn rj-quiet" onClick={() => go('Changed rules')}>Changed rules ({formatCount(changed.length)})</button>}
        {(title !== 'Defaults' || matches) && <button type="button" className="rj-btn rj-quiet" onClick={() => go('Defaults')}>Choose game defaults</button>}
      </div>}
      <div className="fc-rule-search" ref={searchBox}>
        <Field label={filterWords.label} fieldKey="ext.ruleFilter" hint="Try city spacing, healing or tourism. Separate alternatives with commas.">
          <input type="search" value={filter} onChange={(e) => { setFilter(e.target.value); setMore(0); }} />
        </Field>
      </div>
      {/* On the page from the start, so what comes in it is announced. The last one cleared only: the earlier ones wait in one fold. */}
      <div role="status">{undoable.slice(-1).map(clearedNote)}</div>
      {undoable.length > 1 && (
        <LazyDisclosure summary={`${plural(undoable.length - 1, 'rule', 'rules')} cleared earlier`} rememberKey="rules cleared earlier">
          {() => undoable.slice(0, -1).reverse().map(clearedNote)}
        </LazyDisclosure>
      )}
      {beside(<>
      {rows ? (
        <>
          <h2 ref={destination} tabIndex={-1} aria-live="polite">{matches ? 'Matching rules' : title} ({formatCount(rows.length)})</h2>
          {matches && limit < rows.length && <p className="fc-note" role="status">
            Showing {formatCount(limit)} of {formatCount(rows.length)} rules. Add another word to narrow the results.
          </p>}
          {!matches && topic && <p className="fc-note"><Terms>{topic.hint}</Terms></p>}
          {!matches && topic && TOPIC_HEADS[topic.title] && <p className="fc-note"><Terms>{TOPIC_HEADS[topic.title]!}</Terms></p>}
          {!matches && title === NOTHING && <p className="fc-note"><Terms>{DEAD_RULES_NOTE}</Terms></p>}
          {!!relatedItems.length && !matches && <div className="rj-actions">
            <strong className="rj-name">Related items</strong>
            {relatedItems.map((item) => <button className="rj-btn rj-quiet rj-small" type="button" key={item.id} onClick={() => open(item.id)}>{item.name}</button>)}
          </div>}
          {!rows.length && matches && <>
            <p className="rj-empty rj-inline">Try fewer words or browse the topics.</p>
            <button type="button" className="rj-text-btn" onClick={() => {
              setFilter('');
              setMore(0);
              searchBox.current?.querySelector('input')?.focus();
            }}>Clear the search</button>
          </>}
          {!rows.length && !matches && <p className="rj-empty rj-inline">No rules have been changed.</p>}
          <div ref={results} className="column-grid rj-form-grid rj-auto">{visible!.map(box)}</div>
          {limit < rows.length && <button className="rj-btn rj-secondary" type="button" onClick={() => {
            nextRule.current = limit;
            setMore(more + batch);
          }}>Show {formatCount(Math.min(rows.length - limit, batch))} more {rows.length - limit === 1 ? 'rule' : 'rules'}</button>}
          {deadRules.length > 0 && <NothingFold summary={`${NOTHING} (${formatCount(deadRules.length)})`} rules={deadRules} box={box}
            open={!!selectedResult && deadRules.includes(selectedResult)} />}
        </>
      ) : title === 'Defaults' ? (
        <>
          <h2 ref={destination} tabIndex={-1}>Choose game defaults</h2>
          <GameDefaults edits={edits} selected={initialRule} />
        </>
      ) : (
        <>
          <h2 ref={destination} tabIndex={-1}>A few to start with</h2>
          <p className="fc-note"><Terms>Each box starts at the game’s value; type to change it.</Terms></p>
          {MOST_CHANGED_GROUPS.map((group) => {
            const rules = mostChanged.filter((m) => m.group === group).map((m) => m.rule);
            return rules.length ? <section key={group}>
              <h3>{group}</h3>
              <div className="column-grid rj-form-grid rj-auto">{rules.map(box)}</div>
            </section> : null;
          })}
          {change && <><h2>More rules, by goal</h2>
          <Goals groups={PLAYER_RULE_GROUPS} go={go} />
          <details className="rj-disclosure">
            <summary>How computer players and city-states think (advanced, {formatCount(thinkingCount)} settings)</summary>
            <div className="rj-body">
              <Goals groups={THINKING_RULE_GROUPS} go={go} />
              {/* The goals with no rule that changes the game ("Cooperate with another leader"): their rules, in one place. */}
              {RULES_OF_EMPTY_GOALS.length > 0 && <NothingFold summary={`${NOTHING} (${formatCount(RULES_OF_EMPTY_GOALS.length)})`} rules={RULES_OF_EMPTY_GOALS} box={box} />}
            </div>
          </details></>}
        </>
      )}
      {change && !showNames && !rows && <p className="fc-note"><Terms>For the original names, turn on “Show game names” under Settings in the side list.</Terms></p>}
      {(hidden.length > 0 || (showNames && !rows)) && (
        <div data-fields={hidden.join(' ')}>
          <LazyDisclosure summary={showNames ? `Any other rule (about ${formatCount(Math.round(otherRules.length / 100) * 100)}, by their game names)` : 'Other changed rules'}
            count={hidden.length} defaultOpen={hidden.length > 0}>
            {() => <>
              <div className="column-grid rj-form-grid rj-auto">
                {hidden.map((name) => {
                  const rule = byName.get(name);
                  return rule ? box(rule) : (
                    <Field key={name} label={name} fieldKey={name} hint="It does nothing here: it is not one of the game’s rules, or it is set under “Choose game defaults”. Remove it.">
                      <RemoveButton what="this setting" onClick={() => {
                        searchBox.current?.querySelector('input')?.focus();
                        edits.removeHere(name);
                      }} />
                    </Field>
                  );
                })}
              </div>
              {showNames && <Field label="Add a rule" hint="It starts at the game’s value. Change it in its box.">
                <Select value="" allowEmpty="Choose a rule…" options={otherRules.filter((r) => !owners.has(r.name)).map((r) => ({
                  value: r.name, label: `${r.name} (the game uses ${r.value})`,
                }))} onChange={(name) => {
                  const rule = byName.get(name);
                  if (rule) edits.set(name, Number.isFinite(Number(rule.value)) ? Number(rule.value) : rule.value);
                }} />
              </Field>}
            </>}
          </LazyDisclosure>
        </div>
      )}
      </>)}
    </section>
  );
  return sidebar ? <div className="editor rj-form"><h1 id="editor-heading" tabIndex={-1}>Game rules</h1>{main}</div> : main;
}

/**
 * The topics, in a column that stays while the boxes beside it change: the start, what you changed, the game defaults and
 * every goal under its heading, each with its number of rules and how many of them your mod changes.
 */
function Topics({ title, changed, defaults, go }: {
  title: string | undefined; changed: readonly BrowseRule[]; defaults: number; go: (title: string, result: undefined, how: 'focus' | 'look') => void;
}) {
  const column = useRef<HTMLDivElement>(null);
  useChosenInView(column, title);
  const changedIn = (t: (typeof GOAL_TOPICS)[number]) => changed.filter((r) => r.topic === t).length;
  const open = (next: string) => (e: React.MouseEvent) => {
    // Stacked in a narrow window, a press leads down to the boxes; beside them, and for a move by key, the focus stays here.
    const list = column.current?.getBoundingClientRect();
    const boxes = column.current?.nextElementSibling?.getBoundingClientRect();
    go(next, undefined, e.detail > 0 && list && boxes && boxes.top >= list.bottom - 1 && list.height > 0 ? 'focus' : 'look');
  };
  const row = (name: string, words: string, count: number | undefined, mine: number) => (
    <button type="button" key={name} className="rj-browse-row" aria-current={title === name ? 'true' : undefined} onClick={open(name)}
      aria-label={[words, count !== undefined && `${formatCount(count)} ${count === 1 ? 'rule' : 'rules'}`, mine > 0 && `${formatCount(mine)} changed`].filter(Boolean).join(', ')}>
      <span>{words}{mine > 0 && <> <small className="fc-rule-mine">{formatCount(mine)} changed</small></>}</span>
      {count !== undefined && <span>{formatCount(count)}</span>}
    </button>
  );
  const goalsOf = (groups: readonly string[]) => groups.map((group) => {
    const topics = GOAL_TOPICS.filter((t) => t.group === group);
    return topics.length > 0 && <Fragment key={group}>
      <div className="rj-browse-group">{group}</div>
      {topics.map((t) => row(t.title, t.title, LIVE_RULES_BY_TOPIC.get(t)!.length, changedIn(t)))}
    </Fragment>;
  });
  const thinking = GOAL_TOPICS.filter((t) => thinkingGoals.has(t.title)).reduce((n, t) => n + changedIn(t), 0);
  const inThinking = title !== undefined && (thinkingGoals.has(title) || title === NOTHING);
  return <div className="fc-rule-list" ref={column}>
    <div className="rj-browse-list" role="group" aria-label="Topics" data-rj-browse="5cam-rule-topics" data-density="compact">
      {row('', 'A few to start with', undefined, 0)}
      {(changed.length > 0 || title === 'Changed rules') && row('Changed rules', 'Changed rules', changed.length, 0)}
      {row('Defaults', 'Choose game defaults', undefined, defaults)}
      {goalsOf(PLAYER_RULE_GROUPS)}
    </div>
    <details className="rj-disclosure" open={inThinking || undefined}>
      <summary>How computer players and city-states think (advanced){thinking > 0 && `, ${formatCount(thinking)} changed`}</summary>
      <div className="rj-browse-list" role="group" aria-label="Topics of computer players and city-states" data-rj-browse="5cam-rule-topics-thinking" data-density="compact">
        {goalsOf(THINKING_RULE_GROUPS)}
        {RULES_OF_EMPTY_GOALS.length > 0 && row(NOTHING, NOTHING, RULES_OF_EMPTY_GOALS.length, changed.filter((r) => RULES_OF_EMPTY_GOALS.includes(r)).length)}
      </div>
    </details>
  </div>;
}

/** Rules that change nothing in the game as shipped, in a closed fold with the reason said once at its top. */
function NothingFold({ summary, rules, box, open }: { summary: string; rules: readonly BrowseRule[]; box: (rule: BrowseRule) => React.ReactNode; open?: boolean }) {
  return <LazyDisclosure summary={summary} defaultOpen={open}>
    {() => <>
      <p className="fc-note"><Terms>{DEAD_RULES_NOTE}</Terms></p>
      <div className="column-grid rj-form-grid rj-auto">{rules.map(box)}</div>
    </>}
  </LazyDisclosure>;
}

/** The goal buttons of some groups of RULE_TOPICS, a heading per group: the goals with a rule that changes the game. */
function Goals({ groups, go }: { groups: readonly string[]; go: (title: string) => void }) {
  return <div className="fc-rule-topics">
    {groups.map((group) => {
      const topics = GOAL_TOPICS.filter((t) => t.group === group);
      if (!topics.length) return null;
      return <section key={group}>
        <h3>{group}</h3>
        <div className="fc-rule-goals">
          {topics.map((t) => <button title={t.hint} key={t.title} type="button" className="rj-btn rj-secondary" onClick={() => go(t.title)}>
            {t.title} ({formatCount(LIVE_RULES_BY_TOPIC.get(t)!.length)})
          </button>)}
        </div>
      </section>;
    })}
  </div>;
}

/** The game resolves these after loading. Set the linked choice, never its temporary numeric value. */
type Edits = ReturnType<typeof useRuleEdits>;
type DefaultRule = (typeof POST_DEFINE_ROWS)[number];

function DefaultChoice({ row, edits }: { row: DefaultRule; edits: Edits }) {
  const choices = useDefaultChoices(row.name, row.key);
  const owner = edits.defaults.get(row.name);
  const hint = joinHints(row.hint, owner && `Editing this choice updates ${quotedName(owner.name)}.`);
  return <Field label={row.label} hint={hint} fieldKey={row.name}>
    <Select value={String(owner?.columns.Key ?? '')} {...choices}
      onChange={(v) => edits.setDefault(row.name, v)} />
  </Field>;
}

function GameDefaults({ selected, edits }: { selected?: string | undefined; edits: Edits }) {
  const chosen = POST_DEFINE_ROWS.find((r) => r.name === selected);
  const ordered = chosen ? [chosen, ...POST_DEFINE_ROWS.filter((r) => r !== chosen)] : POST_DEFINE_ROWS;
  const { shown: rows, search } = useListSearch(ordered, 'Search game defaults', r => [r.name, r.group, r.label, r.hint].join(' '));
  return (
    <>
      <p className="fc-note"><Terms>These rules point to items. The game looks up the chosen item after loading all mods.</Terms></p>
      {search}
      {Array.from(new Set(rows.map((r) => r.group))).map((group) => <section key={group}>
        <h3>{group}</h3>
        <div className="column-grid rj-form-grid rj-auto">{rows.filter((r) => r.group === group).map((row) =>
          <DefaultChoice key={row.name} row={row} edits={edits} />)}</div>
      </section>)}
    </>
  );
}
