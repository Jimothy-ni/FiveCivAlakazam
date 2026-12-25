/**
 * Game rules of the victory and World Congress rows, written once over an item's view as
 * every rule is (./itemRules.ts): they hold for a new item and a change to the game's own alike. Each is read in the
 * game's code (docs/reference/game-code/ruins-victories-congress.md, "More on victories and the World Congress"); none has
 * been tried in a game yet (game tests G270-G298).
 */

import { quotedName } from '../format';
import { isNew } from '../types';
import { hasEndingTech, hasPointsVictory } from '../victoryReach';
import { itemView, viewOfType, type ItemView } from '../itemView';
import { componentTypeName } from '../ids';
import { isYes as on } from '../yes';
import { DB_LEAGUE_SESSIONS, DB_RESOLUTIONS } from '../schema/civ5db.generated';
import { hasCondition, NO_CONDITION_WORDS } from '../schema/victories';
import { VICTORY_POINT_AWARDS_MAX } from '../schema/tableFields/victories';
import { effectOn, EFFECT_COLUMNS, EFFECT_PICK, ONGOING_COLUMNS, PICK_WORDS, resolutionPick, effectLabel, gameResolution, YES_OR_NO } from '../schema/resolutions';
import { eraRank } from '../schema/worldCongress';
import { ERAS } from '../schema/civ5data';
import type { ItemRule, RuleIssue } from './itemRules';
import { num, set } from '../cells';

const issue = (severity: RuleIssue['severity'], field: string, message: string): RuleIssue => ({ severity, field, message });

/** A resolution's proposer pick, the game's (its row) or this mod's (from its effects); undefined when not known. */
function pickOf(type: string, view: ItemView): string | undefined {
  const r = viewOfType('Resolutions', type, view.context);
  if (!r) return DB_RESOLUTIONS.find((x) => x.type === type)?.proposer;
  if (r.mode === 'new') return resolutionPick((col) => r.get(col)).pick;
  return String(r.get('ProposerDecision') ?? gameResolution(type)?.proposer ?? '');
}

/** Whether a resolution (the game's, as this mod leaves it, or this mod's) has an effect kept in force once it passes. */
function keptInForce(type: string, view: ItemView): boolean {
  const r = viewOfType('Resolutions', type, view.context);
  return ONGOING_COLUMNS.some((c) => effectOn(r ? r.get(c) : undefined));
}

/** An era's name by its place (the game's, then this mod's in order). */
function eraName(rank: number, view: ItemView): string {
  if (rank < ERAS.length) return ERAS[rank]!.label;
  const own = (view.project?.components ?? []).filter((c) => isNew(c, 'era'));
  // The words around it say “Era” themselves.
  return own[rank - ERAS.length]?.name.trim().replace(/(?<!\s)\s+era$/i, '') || 'later';
}

/** The sessions as the game holds them: its four (as this mod leaves them), then this mod's new ones in the mod's order. */
function sessionOrder(view: ItemView): { type: string; era: number | undefined; un: boolean; recurring: unknown; immediate: unknown; name: string }[] {
  const ctx = view.context;
  const game = DB_LEAGUE_SESSIONS.map((s) => {
    const v = viewOfType('LeagueSpecialSessions', s.type, ctx);
    return { type: s.type, era: eraRank(String(v?.get('EraTrigger') ?? s.era), view.project, view.prefix), un: on(v?.get('UnitedNations')), recurring: v?.get('RecurringProposal'), immediate: v?.get('ImmediateProposal'), name: s.label };
  });
  const own = (view.project?.components ?? []).filter((c) => isNew(c, 'leagueSession')).map((c) => {
    const v = itemView(c, ctx);
    return { type: componentTypeName('leagueSession', c, view.prefix), era: eraRank(String(v.get('EraTrigger') ?? ''), view.project, view.prefix), un: on(v.get('UnitedNations')), recurring: v.get('RecurringProposal'), immediate: v.get('ImmediateProposal'), name: c.name.trim() || 'Unnamed' };
  });
  return [...game, ...own];
}

