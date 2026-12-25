/**
 * Full-voyage combat balance benchmark (issue #15).
 *
 * Every voyage uses the real game flow: `createRun(seed)`, `commitJump` on the
 * first-listed passage, the first affordable encounter choice, a port visit with
 * no purchases, and `completeVisit` for every settled battle (including the
 * boarding rescue). Each voyage owns ONE `seeded(seed)` stream that is shared by
 * all of its battles. The initial Cannons target is kept. Orders are given
 * through the normal command API (`routeRoomOrder`) and power through
 * `allocate` while the battle is paused, then the battle is resumed and stepped
 * by 0.1 s up to 1,200 active seconds. Fights that reach the limit are counted
 * as timeouts, separately from wins and losses.
 *
 * Nothing here forces a victory, edits chart edges or adds gold. The isolated
 * item comparison (`runIsolatedItems`) is the only exception and it is labelled
 * as such everywhere it is reported.
 *
 * The targeting comparison (`runTargeting`, #47) is separate: single fights that
 * differ only in the enemy room aimed at. It never changes the voyage rows.
 * The sick bay comparison (`runSickBay`, #50) is separate in the same way.
 *
 * Run `npm run benchmark` (see docs/BENCHMARK.md for options and baselines).
 */
import { allocate, createCombat, healingRate, incomingBroadside, makeShip, ROOM_NAMES, seeded, SICK_BAY, step, type Combat, type Pirate } from './combat';
import { nodeAt, passages } from './chart';
import { commitJump, completeVisit, createRun, encounters } from './run';
import { routeRoomOrder, type FeatureAdapters } from './contracts';
import type { RunState } from './contracts';
import { finalizeBoarding, moveCrewById, occupants, queueBoard, queueRetreat, stationary, stepBoarding } from './boarding';
import { UPKEEP } from './enemy-crew';
import { deriveModifiers } from './equipment';
import { roomDistance as distance } from './movement';
import { createPortStock, purchase, type ItemId } from './port';

export const BENCHMARK = { dt: 0.1, maxSeconds: 1200, seeds: [1, 100] as [number, number] } as const;
export type Stage = 'opening' | 'second' | 'boss';
export const STAGES: Stage[] = ['opening', 'second', 'boss'];
export type PolicyId = 'no-orders' | 'rook-only' | 'original-stations' | 'rook-nell' | 'rook-nell-power' | 'threat-response' | 'brace-broadside';
/** Policies of the SICK BAY COMPARISON only (#50); they are never part of `POLICIES`. */
export type SickBayPolicyId = 'all-quarters' | 'all-quarters-power' | 'rest-hurt';
export interface Policy {
  id: PolicyId | SickBayPolicyId; label: string;
  /** Orders given on the opening pause, before Resume. */
  setup(c: Combat, order: OrderFn): void;
  /** Optional reaction run before every step, using only what the player can see. */
  react?(c: Combat, order: OrderFn): void;
}
export type OrderFn = (crewId: string, room: number) => boolean;

const CANNONS = 0, WARD = 1, PUMPS = 3;
const ORIGINAL_STATIONS: Record<string, number> = { rook: CANNONS, nell: PUMPS, vesper: WARD };
const move = (order: OrderFn, crew: Pirate[], id: string, room: number) => { if (crew.some(p => p.id === id)) order(id, room); };

/**
 * Rooms with a threat the player can see: an enemy hook attached or crossing
 * towards a room, a boarder standing in it, or visible fire, breach or deep water.
 * Boarding threats are listed first.
 */
