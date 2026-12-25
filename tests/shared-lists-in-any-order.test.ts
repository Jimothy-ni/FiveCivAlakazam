import { it, expect } from 'vitest';
import { newProject, newPromotion, newUnitCombat, newHandicap, newGoodyHut, newTweak } from '../src/core/factory';
import { modUpdateFiles, freshRealDb, applyUpdateFiles, replacedTexts, databaseState } from './support/civ5dbState';
import { componentTypeName, normalizeTypePrefix } from '../src/core/ids';
import { itemView, gameRowView, viewContext } from '../src/core/itemView';
import { freezeDatabaseIds } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';
import { childTableSpec } from '../src/core/schema/childTables';
import type { ModProject } from '../src/core/types';

let seed = 1;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
const shuffle = <T,>(a: T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; };
const tweak = (area: any, row: string) => { const t = newTweak('Chg ' + row) as any; t.area = area; t.row = { existing: row }; return t; };

const out: string[] = [];
function build(kindSet: 'promo' | 'goody'): ModProject {
  const p = newProject('Ord', 'T');
  const cs: any[] = [];
  if (kindSet === 'promo') {
    const P1 = newPromotion('Pone'); P1.row = { new: pick(['PROMOTION_SHOCK_1', 'PROMOTION_DRILL_1', 'PROMOTION_MORALE']) } as any;
    const P1t = componentTypeName('promotion', P1, '');
    const P2 = newPromotion('Ptwo'); P2.row = { new: P1t } as any;
    const U1 = newUnitCombat('Uone'); U1.row = { new: pick(['UNITCOMBAT_MELEE', 'UNITCOMBAT_MOUNTED', 'UNITCOMBAT_ARCHER']) } as any;
    const U1t = componentTypeName('unitCombat', U1, '');
    const U2 = newUnitCombat('Utwo'); U2.row = { new: U1t } as any;
    const PT = tweak('promotion', pick(['PROMOTION_SHOCK_1', 'PROMOTION_MORALE', 'PROMOTION_DRILL_1']));
    const UT = tweak('unitCombat', pick(['UNITCOMBAT_MELEE', 'UNITCOMBAT_MOUNTED', 'UNITCOMBAT_GUN']));
    const pool = [P1, P2, U1, U2, PT, UT].filter((c) => !(c === P2 || c === U2) || rnd() < 0.7);
    const uTypes = ['UNITCOMBAT_MELEE', 'UNITCOMBAT_MOUNTED', 'UNITCOMBAT_ARCHER', 'UNITCOMBAT_GUN', U1t, ...(pool.includes(U2) ? [componentTypeName('unitCombat', U2, '')] : [])];
    const pTypes = ['PROMOTION_SHOCK_1', 'PROMOTION_DRILL_1', 'PROMOTION_MORALE', 'PROMOTION_EMBARKATION', P1t, ...(pool.includes(P2) ? [componentTypeName('promotion', P2, '')] : [])];
    for (const c of pool) {
      const isP = c.area === 'promotion';
      const list = isP ? 'UnitPromotions_UnitCombats' : 'UnitCombat_Promotions';
      const col = isP ? 'UnitCombatType' : 'PromotionType';
      const others = isP ? uTypes : pTypes;
      const added = shuffle(others).slice(0, Math.floor(rnd() * 3)).map((t) => ({ [col]: t }));
      const removed = shuffle(others).slice(0, rnd() < 0.5 ? 0 : Math.floor(rnd() * 3)).map((t) => ({ [col]: t }));
      c.lists = { [list]: { added, removed } };
      cs.push(c);
    }
  } else {
    const H1 = newHandicap('Hone'); H1.row = { new: pick(['HANDICAP_SETTLER', 'HANDICAP_PRINCE', 'HANDICAP_DEITY']) } as any;
    const H1t = componentTypeName('handicap', H1, '');
    const H2 = newHandicap('Htwo'); H2.row = { new: H1t } as any;
    const G1 = newGoodyHut('Gone'); G1.row = { new: pick(['GOODY_CULTURE', 'GOODY_GOLD', 'GOODY_POPULATION']) } as any;
    const G1t = componentTypeName('goodyHut', G1, '');
    const G2 = newGoodyHut('Gtwo'); G2.row = { new: G1t } as any;
    const HT = tweak('handicap', pick(['HANDICAP_SETTLER', 'HANDICAP_PRINCE', 'HANDICAP_KING']));
    const GT = tweak('goodyHut', pick(['GOODY_CULTURE', 'GOODY_GOLD', 'GOODY_POPULATION']));
    const pool = [H1, H2, G1, G2, HT, GT].filter((c) => !(c === H2 || c === G2) || rnd() < 0.7);
    const hTypes = ['HANDICAP_SETTLER', 'HANDICAP_PRINCE', 'HANDICAP_KING', 'HANDICAP_DEITY', H1t, ...(pool.includes(H2) ? [componentTypeName('handicap', H2, '')] : [])];
    const gTypes = ['GOODY_CULTURE', 'GOODY_GOLD', 'GOODY_POPULATION', 'GOODY_MAP', G1t, ...(pool.includes(G2) ? [componentTypeName('goodyHut', G2, '')] : [])];
    for (const c of pool) {
      const isH = c.area === 'handicap';
      const list = isH ? 'HandicapInfo_Goodies' : 'Goody_Handicaps';
      const col = isH ? 'GoodyType' : 'HandicapType';
      const others = isH ? gTypes : hTypes;
      const added = shuffle(others).slice(0, Math.floor(rnd() * 3)).map((t) => ({ [col]: t }));
      const removed = shuffle(others).slice(0, rnd() < 0.5 ? 0 : Math.floor(rnd() * 3)).map((t) => ({ [col]: t }));
      c.lists = { [list]: { added, removed } };
      cs.push(c);
    }
  }
  p.components.push(...cs);
  return p;
}