export const VICTORY_CONGRESS_RULES: ItemRule[] = [
  // ------------------------------------------------------------------ victories
  {
    // CvGame::testVictory (CvGame.cpp 8411-8730): every condition must hold, so none at all holds for every team.
    id: 'victory.needsCondition',
    areas: ['victory'],
    columns: ['Conquest', 'DiploVote', 'Influential', 'EndScore', 'TargetScore', 'FindAllNaturalWonders', 'PopulationPercentLead', 'LandPercent'],
    lists: ['BuildingClass_VictoryThresholds', 'Project_VictoryThresholds'],
    check: (view) =>
      hasCondition((c) => view.get(c), view.rows('BuildingClass_VictoryThresholds').length, view.rows('Project_VictoryThresholds').length)
        ? []
        : [issue('error', view.fieldOf('PopulationPercentLead'), `it has no condition: ${NO_CONDITION_WORDS}. Give it one under “What a team needs”.`)],
  },
  {
    // CvGame::DoTestConquestVictory (10325-10398): every Conquest victory that is on is given, the last one named.
    id: 'victory.capitalsPath',
    areas: ['victory'],
    columns: ['Conquest'],
    byOwnType: 'whether it is the Domination victory itself',
    check: (view) =>
      on(view.get('Conquest')) && view.ownType !== 'VICTORY_DOMINATION'
        ? [issue('warning', view.fieldOf('Conquest'), 'a team holding every original capital wins it at once, without its other conditions or lists, as it wins Domination; with Domination on too, the game names whichever comes later in its list.')]
        : [],
  },
  {
    // The capitals path (CvGame.cpp 10325-10398) and the last turn (8884-8930) name a winner without the other conditions.
    id: 'victory.conditionsIgnored',
    areas: ['victory'],
    columns: ['Conquest', 'EndScore', 'PopulationPercentLead', 'LandPercent', 'FindAllNaturalWonders', 'Influential', 'DiploVote', 'TargetScore'],
    lists: ['BuildingClass_VictoryThresholds', 'Project_VictoryThresholds'],
    check: (view) => {
      const way = on(view.get('Conquest')) ? 'holding every original capital' : on(view.get('EndScore')) ? 'the best score on the last turn' : undefined;
      if (!way) return [];
      const others = ['PopulationPercentLead', 'LandPercent'].some((c) => num(view.get(c)) > 0) || ['FindAllNaturalWonders', 'Influential', 'DiploVote', 'TargetScore'].some((c) => on(view.get(c)));
      const rows = view.rows('BuildingClass_VictoryThresholds').length + view.rows('Project_VictoryThresholds').length > 0;
      if (!others && !rows) return [];
      return [issue('warning', view.fieldOf(on(view.get('Conquest')) ? 'Conquest' : 'EndScore'), `it is also won by ${way}, and then the game does not check its other conditions or the counts in its lists, so those do nothing in that case.`)];
    },
  },
  {
    // The World Leader vote is held only while the Diplomatic victory is on (CvVotingClasses.cpp 2602-2621).
    id: 'victory.diploVote',
    areas: ['victory'],
    columns: ['DiploVote'],
    byOwnType: 'whether it is the Diplomatic victory itself',
    check: (view) =>
      on(view.get('DiploVote')) && view.ownType !== 'VICTORY_DIPLOMATIC'
        ? [issue('warning', view.fieldOf('DiploVote'), 'the World Congress elects a World Leader only in a game with the Diplomatic victory switched on, and that victory is won by the same vote; the game names one of the two at random.')]
        : [],
  },
  {
    // The first TargetScore victory names the winner when a game-ending technology is researched (8834-8880).
    id: 'victory.pointsNeedTech',
    areas: ['victory'],
    columns: ['TargetScore'],
    check: (view) =>
      on(view.get('TargetScore')) && !hasEndingTech(view.project)
        ? [issue('warning', view.fieldOf('TargetScore'), 'no technology ends the game, so it is never won: the game names it only when a technology that ends the game is researched. Give a technology “Researching it ends the game”.')]
        : [],
  },
  {
    // DoPlaceTeamInVictoryCompetition (6590-6653): awards only for a victory that does not end the game.
    id: 'victory.awardsNeedNoWin',
    areas: ['victory'],
    columns: ['WinsGame'],
    lists: ['VictoryPointAwards'],
    check: (view) => {
      const n = view.rows('VictoryPointAwards').length;
      const out: RuleIssue[] = [];
      if (n > VICTORY_POINT_AWARDS_MAX)
        out.push(issue('error', view.fieldOfList('VictoryPointAwards'), `it has ${n} victory point awards; the game keeps room for ${VICTORY_POINT_AWARDS_MAX}, and more would write past it, which can crash the game. Keep ${VICTORY_POINT_AWARDS_MAX} at most.`));
      if (n > 0 && !(view.get('WinsGame') === 0 || view.get('WinsGame') === false || view.get('WinsGame') === '0'))
        out.push(issue('warning', view.fieldOfList('VictoryPointAwards'), 'its victory point awards are never given: only a victory that does not end the game gives them. Turn off “Ends the game with a win”, or remove them.'));
      if (n > 0 && !hasPointsVictory(view.project, view.prefix))
        out.push(issue('warning', view.fieldOfList('VictoryPointAwards'), 'victory points count only when a technology that ends the game is researched and some victory is “Won by victory points”; this mod has none.'));
      return out;
    },
  },
  // ------------------------------------------------------------------ victory points
  {
    // CvTeam::processBuilding (CvTeam.cpp 688): a building's points, counted only when a technology ends the game.
    id: 'building.victoryPointsCount',
    areas: ['building'],
    columns: ['VictoryPoints'],
    check: (view) =>
      num(view.get('VictoryPoints')) !== 0 && (!hasPointsVictory(view.project, view.prefix) || !hasEndingTech(view.project))
        ? [issue('warning', view.fieldOf('VictoryPoints'), 'its victory points never count: they decide a winner only when a technology that ends the game is researched and a victory is “Won by victory points”, and this mod does not have both.')]
        : [],
  },
  {
    // CvTeam.cpp 6228-6231, CvGame.cpp 8834-8880 (docs/reference/game-code/ruins-victories-congress.md).
    id: 'technology.endsGame',
    areas: ['technology'],
    columns: ['EndsGame'],
    check: (view) =>
      on(view.get('EndsGame')) && !hasPointsVictory(view.project, view.prefix)
        ? [
            issue(
              'warning',
              view.fieldOf('EndsGame'),
              'researching it does not end the game, as no victory is “Won by victory points” (the game has none): from then on the game draws a winner at random every turn with no victory to show, and no longer gives the Time victory on the last turn. Make a victory “Won by victory points” too, or turn this off.'
            ),
          ]
        : [],
  },
  // ------------------------------------------------------------------ resolutions
  {
    // Each effect reads one kind of pick (CvVotingClasses.cpp 1233-1258).
    id: 'resolution.onePick',
    areas: ['resolution'],
    columns: Object.keys(EFFECT_PICK),
    check: (view) => {
      const game = view.mode === 'existing' ? gameResolution(view.ownType) : undefined;
      const r = resolutionPick((c) => view.get(c));
      if (r.clash)
        return [issue('error', view.fieldOf(r.clash[1]), `“${effectLabel(r.clash[0])}” works on ${PICK_WORDS[EFFECT_PICK[r.clash[0]]!]} and “${effectLabel(r.clash[1])}” on ${PICK_WORDS[EFFECT_PICK[r.clash[1]]!]}; one resolution can ask its proposer for only one. Make two resolutions.`)];
      if (game && game.voter !== YES_OR_NO && r.pick !== 'RESOLUTION_DECISION_NONE')
        return [issue('error', view.fieldOf(r.by[0]!), `its vote names a civilization and its proposer picks nothing, so “${effectLabel(r.by[0]!)}” would have nothing to work on.`)];
      return [];
    },
  },
  {
    // A game resolution keeps its vote and its effects (World Leader and Choose Host have theirs as columns of their own).
    id: 'resolution.doesSomething',
    areas: ['resolution'],
    columns: [...EFFECT_COLUMNS],
    check: (view) => {
      if (on(view.get('DiplomaticVictory')) || on(view.get('ChangeLeagueHost'))) return [];
      return EFFECT_COLUMNS.some((c) => effectOn(view.get(c))) ? [] : [issue('warning', view.fieldOf('CulturePerWonder'), 'it does nothing: no effect is set, so passing it changes nothing. Give it an effect under “What it does”.')];
    },
  },
  {
    // NoProposalByPlayer (CanProposeEnact 2419-2428): only a session's vote puts it forward, and a session proposes with no pick.
    id: 'resolution.sessionOnly',
    areas: ['resolution'],
    columns: ['NoProposalByPlayer', ...Object.keys(EFFECT_PICK)],
    byOwnType: 'whether a session names it',
    check: (view) => {
      if (!on(view.get('NoProposalByPlayer')) || !view.ownType || gameResolution(view.ownType)?.voter === 'RESOLUTION_DECISION_MAJOR_CIV_MEMBER') return [];
      if (resolutionPick((c) => view.get(c)).pick !== 'RESOLUTION_DECISION_NONE')
        return [issue('warning', view.fieldOf('NoProposalByPlayer'), 'no player can propose it and a session proposes with no pick, but its effects ask the proposer to pick something, so it is never voted on.')];
      const named = sessionOrder(view).some((s) => s.immediate === view.ownType || s.recurring === view.ownType);
      return named ? [] : [issue('warning', view.fieldOf('NoProposalByPlayer'), 'no player can propose it, and no special session holds it, so it is never voted on. Name it as a session’s vote, or let players propose it.')];
    },
  },
  // ------------------------------------------------------------------ special sessions
  {
    // CvGameLeagues::DoTurn (6695-6710): the last session in the list whose era is reached, after the last one held.
    id: 'leagueSession.order',
    areas: ['leagueSession'],
    columns: ['EraTrigger'],
    byOwnType: 'its place among the sessions',
    check: (view) => {
      const order = sessionOrder(view);
      const i = order.findIndex((s) => s.type === view.ownType);
      if (i < 0) return [];
      const me = order[i]!;
      if (me.era === undefined) return [issue('error', view.fieldOf('EraTrigger'), 'it has no era the game knows, so it would be held at once and out of order. Pick an era.')];
      // Founding takes the first session in the list of exactly the era the Congress is founded in (its era clamped to the
      // sessions' earliest and latest, 6875-6889); afterwards, when the world passes eras, the game holds only the highest
      // eligible session in the list (6695-6710), skipping any other passed at the same time. So of two sessions of one
      // era only one is ever held, and which one depends on the era the Congress is founded in.
      const same = order.filter((x) => x !== me && x.era === me.era);
      if (same.length > 0)
        return [
          issue(
            'error',
            view.fieldOf('EraTrigger'),
            `${quotedName(same[0]!.name)} is held in the same era, so only one of the two is ever held, and which depends on the era the World Congress is founded in. Give each session an era of its own${view.mode === 'new' ? ', such as the Information Era' : ''}.`
          ),
        ];
      // Eras between the earliest and the latest session with no session: a Congress founded in one finds no session for
      // its era (6875-6889), and its delegates and meetings fall back to the game's defaults.
      const eras = order.map((x) => x.era).filter((e): e is number => e !== undefined);
      const lo = Math.min(...eras);
      const hi = Math.max(...eras);
      const gaps: number[] = [];
      for (let e = lo + 1; e < hi; e++) if (!eras.includes(e)) gaps.push(e);
      if (gaps.length > 0)
        return [
          issue(
            'warning',
            view.fieldOf('EraTrigger'),
            `no session is held in the ${gaps.map((e) => eraName(e, view)).join(' or ')} Era: a World Congress founded then finds no session for its era, and its delegates and meetings fall back to the game’s defaults. Give that era a session.`
          ),
        ];
      return [];
    },
  },
  {
    // A session's vote is proposed by no one with no pick (CvVotingClasses.cpp 2265-2269, 5300-5306).
    id: 'leagueSession.votesPickNothing',
    areas: ['leagueSession'],
    columns: ['ImmediateProposal', 'RecurringProposal'],
    check: (view) => {
      const out: RuleIssue[] = [];
      for (const column of ['ImmediateProposal', 'RecurringProposal']) {
        const type = view.get(column);
        if (!set(type)) continue;
        const pick = pickOf(type, view);
        if (pick && pick !== 'RESOLUTION_DECISION_NONE') {
          out.push(issue('error', view.fieldOf(column), `the resolution it puts to the vote asks its proposer to pick ${PICK_WORDS[pick as keyof typeof PICK_WORDS] ?? 'something'}, but a session proposes with no pick, so the game holds no vote. Choose a resolution whose proposer picks nothing.`));
          continue;
        }
        // One kept in force once it passes (an effect in force) blocks the vote while it stands (5300-5306, 5491-5505).
        if (!keptInForce(type, view)) continue;
        if (column === 'RecurringProposal')
          out.push(issue('error', view.fieldOf(column), 'the resolution it holds again and again stays in force once it passes, and while it does the game proposes nothing else and cannot hold it again, so the World Congress stops voting for good (a session’s vote is never repealed). Choose a resolution with no effect kept in force.'));
        else
          out.push(issue('warning', view.fieldOf(column), 'the resolution it holds at once stays in force once it passes; while it does, this vote is not held (a later session holding it, or this one again, finds it in force). Choose a resolution with no effect kept in force, or expect the vote to be skipped.'));
      }
      return out;
    },
  },
  {
    // After the United Nations, a session with no vote held again and again stops the World Leader votes (FinishSession 5344-5354).
    id: 'leagueSession.worldLeaderVotes',
    areas: ['leagueSession'],
    columns: ['RecurringProposal', 'UnitedNations'],
    byOwnType: 'its place among the sessions',
    check: (view) => {
      const order = sessionOrder(view);
      const i = order.findIndex((s) => s.type === view.ownType);
      const me = order[i];
      // The game holds sessions by era, never one of an earlier era than the last held (DoTurn 6695-6710).
      if (!me || set(me.recurring) || !order.some((s) => s.un && s.era !== undefined && me.era !== undefined && s.era <= me.era)) return [];
      return [issue('warning', view.fieldOf('RecurringProposal'), 'it governs after the World Congress has become the United Nations but holds no vote again and again, so while it governs no World Leader vote is held and no one can win the Diplomatic victory. The game’s United Nations session holds World Leader.')];
    },
  },
  // ------------------------------------------------------------------ projects and rewards
  {
    id: 'leagueReward.givesSomething',
    areas: ['leagueReward'],
    columns: ['Happiness', 'FreeSocialPolicies', 'GoldenAgePoints', 'CultureBonusTurns', 'TourismBonusTurns', 'CityStateInfluenceBoost', 'BaseBeakersTurnsToCount', 'Building', 'FreeUnitClass'],
    check: (view) =>
      ['Happiness', 'FreeSocialPolicies', 'GoldenAgePoints', 'CultureBonusTurns', 'TourismBonusTurns', 'CityStateInfluenceBoost', 'BaseBeakersTurnsToCount', 'Building', 'FreeUnitClass'].some((c) => effectOn(view.get(c)))
        ? []
        : [issue('warning', view.fieldOf('Happiness'), 'it gives nothing yet: set something under What it gives.')],
  },
];