export function visibleThreatRooms(c: Combat): number[] {
  const boarding = new Set<number>(), damage = new Set<number>();
  for (const p of c.enemy.crew) {
    if (p.health <= 0) continue;
    const t = p.transit;
    if (t && !t.retreat && t.destinationShip === 'player' && (t.phase === 'attachment' || t.phase === 'crossing')) boarding.add(t.destinationRoom);
    if (p.shipId === 'player' && t?.phase !== 'crossing') boarding.add(p.room);
  }
  c.player.rooms.forEach((r, i) => { if (!boarding.has(i) && (r.fire > 0.05 || r.breach > 0.05 || r.water > 0.3)) damage.add(i); });
  return [...[...boarding].sort((a, b) => a - b), ...[...damage].sort((a, b) => a - b)];
}
const posts = new WeakMap<Combat, Map<string, number>>();
/** Free power first, then assign it: the same legal moves a player makes with − and +. */
function powerGunsAndWard(c: Combat) {
  for (const s of ['sails', 'pumps'] as const) while (allocate(c.player, s, -1));
  for (const s of ['cannons', 'ward'] as const) while (allocate(c.player, s, 1));
}
const atHome = (p: Pirate) => p.health > 0 && p.shipId === 'player' && !p.transit;

export const POLICIES: Policy[] = [
  { id: 'no-orders', label: 'No orders', setup() {} },
  { id: 'rook-only', label: 'Rook only (Cannons)', setup(c, order) { move(order, c.player.crew, 'rook', CANNONS); } },
  { id: 'original-stations', label: 'Original stations', setup(c, order) { for (const [id, room] of Object.entries(ORIGINAL_STATIONS)) move(order, c.player.crew, id, room); } },
  { id: 'rook-nell', label: 'Rook + Nell at Cannons', setup(c, order) { move(order, c.player.crew, 'rook', CANNONS); move(order, c.player.crew, 'nell', CANNONS); } },
  {
    id: 'rook-nell-power', label: 'Rook + Nell at Cannons + power 3 Cannons / 3 Ward',
    setup(c, order) {
      move(order, c.player.crew, 'rook', CANNONS); move(order, c.player.crew, 'nell', CANNONS);
      powerGunsAndWard(c);
    },
  },
  {
    // Rook mans Cannons; everyone else stays put until a threat is visible, then
    // the nearest free pirate defends that room and returns to its post after.
    id: 'threat-response', label: 'Rook at Cannons + defend visible threats',
    setup(c, order) { move(order, c.player.crew, 'rook', CANNONS); posts.set(c, new Map(c.player.crew.map(p => [p.id, p.destination]))); },
    react(c, order) {
      const threats = visibleThreatRooms(c), crew = c.player.crew, post = posts.get(c)!;
      const covering = (room: number) => crew.some(p => atHome(p) && p.destination === room);
      for (const room of threats) {
        if (covering(room)) continue;
        // Nearest free defender whose own post is not threatened; ties by stable ID.
        const candidates = crew.filter(p => atHome(p) && (room === CANNONS || post.get(p.id) !== CANNONS) && !threats.includes(post.get(p.id) ?? -1) && !threats.includes(p.destination))
          .sort((a, b) => distance(a.room, room) - distance(b.room, room) || (a.id < b.id ? -1 : 1));
        if (candidates[0]) order(candidates[0].id, room);
      }
      for (const p of crew) {
        const home = post.get(p.id);
        if (home === undefined || !atHome(p) || p.destination === home || threats.includes(p.destination)) continue;
        order(p.id, home);
      }
    },
  },
  {
    // The same stations as `original-stations`, plus one habit: when the enemy marks a room nobody is
    // bracing, the pirate whose post is not a charging system (Nell, at the pumps) runs there and braces.
    // They put out whatever the shot started in that room, then go back to their post.
    id: 'brace-broadside', label: 'Original stations + brace the marked room',
    setup(c, order) { for (const [id, room] of Object.entries(ORIGINAL_STATIONS)) move(order, c.player.crew, id, room); posts.set(c, new Map(c.player.crew.map(p => [p.id, p.destination]))); },
    react(c, order) {
      const shot = incomingBroadside(c), crew = c.player.crew, post = posts.get(c)!;
      const free = (p: Pirate) => atHome(p) && post.get(p.id) !== CANNONS && post.get(p.id) !== WARD;
      if (shot && !shot.held && !crew.some(p => atHome(p) && p.destination === shot.room)) {
        const candidate = crew.filter(free).sort((a, b) => distance(a.room, shot.room) - distance(b.room, shot.room) || (a.id < b.id ? -1 : 1))[0];
        if (candidate) order(candidate.id, shot.room);
      }
      for (const p of crew) {
        const home = post.get(p.id)!, here = c.player.rooms[p.destination];
        if (!free(p) || p.destination === home || p.destination === shot?.room || here.fire > 0 || here.breach > 0) continue;
        order(p.id, home);
      }
    },
  },
];

