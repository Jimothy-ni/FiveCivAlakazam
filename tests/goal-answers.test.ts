/**
 * Goals 5CAM or the game cannot do are said in "Add to your mod", with the closest thing it can: a beginner is never
 * left with "Nothing matches" for a goal people really arrive with.
 */
import { describe, expect, it } from 'vitest';
import { GOAL_ANSWERS, goalAnswers } from '../src/core/goalAnswers';
import { RULE_WORDS } from '../src/core/schema/defineWords';
import { CHANGE_AREAS, CREATE_CHOICES, gameItems, searchAdd } from '../src/renderer/src/addChoices';

const first = (q: string) => goalAnswers(q)[0]?.id;
const found = (q: string) => searchAdd(q, [], false);

describe('goals the app cannot do', () => {
  it.each(Object.entries({
    share: ['steam workshop', 'Steam Workshop', 'publish', 'publi', 'share my mod', 'upload'],
    languages: ['translation', 'language', 'translate', 'languages', 'French translation'],
    play: ['play my mod', 'test my mod', 'export'],
    upgrades: ['upgrade path', 'obsolete'],
    multiplayer: ['multiplayer', 'online'],
    'edit-mod': ['edit a mod', 'combine mods', 'modpack'],
    'other-games': ['civ 6'],
    code: ['dll', 'lua', 'sql', 'c++', 'xml'],
    interface: ['custom interface', 'ui', 'new screen', 'main menu'],
    scenario: ['scenario', 'scenarios'],
    events: ['random events', 'new quest'],
    'leader-animation': ['leader animation', 'animated leader', 'leaderhead'],
    model: ['reskin', 'new unit skin', 'texture'],
    video: ['movie'],
    'new-natural-wonder': ['new natural wonder'],
    'new-terrain': ['new terrain', 'add a terrain', 'custom terrains'],
    'new-yield': ['new yield', 'new currency'],
    'new-branch': ['new ideology', 'new policy branch'],
    'new-route': ['new road'],
    'new-specialist': ['new specialist', 'new great person'],
    'new-leader': ['new leader'],
    'smarter-ai': ['smarter AI', 'better ai'],
    'new-system': ['districts', 'vassals', 'colonies', 'climate', 'magic', 'governors'],
    achievement: ['achievements'],
    'remove-item': ['remove a unit', 'disable a civ'],
    'more-players': ['more civs', 'bigger map', '22 civs'],
    cheat: ['cheat menu'],
    stacking: ['one unit per tile'],
    'city-state-kind': ['new kind of city-state'],
    'terrain-fresh-water': ['snow fresh water'],
    'percent-faith': ['10 percent more faith'],
    'city-on-mountain': ['found a city on a mountain'],
    'buy-project': ['buy a project'],
    'more-workers': ['more workers', 'free workers', 'worker limit'],
    'more-sight': ['more sight', 'units see further', 'vision'],
    'trade-technologies': ['trade technologies', 'tech trading'],
    'ideology-era': ['ideology in the renaissance'],
    'ai-branch': ['stop the ai opening tradition'],
  }))('%s', (id, queries) => {
    for (const q of queries) expect(first(q), q).toBe(id);
  });

  it('an ordinary search gets no answer', () => {
    for (const q of ['swordsman', 'golden age', 'civilization', 'building', 'terrain', 'yield', 'leader', 'religion', 'museum', 'city-state', 'policy', 'policies', 'faith', 'mountain', 'new unit', 'new building', 'new religion', 'specialist', 'ideology', 'road', 'map', 'project', 'natural wonder', 'tradition', 'unit', 'guided missile', 'resource', 'french', 'add a yield to a farm', 'more gold for my civilization', 'new victory points award', 'project reward', 'new trade route', 'new land unit', 'text', 'leader', 'city by the sea', 'new tile improvement'])
      expect(goalAnswers(q).map((a) => a.id), q).toEqual([]);
  });

  it('“new …”, “custom …” and “color” find the thing itself', () => {
    expect(found('new religion').map((r) => r.words)).toContain('Create a religion');
    expect(found('custom unit').map((r) => r.words)).toContain('Create a unit');
    expect(found('color').length).toBeGreaterThan(0);
  });

  it('each says one short thing plainly, and its button opens something there is', () => {
    expect(new Set(GOAL_ANSWERS.map((a) => a.id)).size).toBe(GOAL_ANSWERS.length);
    for (const { id, says, closest } of GOAL_ANSWERS) {
      expect(says.length, id).toBeLessThan(340);
      expect(says, id).not.toMatch(/—|\.\./);
      if (!closest) continue;
      const o = closest.opens;
      if ('create' in o) expect(CREATE_CHOICES.some((c) => c.goal === o.create), id).toBe(true);
      if ('change' in o) expect(CHANGE_AREAS.some((a) => a.target === o.change), id).toBe(true);
      if ('item' in o) expect(gameItems(false).some((i) => i.area.target === o.item[0] && i.value === o.item[1]), id).toBe(true);
      if ('rule' in o) expect(Object.hasOwn(RULE_WORDS, o.rule), id).toBe(true);
    }
  });
});