function dbOf(p: ModProject) {
  const files = modUpdateFiles(p);
  const db = freshRealDb(replacedTexts(files));
  const errors = applyUpdateFiles(db, files);
  return { db, errors };
}
const sel = (db: any, t: string) => (db.prepare(`SELECT * FROM "${t}" ORDER BY 1,2`).all() as any[]).map((r) => JSON.stringify(r)).join('\n');

/**
 * Lists written from both sides, in any order: random projects of new promotions, combat types, levels and
 * rewards (and changes to the game's), each based on a game row or on another of the project's, listing each other from
 * both sides. Every project validation passes must leave the same database whatever the order of its items, and each
 * item's view of the shared list must be what the database holds.
 */
// SEED=99 adds that one to the four.
for (const s of [1, 2, 3, 4, ...(process.env.SEED ? [Number(process.env.SEED)] : [])]) it(`order independence and view = database (seed ${s})`, () => {
  seed = s;
  const N = 12;
  let skipped = 0; const errCounts: Record<string, number> = {}; let orderDiffs = 0, viewDiffs = 0, bothWays = 0, checked = 0;
  for (let i = 0; i < N; i++) {
    const kind = i % 2 ? 'goody' : 'promo';
    const p0 = freezeDatabaseIds(build(kind));
    const errs = validateProject(p0).filter((x) => x.severity === 'error');
    const bw = errs.some((x) => /Only one of the two would count|does not work for sure|takes out|oneRowBothWays/.test(x.message + (x as any).rule));
    if (bw) bothWays++;
    const table = kind === 'promo' ? 'UnitPromotions_UnitCombats' : 'HandicapInfo_Goodies';
    const desc = JSON.stringify(p0.components.map((c: any) => ({ n: c.name, row: c.row, lists: c.lists })));
    if (errs.length) { skipped++; for (const e of errs) errCounts[e.message.slice(0,140)] = (errCounts[e.message.slice(0,140)] ?? 0) + 1; continue; }
    const r0 = dbOf(p0);
    const base = sel(r0.db, table);
    // full state for whole-db compare
    const st0 = JSON.stringify(databaseState(r0.db, r0.errors));
    // view vs db
    const ctx = viewContext(p0, normalizeTypePrefix(p0.properties.typePrefix));
    const views: [string, any][] = [];
    for (const c of p0.components) views.push([c.name, itemView(c, ctx)]);
    const gameTypes = kind === 'promo'
      ? [['unitCombat', ['UNITCOMBAT_MELEE','UNITCOMBAT_MOUNTED','UNITCOMBAT_ARCHER','UNITCOMBAT_GUN']], ['promotion', ['PROMOTION_SHOCK_1','PROMOTION_DRILL_1','PROMOTION_MORALE','PROMOTION_EMBARKATION']]]
      : [['handicap', ['HANDICAP_SETTLER','HANDICAP_PRINCE','HANDICAP_KING','HANDICAP_DEITY']], ['goodyHut', ['GOODY_CULTURE','GOODY_GOLD','GOODY_POPULATION','GOODY_MAP']]];
    for (const [area, ts] of gameTypes as any) for (const t of ts) views.push([`game ${t}`, gameRowView(area, t, ctx)]);
    for (const [name, v] of views) {
      const lists = v.area === 'promotion' ? ['UnitPromotions_UnitCombats'] : v.area === 'unitCombat' ? ['UnitCombat_Promotions'] : v.area === 'handicap' ? ['HandicapInfo_Goodies'] : ['Goody_Handicaps'];
      for (const l of lists) {
        const spec = childTableSpec(l)!;
        const oc = spec.columns.find((c) => c.column !== 'PediaType')!.column;
        const vr = (v.rows(l) as any[]).map((r) => String(r[oc])).sort();
        const dr = (r0.db.prepare(`SELECT "${oc}" AS x FROM "${table}" WHERE "${spec.parent}" = ?`).all(v.ownType) as any[]).map((r) => String(r.x)).sort();
        checked++;
        if (JSON.stringify(vr) !== JSON.stringify(dr)) {
          viewDiffs++;
          out.push(`VIEW #${i} bw=${bw} ${name} ${l}: view-only=${vr.filter((x) => !dr.includes(x))} db-only=${dr.filter((x) => !vr.includes(x))}\n  ${desc}`);
        }
      }
    }
    if (r0.errors.length) out.push(`ERR #${i}: ${JSON.stringify(r0.errors)}`);
    r0.db.close();
    for (let k = 0; k < 4; k++) {
      const p1 = { ...p0, components: shuffle(p0.components) };
      const r1 = dbOf(p1);
      const s = sel(r1.db, table);
      const st1 = JSON.stringify(databaseState(r1.db, r1.errors));
      if (st1 !== st0) { const A = JSON.parse(st0), B = JSON.parse(st1); for (const t of new Set([...Object.keys(A.tables ?? {}), ...Object.keys(B.tables ?? {})])) { const x = JSON.stringify(A.tables?.[t]), y = JSON.stringify(B.tables?.[t]); if (x !== y) { const a = A.tables?.[t] ?? {}, b = B.tables?.[t] ?? {}; const keys = new Set([...Object.keys(a), ...Object.keys(b)]); for (const k of keys) { const ka = JSON.stringify(a[k]), kb = JSON.stringify(b[k]); if (ka === kb) continue; if (Array.isArray(a[k]) && Array.isArray(b[k])) { const sa = new Set(a[k].map((r: any) => JSON.stringify(r))), sb = new Set(b[k].map((r: any) => JSON.stringify(r))); out.push(`  STATEDIFF ${t}.${k}: only-first=${[...sa].filter((r) => !sb.has(r)).join(' ').slice(0, 700)} only-shuffled=${[...sb].filter((r) => !sa.has(r)).join(' ').slice(0, 700)}`); } else out.push(`  STATEDIFF ${t}.${k}: ${String(ka).slice(0,300)} vs ${String(kb).slice(0,300)}`); } } } if (JSON.stringify(A.errors) !== JSON.stringify(B.errors)) out.push(`  ERRDIFF ${JSON.stringify(A.errors)} vs ${JSON.stringify(B.errors)}`); }
      if (s !== base || st1 !== st0) {
        orderDiffs++;
        const a = new Set(base.split('\n')), b = new Set(s.split('\n'));
        out.push(`ORDER #${i}.${k} bw=${bw} tableSame=${s === base}: only-first=${[...a].filter((x) => !b.has(x)).join(' ')} only-shuffled=${[...b].filter((x) => !a.has(x)).join(' ')} errs=${JSON.stringify(r1.errors)}\n  order=${p1.components.map((c: any) => c.name).join(',')}\n  ${desc}`);
      }
      r1.db.close();
    }
  }
  // Every clean project gives one database in every order, and the item views say what the database holds.
  expect({ orderDiffs, viewDiffs, details: out.slice(0, 3) }).toEqual({ orderDiffs: 0, viewDiffs: 0, details: [] });
  // Some projects carry a row both ways (refused, so skipped); the rest are measured, every shared list of each.
  expect(bothWays).toBeLessThanOrEqual(skipped);
  expect(checked).toBeGreaterThan(0);
  expect(N - skipped).toBeGreaterThanOrEqual(N / 2);
}, 300_000);