export interface FightMetrics {
  seed: number; stage: Stage; result: 'win' | 'lose' | 'timeout'; activeSeconds: number; hullLoss: number;
  captures: number; firstHazard: number | null; incapacitations: number; orders: number;
  /** Fires and breaches that started in a player room that had none. */
  hazards: number;
}
export interface VoyageMetrics { seed: number; policy: Policy['id']; outcome: 'win' | 'lose' | 'timeout'; endedAt: string; fights: FightMetrics[] }

export const benchmarkFeatures: FeatureAdapters = {
  boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) },
};

function stageOf(run: RunState, seen: number): Stage {
  const node = nodeAt(run.chart, run.currentNode)!;
  return node.kind === 'boss' ? 'boss' : seen === 0 ? 'opening' : 'second';
}

/** Runs one fight to a result or the active-time limit. Hazard = fire, breach, capture progress or a boarder aboard. `watch` sees the battle after every step. */
export function runFight(c: Combat, policy: Policy, seed: number, stage: Stage, features: FeatureAdapters = benchmarkFeatures, watch?: (c: Combat) => void): FightMetrics {
  let orders = 0;
  const order: OrderFn = (crewId, room) => {
    // A running battlefield tap only pauses; the order goes in on the paused battle.
    const wasRunning = !c.paused;
    if (wasRunning) routeRoomOrder(c, 'move', crewId, 'player', room, features);
    const result = routeRoomOrder(c, 'move', crewId, 'player', room, features);
    if (result.ok) orders++;
    if (wasRunning) c.paused = false;
    return result.ok;
  };
  const startHull = c.player.hull;
  c.paused = true; policy.setup(c, order); c.paused = false;
  let captures = 0, incapacitations = 0, hazards = 0, firstHazard: number | null = null;
  let captured = c.boarding.capture.player.map(x => x.captured);
  let conscious = c.player.crew.map(p => p.health > 0);
  const hurt = () => c.player.rooms.flatMap(r => [r.fire > 0, r.breach > 0]);
  let hurting = hurt();
  const limit = Math.round(BENCHMARK.maxSeconds / BENCHMARK.dt);
  for (let i = 0; i < limit && !c.result; i++) {
    policy.react?.(c, order);
    step(c, BENCHMARK.dt); watch?.(c);
    const now = c.boarding.capture.player.map(x => x.captured);
    captures += now.filter((v, r) => v && !captured[r]).length; captured = now;
    const awake = c.player.crew.map(p => p.health > 0);
    incapacitations += awake.filter((v, k) => !v && conscious[k]).length; conscious = awake;
    const hurtNow = hurt();
    hazards += hurtNow.filter((v, k) => v && !hurting[k]).length; hurting = hurtNow;
    if (firstHazard === null && (c.player.rooms.some(r => r.fire > 0 || r.breach > 0) || c.boarding.capture.player.some(x => x.progress > 0 || x.captured) || c.enemy.crew.some(p => p.shipId === 'player' && p.health > 0 && p.transit?.phase !== 'crossing'))) firstHazard = round(c.elapsed);
  }
  return { seed, stage, result: c.result ?? 'timeout', activeSeconds: round(c.elapsed), hullLoss: round(startHull - c.player.hull), captures, firstHazard, incapacitations, orders, hazards };
}
const round = (n: number) => Math.round(n * 10) / 10;

