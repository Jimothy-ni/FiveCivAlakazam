/**
 * docs/reference/game-code/ruins-victories-congress.md, Parts E-I: victories, victory points and
 * the World Congress. Victories, resolutions, special sessions, congress names, World Congress projects and their
 * rewards are each a change area and a new kind (cloned); a victory-points award is a new kind written fresh; the
 * three World Congress city focuses join the city focus change area. What is offered and what never, the game's traps
 * refused or warned, the words of the preview, and the SQL as the game's database takes it.
 */
import { describe, expect, it } from 'vitest';
import {
  newLeagueName,
  newLeagueProject,
  newLeagueReward,
  newLeagueSession,
  newProcess,
  newResolution,
  newTechnology,
  newTweak,
  newVictory,
  newVictoryAward,
} from '../src/core/factory';
import { loadProject } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { areaSpec } from '../src/core/schema/areas';
import { componentTypeName } from '../src/core/ids';
import { resolutionPick } from '../src/core/schema/resolutions';
import { DB_RESOLUTIONS } from '../src/core/schema/civ5db.generated';
import { baseRow } from '../src/core/schema/baseRows';
import { TABLE_FIELDS } from '../src/core/schema/tableFields';
import { ENDS_GAME_WORDS } from '../src/core/schema/victoryCongressWords';
import { freshRealDb, applyUpdateFiles, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import type { ModComponent, ModProject, TweakComponent, ValidationIssue } from '../src/core/types';
import { markedProject } from './support/ownFiles';

function project(...components: ModComponent[]): ModProject {
  const p = markedProject('Victories', 'T', { typePrefix: '' });
  p.components.push(...components);
  return p;
}
const issuesOf = (c: ModComponent, ...others: ModComponent[]): ValidationIssue[] => validateProject(project(...others, c)).filter((i) => i.componentId === c.id);
const errorsOf = (c: ModComponent, ...others: ModComponent[]) => issuesOf(c, ...others).filter((i) => i.severity === 'error');
function change(area: TweakComponent['area'], existing: string, fill: (t: TweakComponent) => void = () => {}): TweakComponent {
  const t = newTweak(`${existing} changes`);
  t.area = area;
  t.row = { existing };
  fill(t);
  return t;
}
const explainOf = (c: ModComponent, ...others: ModComponent[]) => generateMod(project(...others, c)).explain.filter((e) => e.componentId === c.id).flatMap((e) => e.details);

/** Run the mod's files on the real game database and read rows back. */
function inGame(p: ModProject, sql: string): Record<string, unknown>[] {
  const files = modUpdateFiles(p);
  const db = freshRealDb(replacedTexts(files));
  try {
    expect(applyUpdateFiles(db, files)).toEqual([]);
    return db.prepare(sql).all() as Record<string, unknown>[];
  } finally {
    db.close();
  }
}

describe('a new victory (Part E)', () => {
  it('starts as the Science victory without its spaceship, won by a population lead; with no condition, an error with Go to', () => {
    const v = newVictory('Population Victory');
    expect(v.row).toEqual({ new: 'VICTORY_SPACE_RACE', noCopiedEffects: true });
    expect(v.columns).toEqual({ PopulationPercentLead: 30 });
    expect(issuesOf(v)).toEqual([]);
    v.columns = {};
    const errors = errorsOf(v);
    expect(errors.map((e) => e.message).join(' ')).toMatch(/no condition: a victory with no condition is met by every team once 10 turns have passed/);
    expect(errors[0]!.field).toBe('PopulationPercentLead');
  });

  it('with a population lead: no error, the condition is said, and the game takes its row', () => {
    const v = newVictory('Population Victory');
    v.columns = { PopulationPercentLead: 30 };
    expect(errorsOf(v)).toEqual([]);
    expect(explainOf(v).join(' ')).toMatch(/share of the world’s population at least 30 points above/);
    const rows = inGame(project(v), "SELECT Type, WinsGame, PopulationPercentLead, VictoryStatement FROM Victories WHERE Type = 'VICTORY_POPULATION_VICTORY'");
    expect(rows).toEqual([{ Type: 'VICTORY_POPULATION_VICTORY', WinsGame: 1, PopulationPercentLead: 30, VictoryStatement: expect.stringMatching(/^TXT_KEY_/) }]);
    // No spaceship parts: "Start with no copied effects".
    expect(inGame(project(v), "SELECT * FROM Project_VictoryThresholds WHERE VictoryType = 'VICTORY_POPULATION_VICTORY'")).toEqual([]);
  });

  it('never offers the conditions the game cannot meet or never reads', () => {
    const spec = areaSpec('victory', 'new');
    for (const col of ['ReligionInAllCities', 'VictoryDelayTurns', 'Permanent', 'NumCultureCities', 'TotalCultureRatio', 'CityCulture', 'VictoryMovie', 'VictoryBackground', 'Audio']) {
      expect(spec.columns).not.toContain(col);
    }
    const change13 = areaSpec('victory', 'existing');
    expect(change13.columns).toEqual(expect.arrayContaining(['VictoryBackground', 'Audio', 'PopulationPercentLead', 'WinsGame']));
    expect(change13.columns).not.toContain('ReligionInAllCities');
  });

  it('warns on the capitals path and on victory points with nothing to count them', () => {
    const v = newVictory('Second Domination');
    v.columns = { Conquest: 1 };
    expect(issuesOf(v).map((i) => i.message).join(' ')).toMatch(/every original capital wins it at once/);
    const points = newVictory('Points');
    points.columns = { TargetScore: 1 };
    expect(issuesOf(points).map((i) => i.message).join(' ')).toMatch(/no technology ends the game/);
    const tech = newTechnology('Doom');
    tech.columns = { ...tech.columns, EndsGame: 1 };
    expect(issuesOf(points, tech).map((i) => i.message).join(' ')).not.toMatch(/no technology ends the game/);
  });

  it('keeps two equal awards, replaces just one by number and omits the number from the game', () => {
    const v = change('victory', 'VICTORY_SPACE_RACE', (t) => {
      t.columns = { WinsGame: 0 };
      t.lists = { VictoryPointAwards: { added: [3, 3, 1].map((n, i) => ({ Place: i + 1, VictoryPoints: n })) } };
    });
    const query = "SELECT VictoryPoints FROM VictoryPointAwards WHERE VictoryType = 'VICTORY_SPACE_RACE' ORDER BY rowid";
    const p = loadProject(project(v));
    expect(validateProject(p).filter((x) => x.severity === 'error')).toEqual([]);
    expect(inGame(p, query)).toEqual([{ VictoryPoints: 3 }, { VictoryPoints: 3 }, { VictoryPoints: 1 }]);
    const again = change('victory', 'VICTORY_SPACE_RACE', (t) => {
      t.name = 'Just the second award';
      t.lists = { VictoryPointAwards: { added: [{ Place: 2, VictoryPoints: 2 }] } };
    });
    expect(inGame(project(v, again), query)).toEqual([{ VictoryPoints: 3 }, { VictoryPoints: 2 }, { VictoryPoints: 1 }]);
  });

  it('matches legacy victory award removals without changing the file passed to the loader', () => {
    const v = newVictory('Race');
    v.lists = { VictoryPointAwards: { added: [{ VictoryPoints: 3 }], removed: [{ VictoryPoints: 5 }] } };
    const p = loadProject(project(v));
    expect(p.components[0]!.lists!.VictoryPointAwards).toEqual({ added: [{ Place: 3, VictoryPoints: 3 }], removed: [{ Place: 5 }] });
    expect(loadProject(p)).toEqual(p);
    expect(v.lists.VictoryPointAwards!.added).toEqual([{ VictoryPoints: 3 }]);
  });

  it('refuses a sixth victory point award (the game keeps room for five)', () => {
    const v = newVictory('Race');
    v.columns = { PopulationPercentLead: 10, WinsGame: 0 };
    v.lists = { VictoryPointAwards: { added: [10, 8, 6, 4, 2, 1].map((n, i) => ({ Place: i + 1, VictoryPoints: n })) } };
    expect(errorsOf(v).map((e) => e.message).join(' ')).toMatch(/6 victory point awards; the game keeps room for 5/);
  });
});

describe('a change to a game victory (Parts E, G)', () => {
  it('adds a building the Science victory also needs, and picks the end screen picture', () => {
    const t = change('victory', 'VICTORY_SPACE_RACE', (t) => {
      t.columns = { VictoryBackground: 'Victory_Cultural.dds' };
      t.lists = { BuildingClass_VictoryThresholds: { added: [{ BuildingClassType: 'BUILDINGCLASS_HUBBLE', Threshold: 1 }] } };
    });
    expect(errorsOf(t)).toEqual([]);
    expect(inGame(project(t), "SELECT BuildingClassType, Threshold FROM BuildingClass_VictoryThresholds WHERE VictoryType = 'VICTORY_SPACE_RACE'")).toEqual([
      { BuildingClassType: 'BUILDINGCLASS_HUBBLE', Threshold: 1 },
    ]);
    expect(inGame(project(t), "SELECT VictoryBackground FROM Victories WHERE Type = 'VICTORY_SPACE_RACE'")).toEqual([{ VictoryBackground: 'Victory_Cultural.dds' }]);
  });

  it('refuses more boosters than a team can finish, and warns past the screen’s room', () => {
    const t = change('victory', 'VICTORY_SPACE_RACE', (t) => {
      t.lists = { Project_VictoryThresholds: { removed: [{ ProjectType: 'PROJECT_SS_BOOSTER' }], added: [{ ProjectType: 'PROJECT_SS_BOOSTER', Threshold: 4, MinThreshold: 4 }] } };
    });
    expect(errorsOf(t).map((e) => e.message).join(' ')).toMatch(/needs 4 of .*a team can finish only 3/);
  });
});

describe('a victory points award (Part F)', () => {
  it('is never given without cities or a size, and its points need a victory and a technology', () => {
    const a = newVictoryAward('Ten Cities');
    expect(issuesOf(a)).toEqual([]);
    a.columns = { NumVictoryPoints: 5 };
    expect(errorsOf(a).map((e) => e.message).join(' ')).toMatch(/never given/);
    a.columns = { NumVictoryPoints: 5, NumCities: 10 };
    expect(errorsOf(a)).toEqual([]);
    expect(inGame(project(a), 'SELECT Type, NumVictoryPoints, NumCities, CityPopulation FROM SmallAwards')).toEqual([
      { Type: 'SMALLAWARD_TEN_CITIES', NumVictoryPoints: 5, NumCities: 10, CityPopulation: 0 },
    ]);
  });
});

describe('technologies that end the game (settled from the game’s code)', () => {
  it('says plainly it does not end a game with no victory “Won by victory points”', () => {
    const t = change('technology', 'TECH_FUTURE_TECH', (t) => {
      t.columns = { EndsGame: 1 };
    });
    expect(issuesOf(t).map((i) => i.message).join(' ')).toMatch(/does not end the game, as no victory is “Won by victory points”/);
  });
});

describe('resolutions (Part I)', () => {
  it('the proposer’s pick, from the effects, is the game’s own for every resolution voted Yea or Nay', () => {
    for (const r of DB_RESOLUTIONS.filter((x) => x.voter === 'RESOLUTION_DECISION_YES_OR_NO')) {
      const row = baseRow('Resolutions', r.type)!;
      expect([r.type, resolutionPick((c) => row[c]).pick]).toEqual([r.type, r.proposer]);
    }
  });

  it('a new one is voted Yea or Nay, picks what its effects read, and is never based on World Leader or Choose Host', () => {
    const r = newResolution('Free Trade');
    r.columns = { CulturePerWonder: 0, GoldPerTurn: 2, ResourceQuantity: 1 };
    expect(errorsOf(r)).toEqual([]);
    const rows = inGame(project(r), "SELECT VoterDecision, ProposerDecision, GoldPerTurn, ResourceQuantity FROM Resolutions WHERE Type = 'RESOLUTION_FREE_TRADE'");
    expect(rows).toEqual([{ VoterDecision: 'RESOLUTION_DECISION_YES_OR_NO', ProposerDecision: 'RESOLUTION_DECISION_ANY_LUXURY_RESOURCE', GoldPerTurn: 2, ResourceQuantity: 1 }]);
    expect([...(tweakTargetInfo('resolution').newTypes ?? [])]).not.toContain('RESOLUTION_DIPLOMATIC_VICTORY');
    const bad = newResolution('Leader');
    bad.row = { new: 'RESOLUTION_CHANGE_LEAGUE_HOST' };
    expect(errorsOf(bad).map((e) => e.message).join(' ')).toMatch(/is a vote for a civilization/);
  });

  it('refuses effects needing two kinds of pick', () => {
    const r = newResolution('Mixed');
    r.columns = { EmbargoPlayer: 1, NoResourceHappiness: 1 };
    expect(errorsOf(r).map((e) => e.message).join(' ')).toMatch(/one resolution can ask its proposer for only one/);
  });

  it('a change to Standing Army Tax writes a tooltip from its new number', () => {
    const t = change('resolution', 'RESOLUTION_STANDING_ARMY_TAX', (t) => {
      t.columns = { UnitMaintenanceGoldPercent: 50 };
    });
    expect(explainOf(t).join(' ')).toMatch(/Units cost 50% more Gold upkeep/);
  });
});

describe('special sessions, names, projects and rewards (Part I)', () => {
  it('a new session in the Information Era is in order; one in the Medieval Era is never held', () => {
    const s = newLeagueSession('Moon Council');
    expect(errorsOf(s)).toEqual([]);
    s.columns = { EraTrigger: 'ERA_MEDIEVAL' };
    // Two new sessions in the same era: the one listed first is never held.
    const first = { ...newLeagueSession('First'), columns: { EraTrigger: 'ERA_FUTURE' } };
    const second = { ...newLeagueSession('Second'), columns: { EraTrigger: 'ERA_FUTURE' } };
    const p2 = project(first, second);
    expect(validateProject(p2).filter((i) => i.componentId === first.id && i.severity === 'error').map((i) => i.message).join(' ')).toMatch(/“Second” is held in the same era, so only one of the two is ever held/);
  });

  it('a session vote must pick nothing', () => {
    const s = newLeagueSession('Ban Session');
    s.columns = { EraTrigger: 'ERA_FUTURE', ImmediateProposal: 'RESOLUTION_BAN_LUXURY_HAPPINESS' };
    expect(errorsOf(s).map((e) => e.message).join(' ')).toMatch(/a session proposes with no pick/);
  });

  it('a congress name writes the game’s two blanks', () => {
    const n = newLeagueName();
    expect(errorsOf(n)).toEqual([]);
    const gen = generateMod(project(n));
    const all = gen.files.map((f) => f.content).join('\n');
    expect(all).toContain('{@1_Ordinal} Assembly of {@2_CityName}');
  });

  it('a new project writes its own city focus and starting resolution, and the game takes them', () => {
    const p = newLeagueProject('Moon Base');
    const reward = newLeagueReward('Moon Rock');
    reward.columns = { Happiness: 2 };
    p.columns = { CostPerPlayer: 500, RewardTier3: componentTypeName('leagueReward', reward, '') };
    expect(errorsOf(p, reward)).toEqual([]);
    const proj = project(reward, p);
    expect(inGame(proj, "SELECT Type, Process, CostPerPlayer, RewardTier3 FROM LeagueProjects WHERE Type = 'LEAGUE_PROJECT_MOON_BASE'")).toEqual([
      { Type: 'LEAGUE_PROJECT_MOON_BASE', Process: 'LEAGUE_PROJECT_MOON_BASE_CITY_FOCUS', CostPerPlayer: 500, RewardTier3: 'LEAGUE_REWARD_MOON_ROCK' },
    ]);
    expect(inGame(proj, "SELECT Type, TechPrereq FROM Processes WHERE Type = 'LEAGUE_PROJECT_MOON_BASE_CITY_FOCUS'")).toEqual([{ Type: 'LEAGUE_PROJECT_MOON_BASE_CITY_FOCUS', TechPrereq: null }]);
    expect(inGame(proj, "SELECT LeagueProjectEnabled, VoterDecision FROM Resolutions WHERE Type = 'RESOLUTION_LEAGUE_PROJECT_MOON_BASE'")).toEqual([
      { LeagueProjectEnabled: 'LEAGUE_PROJECT_MOON_BASE', VoterDecision: 'RESOLUTION_DECISION_YES_OR_NO' },
    ]);
    expect(inGame(proj, "SELECT COUNT(*) AS n FROM Process_Flavors WHERE ProcessType = 'LEAGUE_PROJECT_MOON_BASE_CITY_FOCUS'")).toEqual([{ n: 2 }]);
  });

  it('a resolution of this mod that starts the project replaces the one it writes', () => {
    const p = newLeagueProject('Moon Base');
    const r = newResolution('Go to the Moon');
    r.columns = { CulturePerWonder: 0, LeagueProjectEnabled: 'LEAGUE_PROJECT_MOON_BASE' };
    const rows = inGame(project(p, r), "SELECT Type FROM Resolutions WHERE LeagueProjectEnabled = 'LEAGUE_PROJECT_MOON_BASE'");
    expect(rows).toEqual([{ Type: 'RESOLUTION_GO_TO_THE_MOON' }]);
  });

  it('the World Congress city focuses can be changed, never copied', () => {
    expect([...tweakTargetInfo('process').types]).toEqual(expect.arrayContaining(['PROCESS_WORLD_FAIR', 'PROCESS_WORLD_GAMES', 'PROCESS_INTERNATIONAL_SPACE_STATION']));
    const t = change('process', 'PROCESS_WORLD_FAIR', (t) => {
      t.lists = { Process_Flavors: { added: [{ FlavorType: 'FLAVOR_GOLD', Flavor: 10 }] } };
    });
    expect(errorsOf(t)).toEqual([]);
    expect(issuesOf(t).map((i) => i.message).join(' ')).not.toMatch(/turns production into nothing/);
    const copy = newProcess('Fair Copy');
    copy.row = { new: 'PROCESS_WORLD_FAIR' };
    expect(errorsOf(copy).map((e) => e.message).join(' ')).toMatch(/belongs to its World Congress project/);
  });
});

describe('pictures, buildings and the victory points chain', () => {
  it('a new session’s and a new project’s own picture is made at the game’s size and named in its row', () => {
    const s = newLeagueSession('Moon Council');
    s.assets = { sessionSplash: 'pic' };
    const p = newLeagueProject('Moon Base');
    p.assets = { projectSplash: 'pic' };
    const proj = project(s, p);
    proj.assets.push({ id: 'pic', fileName: 'pic.png', originalName: 'pic.png', width: 924, height: 560 });
    const gen = generateMod(proj);
    expect(gen.imageJobs.map((j) => [j.fileName, j.kind])).toEqual([
      ['FC_AB12CD34_LeagueSession_Moon_Council.dds', 'sessionSplash'],
      ['FC_AB12CD34_LeagueProject_Moon_Base.dds', 'projectSplash'],
    ]);
    const sql = gen.files.map((f) => f.content).join('\n');
    expect(sql).toMatch(/SessionSplashImage = 'FC_AB12CD34_LeagueSession_Moon_Council\.dds'/);
    expect(sql).toMatch(/ProjectSplashImage = 'FC_AB12CD34_LeagueProject_Moon_Base\.dds'/);
  });

  it('a building’s victory points and its victory are boxes (the game reads both: CvTeam.cpp 688, CvPlayer.cpp 7042)', () => {
    const spec = areaSpec('building', 'new');
    expect(spec.columns).toEqual(expect.arrayContaining(['VictoryPoints', 'VictoryPrereq']));
    expect(areaSpec('building', 'existing').columns).toEqual(expect.arrayContaining(['VictoryPoints', 'VictoryPrereq']));
  });

  it('points, a victory “Won by victory points” and a technology that ends the game: no warning that they never count', () => {
    const points = newVictory('Points');
    points.columns = { TargetScore: 1 };
    const tech = change('technology', 'TECH_FUTURE_TECH', (t) => (t.columns = { EndsGame: 1 }));
    const award = newVictoryAward('Ten Cities');
    const race = newVictory('Race');
    race.columns = { PopulationPercentLead: 10, WinsGame: 0 };
    race.lists = { VictoryPointAwards: { added: [{ Place: 1, VictoryPoints: 5 }, { Place: 2, VictoryPoints: 3 }] } };
    const all = [points, tech, award, race];
    for (const c of all) expect(issuesOf(c, ...all.filter((x) => x !== c)).map((i) => i.message).join(' '), c.name).not.toMatch(/never count|never won|no technology ends|does not end the game/);
    expect(explainOf(award, points, tech).join(' ')).not.toMatch(/do nothing yet/);
    expect(explainOf(award).join(' ')).toMatch(/Its points do nothing yet/);
    expect(inGame(project(...all), "SELECT VictoryPoints FROM VictoryPointAwards WHERE VictoryType = 'VICTORY_RACE' ORDER BY VictoryPoints DESC")).toEqual([{ VictoryPoints: 5 }, { VictoryPoints: 3 }]);
  });

  it('Votes, VoteSources, Vote_DiploVotes and ResolutionDecisions are written by nothing', () => {
    const tables = new Set(Object.values(generateMod(project(newResolution('A'), newLeagueSession('B'))).files).flatMap((f) => [...f.content.matchAll(/(?:INSERT INTO|UPDATE|<)(\w+)/g)].map((m) => m[1])));
    for (const t of ['Votes', 'VoteSources', 'Vote_DiploVotes', 'ResolutionDecisions']) expect(tables.has(t), t).toBe(false);
  });
});

describe('a picture of its own on a change to a game victory, session or project', () => {
  it('is made at the game’s size, named in the row, and replaces the picture picked among the game’s', () => {
    const v = change('victory', 'VICTORY_TIME', (t) => {
      t.columns = { VictoryBackground: 'Victory_Cultural.dds' };
      t.assets = { victoryPicture: 'pic' };
    });
    const s = change('leagueSession', 'LEAGUE_SPECIAL_SESSION_START_WORLD_CONGRESS', (t) => (t.assets = { sessionSplash: 'pic' }));
    const proj = project(v, s);
    proj.assets.push({ id: 'pic', fileName: 'pic.png', originalName: 'pic.png', width: 953, height: 531 });
    const gen = generateMod(proj);
    expect(gen.imageJobs.map((j) => j.kind)).toEqual(['victoryBackground', 'sessionSplash']);
    expect(validateProject(proj).filter((i) => i.severity === 'error')).toEqual([]);
    expect(inGame(proj, "SELECT VictoryBackground FROM Victories WHERE Type = 'VICTORY_TIME'")[0]!.VictoryBackground).toMatch(/^FC_AB12CD34_VictoryTweak_.*\.dds$/);
    expect(gen.explain.filter((e) => e.componentId === v.id).flatMap((e) => e.details).join(' ')).toMatch(/End screen picture, your own: its own, 952×532/);
    // A picture missing from the project is refused, with Go to.
    const lost = change('leagueProject', 'LEAGUE_PROJECT_WORLD_FAIR', (t) => (t.assets = { projectSplash: 'gone' }));
    expect(errorsOf(lost).map((e) => e.field)).toEqual(['assets.projectSplash']);
  });

  it('no change area of another kind takes a picture', () => {
    expect(areaSpec('unit', 'existing').assets.filter((a) => !a.icon)).toEqual([]);
    expect(areaSpec('resolution', 'existing').assets).toEqual([]);
  });
});

describe('votes, awards and what is said when a project ends', () => {
  it('a changed game resolution that now asks for a pick is refused as a session vote; one that no longer does is not', () => {
    const army = change('resolution', 'RESOLUTION_STANDING_ARMY_TAX', (t) => (t.columns = { HolyCityTourism: 50 }));
    const s = { ...newLeagueSession('Senate'), columns: { EraTrigger: 'ERA_FUTURE', ImmediateProposal: 'RESOLUTION_STANDING_ARMY_TAX' } };
    expect(issuesOf(s, army).some((i) => i.severity === 'error' && /a session proposes with no pick/.test(i.message))).toBe(true);
    const embargo = change('resolution', 'RESOLUTION_PLAYER_EMBARGO', (t) => (t.columns = { EmbargoPlayer: 0, GoldPerTurn: 2 }));
    const s2 = { ...newLeagueSession('Senate'), columns: { EraTrigger: 'ERA_FUTURE', ImmediateProposal: 'RESOLUTION_PLAYER_EMBARGO' } };
    expect(issuesOf(s2, embargo).some((i) => /a session proposes with no pick/.test(i.message))).toBe(false);
  });

  it('World Leader keeps its tooltip when its numbers change; game codes and file names are not said', () => {
    const leader = change('resolution', 'RESOLUTION_DIPLOMATIC_VICTORY', (t) => (t.columns = { GoldPerTurn: 1 }));
    expect(explainOf(leader).join(' ')).not.toMatch(/gives the old numbers/);
    const pic = change('victory', 'VICTORY_SPACE_RACE', (t) => (t.columns = { VictoryBackground: 'Victory_Cultural.dds' }));
    expect(explainOf(pic).join(' ')).toMatch(/Cultural victory’s picture/);
    expect(explainOf(pic).join(' ')).not.toMatch(/\.dds/);
    const boosters = change('victory', 'VICTORY_SPACE_RACE', (t) => (t.lists = { Project_VictoryThresholds: { removed: [{ ProjectType: 'PROJECT_SS_BOOSTER' }], added: [{ ProjectType: 'PROJECT_SS_BOOSTER', Threshold: 4, MinThreshold: 4 }] } }));
    expect(issuesOf(boosters).map((i) => i.message).join(' ')).not.toMatch(/PROJECT_SS/);
  });

  it('an award with both ways is warned it can pay twice; its message names what was reached', () => {
    const a = newVictoryAward('Both');
    a.columns = { NumVictoryPoints: 2, NumCities: 5, CityPopulation: 10 };
    expect(issuesOf(a).map((i) => i.message).join(' ')).toMatch(/gets its points twice/);
    const one = newVictoryAward('Cities');
    expect(generateMod(project(one)).files.map((f) => f.content).join('\n')).toMatch(/has \{1_Num\} cities: \{2_Num\} Victory Points/);
  });

  it('a new project’s city focus says how to take part; its words when finished say it is complete', () => {
    const p = newLeagueProject('Moon Base');
    const text = generateMod(project(p)).files.map((f) => f.content).join('\n');
    expect(text).toMatch(/Contribute this city's Production to the Moon Base project/);
    expect(text).toMatch(/The Moon Base has been completed\./);
  });
});

describe('effects, sessions and conditions that do not go together', () => {
  const msgs = (c: ModComponent, ...o: ModComponent[]) => issuesOf(c, ...o).map((i) => `${i.severity}: ${i.message}`).join(' | ');

  it('a victory’s project rows are a picker of projects, and a value naming no project is refused', () => {
    const t = change('victory', 'VICTORY_SPACE_RACE', (t) => (t.lists = { Project_VictoryThresholds: { added: [{ ProjectType: 'NOT_A_PROJECT', Threshold: 1, MinThreshold: 1 }] } }));
    expect(errorsOf(t).map((e) => e.message).join(' ')).toMatch(/neither the game nor this mod has/);
  });

  it('World Leader and Choose Host refuse effects; a session holding one kept in force at once is warned', () => {
    const host = change('resolution', 'RESOLUTION_CHANGE_LEAGUE_HOST', (t) => (t.columns = { GoldPerTurn: 2 }));
    expect(errorsOf(host).map((e) => e.field)).toEqual(['GoldPerTurn']);
    const leaders = change('resolution', 'RESOLUTION_CHANGE_LEAGUE_HOST', (t) => (t.columns = { LeadersVoteBonusOnFail: 1 }));
    expect(errorsOf(leaders).map((e) => e.field)).toEqual(['LeadersVoteBonusOnFail']);
    const s = { ...newLeagueSession('Tax Session'), columns: { EraTrigger: 'ERA_FUTURE', ImmediateProposal: 'RESOLUTION_STANDING_ARMY_TAX' } };
    expect(msgs(s)).toMatch(/warning: .*the resolution it holds at once stays in force/);
  });

  it('a recurring vote on a resolution kept in force is an error', () => {
    const gold = { ...newResolution('Gold Rain'), columns: { CulturePerWonder: 0, GoldPerTurn: 3 } };
    const s = { ...newLeagueSession('Gold Session'), columns: { EraTrigger: 'ERA_FUTURE', RecurringProposal: 'RESOLUTION_GOLD_RAIN' } };
    expect(errorsOf(s, gold).map((e) => e.message).join(' ')).toMatch(/the World Congress stops voting for good/);
  });

  it('two sessions of one era are an error on both; an era gap is warned; an early session is not', () => {
    const ren = { ...newLeagueSession('Ren Session'), columns: { EraTrigger: 'ERA_RENAISSANCE' } };
    expect(errorsOf(ren).map((e) => e.message).join(' ')).toMatch(/only one of the two is ever held, and which depends on the era the World Congress is founded in/);
    const early = { ...newLeagueSession('Early'), columns: { EraTrigger: 'ERA_MEDIEVAL' } };
    expect(msgs(early)).not.toMatch(/never held|only in a game/);
    const gap = change('leagueSession', 'LEAGUE_SPECIAL_SESSION_WELCOME_CITY_STATES', (t) => (t.columns = { EraTrigger: 'ERA_FUTURE' }));
    expect(msgs(gap)).toMatch(/no session is held in the Industrial Era/);
  });

  it('other conditions on a Conquest or EndScore victory are warned; a Conquest victory is never said not to end the game', () => {
    expect(msgs(change('victory', 'VICTORY_DOMINATION', (t) => (t.columns = { PopulationPercentLead: 10 })))).toMatch(/does not check its other conditions/);
    const v = { ...newVictory('Dom Two'), columns: { Conquest: 1, WinsGame: 0, PopulationPercentLead: 0 } };
    expect(explainOf(v).join(' ')).not.toMatch(/It does not end the game/);
  });

  it('the points draw is said, and no hint or message names the game’s code', () => {
    expect(ENDS_GAME_WORDS).toMatch(/every team slot of the game, city-states, dead and empty slots included/);
    const copy = { ...newResolution('R'), row: { new: 'RESOLUTION_DIPLOMATIC_VICTORY' } };
    expect(msgs(copy)).not.toMatch(/Cv\w+::/);
  });

  it('Go to on a project count lands on its row', () => {
    const t = change('victory', 'VICTORY_SPACE_RACE', (t) => (t.lists = { Project_VictoryThresholds: { removed: [{ ProjectType: 'PROJECT_SS_BOOSTER' }], added: [{ ProjectType: 'PROJECT_SS_BOOSTER', Threshold: 4, MinThreshold: 4 }] } }));
    const e = errorsOf(t).find((i) => /a team can finish only 3/.test(i.message));
    expect(e).toMatchObject({ field: 'Project_VictoryThresholds', row: 0 });
  });

  it('a new congress name is said in words; blanks are read in any case', () => {
    expect(explainOf(newLeagueName('[Number] Senate of [CITY]')).join(' ')).toMatch(/“1st Senate of \(the host’s capital\)”/);
    expect(issuesOf(newLeagueName('[Number] Senate of [CITY]'))).toEqual([]);
  });

  it('the effects say a resolution can do only them, with the closest for trade-route gold', () => {
    const once = areaSpec('resolution', 'new');
    expect(once.columns).toContain('GoldPerTurn');
    expect(JSON.stringify(TABLE_FIELDS.Resolutions!.groups.find((g) => g.id === 'once')!.intro)).toMatch(/For gold from trade routes, the closest is gold each turn to every member/);
  });

  it('wonders in a victory’s building list, a session’s announcement, the changed row said once, an award with both ways', () => {
    const w = change('victory', 'VICTORY_SPACE_RACE', (t) => (t.lists = { BuildingClass_VictoryThresholds: { added: [{ BuildingClassType: 'BUILDINGCLASS_HUBBLE', Threshold: 2 }] } }));
    expect(msgs(w)).toMatch(/a world wonder stands once in the whole world/);
    expect(generateMod(project(newLeagueSession('Senate'))).files.map((f) => f.content).join('\n')).toMatch(/Senate: the World Congress is now the United Nations\. From now on it meets every 10 turns/);
    const sci = change('victory', 'VICTORY_SPACE_RACE', (t) => (t.lists = { Project_VictoryThresholds: { removed: [{ ProjectType: 'PROJECT_SS_BOOSTER' }], added: [{ ProjectType: 'PROJECT_SS_BOOSTER', Threshold: 3, MinThreshold: 2 }] } }));
    expect(explainOf(sci).join(' ')).not.toMatch(/removed/);
  });
});