export interface VoyageOptions { features?: FeatureAdapters; prepare?(run: RunState): void }
/** One complete voyage: real transitions, no forced results, no edited edges, no added gold. */
export function runVoyage(seed: number, policy: Policy, options: VoyageOptions = {}): VoyageMetrics {
  const features = options.features ?? benchmarkFeatures;
  const run = createRun(seed), rng = seeded(seed), fights: FightMetrics[] = [];
  options.prepare?.(run);
  let guard = 0;
  while (!run.terminalOutcome && guard++ < 20) {
    const edge = passages(run.chart, run.currentNode)[0];
    if (!edge || !commitJump(run, edge.to).ok) break;
    if (run.terminalOutcome) break;
    const visitId = run.activeVisit!.id, node = nodeAt(run.chart, run.currentNode)!;
    if (run.screen === 'encounter') {
      const choices = encounters[node.encounterId!].choices;
      completeVisit(run, visitId, { kind: 'encounter', choice: Math.max(0, choices.findIndex(ch => run.gold + ch.gold >= 0)) }, features);
    } else if (run.screen === 'port') {
      completeVisit(run, visitId, { kind: 'port' }, features);
    } else if (run.screen === 'battle') {
      const boss = node.kind === 'boss';
      const c = createCombat(run.player, boss, rng, deriveModifiers(run.equipment));
      const metrics = runFight(c, policy, seed, stageOf(run, fights.length), features);
      fights.push(metrics);
      if (!c.result) return { seed, policy: policy.id, outcome: 'timeout', endedAt: metrics.stage, fights };
      completeVisit(run, visitId, { kind: 'battle', combat: c }, features);
    }
  }
  const last = fights.at(-1);
  return { seed, policy: policy.id, outcome: run.terminalOutcome === 'win' ? 'win' : 'lose', endedAt: run.terminalOutcome === 'win' ? 'boss' : last && last.result === 'lose' ? last.stage : run.terminalReason || 'unknown', fights };
}

export interface StageSummary { fights: number; wins: number; losses: number; timeouts: number; meanSeconds: number; meanHullLoss: number; captures: number; meanFirstHazard: number | null; hazardFree: number; incapacitations: number; meanHazards: number }
export interface PolicySummary { policy: Policy['id']; label: string; voyages: number; wins: number; losses: number; timeouts: number; stages: Record<Stage, StageSummary> }

export function summarize(policy: Policy, voyages: VoyageMetrics[]): PolicySummary {
  const stages = {} as Record<Stage, StageSummary>;
  for (const stage of STAGES) {
    const fights = voyages.flatMap(v => v.fights.filter(f => f.stage === stage));
    const hazards = fights.map(f => f.firstHazard).filter((h): h is number => h !== null);
    const mean = (values: number[]) => values.length ? round(values.reduce((a, b) => a + b, 0) / values.length) : 0;
    stages[stage] = {
      fights: fights.length, wins: fights.filter(f => f.result === 'win').length, losses: fights.filter(f => f.result === 'lose').length,
      timeouts: fights.filter(f => f.result === 'timeout').length, meanSeconds: mean(fights.map(f => f.activeSeconds)),
      meanHullLoss: mean(fights.map(f => f.hullLoss)), captures: fights.reduce((n, f) => n + f.captures, 0),
      meanFirstHazard: hazards.length ? mean(hazards) : null, hazardFree: fights.length - hazards.length,
      incapacitations: fights.reduce((n, f) => n + f.incapacitations, 0), meanHazards: mean(fights.map(f => f.hazards)),
    };
  }
  return { policy: policy.id, label: policy.label, voyages: voyages.length, wins: voyages.filter(v => v.outcome === 'win').length, losses: voyages.filter(v => v.outcome === 'lose').length, timeouts: voyages.filter(v => v.outcome === 'timeout').length, stages };
}

export function seedRange(first: number, last: number) { return Array.from({ length: last - first + 1 }, (_, i) => first + i); }
export function runBenchmark(seeds: number[], policies: Policy[] = POLICIES, options: VoyageOptions = {}): PolicySummary[] {
  return policies.map(policy => summarize(policy, seeds.map(seed => runVoyage(seed, policy, options))));
}

/**
 * ISOLATED ITEM TEST — artificial setup, NOT a full-run result. Each item is
 * granted at the anchorage through the real purchase function with a fixture
 * wallet, then the voyage is played with the original-stations policy.
 */
export const ISOLATED_ITEMS: (ItemId | 'none')[] = ['none', 'recruit-gunner', 'recruit-mender', 'chainshot', 'shipwrights-knot', 'witchglass'];
export function runIsolatedItems(seeds: number[], policy: Policy = POLICIES.find(p => p.id === 'original-stations')!): { item: string; summary: PolicySummary }[] {
  return ISOLATED_ITEMS.map(item => ({
    item,
    summary: summarize(policy, seeds.map(seed => runVoyage(seed, policy, {
      prepare(run) {
        if (item === 'none') return;
        const port = run.chart.nodes.find(n => n.kind === 'port')!;
        const saved = { screen: run.screen, node: run.currentNode, gold: run.gold, journal: run.journal.length };
        run.screen = 'port'; run.currentNode = port.id; run.activeVisit = { id: 'isolated-item-fixture', nodeId: port.id };
        const stock = createPortStock(run.seed, port.id); run.activeVisit.stock = stock;
        run.gold = 999; // ISOLATED fixture wallet; restored below.
        if (!purchase(run, stock, item).ok) throw new Error(`Isolated item ${item} could not be applied`);
        run.screen = saved.screen; run.currentNode = saved.node; run.activeVisit = null; run.gold = saved.gold; run.journal.length = saved.journal;
      },
    }))),
  }));
}

/**
 * TARGETING COMPARISON (#47): single fights, NOT voyages. The voyage policies never move the cannons off the
 * enemy Cannons, so they cannot show whether aim matters. Here the original stations hold a fresh ship, nobody
 * boards, and the cannons stay on one enemy room for the whole fight. Each target meets the same seeds.
 */
export interface TargetFight {
  seed: number; result: FightMetrics['result']; seconds: number; hullLoss: number;
  /** Broadsides the enemy fired. */
  shots: number;
  /** Mean condition of the room aimed at and of the enemy Cannons, 0-100. */
  targetHealth: number; gunHealth: number;
  /** Seconds the enemy Cannons had no conscious enemy pirate standing in them, and the longest such spell. */
  gunsOpen: number; longestOpen: number;
  /** Room-seconds of fire with no conscious enemy pirate standing in the room. */
  unattendedFire: number;
}
export interface TargetSummary { boss: boolean; target: number; fights: number; wins: number; seconds: number; hullLoss: number; shotsPerMinute: number; targetHealth: number; gunHealth: number;
  /** Share of the fight, in per cent, with nobody at the enemy Cannons; `openGap` is the mean difference from aiming at Cannons on the same seed, with its standard error. */
  openShare: number; openGap: number; openError: number; longestOpen: number; unattendedFire: number }
export function runTargetFight(seed: number, boss: boolean, target: number): TargetFight {
  const c = createCombat(makeShip(), boss, seeded(seed)); c.target = target;
  let shots = 0, charge = 0, targetHealth = 0, gunHealth = 0, open = 0, spell = 0, longest = 0, unattended = 0, ticks = 0;
  const attended = (room: number) => occupants(c, 'enemy', room).some(p => p.faction === 'enemy' && p.health > 0 && stationary(p));
  const fight = runFight(c, POLICIES.find(p => p.id === 'original-stations')!, seed, boss ? 'boss' : 'opening', benchmarkFeatures, () => {
    if (c.result) return; // The end of a fight moves everyone.
    ticks++; if (c.enemy.charge < charge) shots++; charge = c.enemy.charge;
    targetHealth += c.enemy.rooms[target].health; gunHealth += c.enemy.rooms[CANNONS].health;
    if (attended(CANNONS)) spell = 0; else { open++; spell++; longest = Math.max(longest, spell); }
    c.enemy.rooms.forEach((r, room) => { if (r.fire > 0 && !attended(room)) unattended++; });
  });
  const seconds = (n: number) => round(n * BENCHMARK.dt);
  return { seed, result: fight.result, seconds: fight.activeSeconds, hullLoss: fight.hullLoss, shots, targetHealth: targetHealth / ticks, gunHealth: gunHealth / ticks, gunsOpen: seconds(open), longestOpen: seconds(longest), unattendedFire: seconds(unattended) };
}
export function runTargeting(seeds: number[]): TargetSummary[] {
  return [false, true].flatMap(boss => {
    const byTarget = ROOM_NAMES.map((_, target) => seeds.map(seed => runTargetFight(seed, boss, target)));
    const share = (f: TargetFight) => f.gunsOpen / f.seconds * 100;
    return byTarget.map((fights, target): TargetSummary => {
      const mean = (f: (x: TargetFight) => number) => fights.reduce((sum, x) => sum + f(x), 0) / fights.length;
      const gaps = fights.map((f, i) => share(f) - share(byTarget[CANNONS][i])), gap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const variance = gaps.length > 1 ? gaps.reduce((sum, g) => sum + (g - gap) ** 2, 0) / (gaps.length - 1) : 0;
      return {
        boss, target, fights: fights.length, wins: fights.filter(f => f.result === 'win').length, seconds: round(mean(f => f.seconds)), hullLoss: round(mean(f => f.hullLoss)),
        shotsPerMinute: Math.round(mean(f => f.shots / f.seconds * 60) * 100) / 100, targetHealth: round(mean(f => f.targetHealth)), gunHealth: round(mean(f => f.gunHealth)),
        openShare: round(mean(share)), openGap: round(gap), openError: round(Math.sqrt(variance / gaps.length)), longestOpen: round(mean(f => f.longestOpen)), unattendedFire: round(mean(f => f.unattendedFire)),
      };
    });
  });
}

/**
 * SICK BAY COMPARISON (#50). No voyage policy sends anyone to Quarters, so they cannot show what healing there is
 * worth, or whether hiding there wins. These policies do; `original-stations` is the control. Each plays the same
 * full voyages as the main table, and the same single fights with a fresh ship, because a policy that loses its
 * opening never reaches the boss in a voyage.
 */
export const SICK_BAY_POLICIES: Policy[] = [
  POLICIES.find(p => p.id === 'original-stations')!,
  { id: 'all-quarters', label: 'Everyone in Quarters', setup(c, order) { for (const p of c.player.crew) order(p.id, SICK_BAY.room); } },
  {
    // The strongest case for hiding: the allocation that beats every other policy.
    id: 'all-quarters-power', label: 'Everyone in Quarters + power 3 Cannons / 3 Ward',
    setup(c, order) { for (const p of c.player.crew) order(p.id, SICK_BAY.room); powerGunsAndWard(c); },
  },
  {
    // Takes the game's suggestion every time: below the "badly hurt" level go to Quarters, once healed go back.
    id: 'rest-hurt', label: 'Original stations + rest the badly hurt',
    setup(c, order) { for (const [id, room] of Object.entries(ORIGINAL_STATIONS)) move(order, c.player.crew, id, room); posts.set(c, new Map(c.player.crew.map(p => [p.id, p.destination]))); },
    react(c, order) {
      for (const p of c.player.crew) {
        if (!atHome(p)) continue;
        if (p.health < UPKEEP.hurt && p.destination !== SICK_BAY.room) order(p.id, SICK_BAY.room);
        else if (p.health >= 100 && p.destination === SICK_BAY.room) order(p.id, posts.get(c)!.get(p.id)!);
      }
    },
  },
];
export interface SickBayFights { fights: number; wins: number; losses: number; timeouts: number; seconds: number; hullLoss: number; captures: number; incapacitations: number;
  /** Mean over fights: the lowest health any pirate reached, and all the health Quarters gave back. */
  lowest: number; healed: number }
export interface SickBaySummary { policy: Policy['id']; label: string; voyages: number; wins: number; losses: number; timeouts: number; raider: SickBayFights; boss: SickBayFights }
function sickBayFights(seeds: number[], policy: Policy, boss: boolean): SickBayFights {
  const rows = seeds.map(seed => {
    const c = createCombat(makeShip(), boss, seeded(seed)); let lowest = 100, healed = 0;
    const fight = runFight(c, policy, seed, boss ? 'boss' : 'opening', benchmarkFeatures, () => {
      for (const p of c.player.crew) { lowest = Math.min(lowest, p.health); healed += healingRate(c, p) * BENCHMARK.dt; }
    });
    return { ...fight, lowest, healed };
  });
  const mean = (f: (x: typeof rows[number]) => number) => round(rows.reduce((sum, x) => sum + f(x), 0) / rows.length), count = (result: FightMetrics['result']) => rows.filter(x => x.result === result).length;
  return {
    fights: rows.length, wins: count('win'), losses: count('lose'), timeouts: count('timeout'), seconds: mean(x => x.activeSeconds), hullLoss: mean(x => x.hullLoss),
    captures: rows.reduce((n, x) => n + x.captures, 0), incapacitations: rows.reduce((n, x) => n + x.incapacitations, 0), lowest: mean(x => x.lowest), healed: mean(x => x.healed),
  };
}
export function runSickBay(seeds: number[], policies: Policy[] = SICK_BAY_POLICIES): SickBaySummary[] {
  return policies.map(policy => {
    const outcomes = seeds.map(seed => runVoyage(seed, policy).outcome), count = (o: VoyageMetrics['outcome']) => outcomes.filter(x => x === o).length;
    return { policy: policy.id, label: policy.label, voyages: seeds.length, wins: count('win'), losses: count('lose'), timeouts: count('timeout'), raider: sickBayFights(seeds, policy, false), boss: sickBayFights(seeds, policy, true) };
  });
}

const pad = (value: string | number, width: number) => String(value).padStart(width);
/** Stable, diff-friendly text table. */
export function formatSummaries(summaries: PolicySummary[], title = 'FULL VOYAGES'): string {
  const lines = [`${title}`, `${'policy'.padEnd(50)}${pad('voyages', 8)}${pad('win', 5)}${pad('lose', 5)}${pad('t/o', 5)}`];
  for (const s of summaries) lines.push(`${s.label.padEnd(50)}${pad(s.voyages, 8)}${pad(s.wins, 5)}${pad(s.losses, 5)}${pad(s.timeouts, 5)}`);
  lines.push('', `${'policy / stage'.padEnd(62)}${pad('fights', 7)}${pad('win', 5)}${pad('lose', 5)}${pad('t/o', 5)}${pad('secs', 7)}${pad('hull-', 7)}${pad('capt', 6)}${pad('hazard', 8)}${pad('calm', 6)}${pad('incap', 7)}${pad('fires', 7)}`);
  for (const s of summaries) for (const stage of STAGES) {
    const x = s.stages[stage];
    lines.push(`${`${s.label} · ${stage}`.padEnd(62)}${pad(x.fights, 7)}${pad(x.wins, 5)}${pad(x.losses, 5)}${pad(x.timeouts, 5)}${pad(x.meanSeconds.toFixed(1), 7)}${pad(x.meanHullLoss.toFixed(1), 7)}${pad(x.captures, 6)}${pad(x.meanFirstHazard === null ? '-' : x.meanFirstHazard.toFixed(1), 8)}${pad(x.hazardFree, 6)}${pad(x.incapacitations, 7)}${pad(x.meanHazards.toFixed(1), 7)}`);
  }
  return lines.join('\n');
}
export function formatTargeting(rows: TargetSummary[]): string {
  const lines = ['TARGETING COMPARISON (single fights, not voyages: fresh ship, original stations, cannons on one enemy room all fight, no player boarding)',
    `${'fight / enemy room aimed at'.padEnd(34)}${pad('fights', 7)}${pad('win', 5)}${pad('secs', 7)}${pad('hull-', 7)}${pad('shots/m', 9)}${pad('target%', 9)}${pad('guns%', 7)}${pad('open%', 7)}${pad('vs Cannons', 13)}${pad('longest', 9)}${pad('fire s', 8)}`];
  for (const r of rows) lines.push(`${`${r.boss ? 'Boss' : 'Raider'} · ${ROOM_NAMES[r.target]}`.padEnd(34)}${pad(r.fights, 7)}${pad(r.wins, 5)}${pad(r.seconds.toFixed(1), 7)}${pad(r.hullLoss.toFixed(1), 7)}${pad(r.shotsPerMinute.toFixed(2), 9)}${pad(r.targetHealth.toFixed(1), 9)}${pad(r.gunHealth.toFixed(1), 7)}${pad(r.openShare.toFixed(1), 7)}${pad(r.target === CANNONS ? '-' : `${r.openGap >= 0 ? '+' : ''}${r.openGap.toFixed(1)} ± ${r.openError.toFixed(1)}`, 13)}${pad(r.longestOpen.toFixed(1), 9)}${pad(r.unattendedFire.toFixed(1), 8)}`);
  lines.push('target%/guns%: mean condition of the aimed room / enemy Cannons. open%: share of the fight with no enemy pirate standing in the enemy Cannons;',
    'vs Cannons: paired difference on the same seeds, ± one standard error. longest: longest open spell, seconds. fire s: room-seconds of fire nobody was fighting.');
  return lines.join('\n');
}
export function formatSickBay(rows: SickBaySummary[]): string {
  const lines = ['SICK BAY COMPARISON (its own policies, not part of the tables above)', `${'full voyages'.padEnd(62)}${pad('voyages', 8)}${pad('win', 5)}${pad('lose', 5)}${pad('t/o', 5)}`];
  for (const r of rows) lines.push(`${r.label.padEnd(62)}${pad(r.voyages, 8)}${pad(r.wins, 5)}${pad(r.losses, 5)}${pad(r.timeouts, 5)}`);
  lines.push('', `${'single fights with a fresh ship'.padEnd(62)}${pad('fights', 8)}${pad('win', 5)}${pad('lose', 5)}${pad('t/o', 5)}${pad('secs', 7)}${pad('hull-', 7)}${pad('capt', 6)}${pad('incap', 7)}${pad('lowest', 8)}${pad('healed', 8)}`);
  for (const r of rows) for (const [name, x] of [['raider', r.raider], ['boss', r.boss]] as const) {
    lines.push(`${`${r.label} · ${name}`.padEnd(62)}${pad(x.fights, 8)}${pad(x.wins, 5)}${pad(x.losses, 5)}${pad(x.timeouts, 5)}${pad(x.seconds.toFixed(1), 7)}${pad(x.hullLoss.toFixed(1), 7)}${pad(x.captures, 6)}${pad(x.incapacitations, 7)}${pad(x.lowest.toFixed(1), 8)}${pad(x.healed.toFixed(1), 8)}`);
  }
  lines.push('lowest: mean of the lowest health any pirate reached in the fight. healed: mean health Quarters gave back per fight.');
  return lines.join('\n');
}
