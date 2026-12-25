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
 * Run `npm run benchmark` (see docs/BENCHMARK.md for options and baselines).
 */
import { allocate, createCombat, incomingBroadside, seeded, step, type Combat, type Pirate } from './combat';
import { nodeAt, passages } from './chart';
import { commitJump, completeVisit, createRun, encounters } from './run';
import { routeRoomOrder, type FeatureAdapters } from './contracts';
import type { RunState } from './contracts';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import { deriveModifiers } from './equipment';
import { createPortStock, purchase, type ItemId } from './port';

export const BENCHMARK = { dt: 0.1, maxSeconds: 1200, seeds: [1, 100] as [number, number] } as const;
export type Stage = 'opening' | 'second' | 'boss';
export const STAGES: Stage[] = ['opening', 'second', 'boss'];
export type PolicyId = 'no-orders' | 'rook-only' | 'original-stations' | 'rook-nell' | 'rook-nell-power' | 'threat-response' | 'brace-broadside';
export interface Policy {
  id: PolicyId; label: string;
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
const distance = (a: number, b: number) => Math.abs(a % 3 - b % 3) + Math.abs(Math.floor(a / 3) - Math.floor(b / 3));
const posts = new WeakMap<Combat, Map<string, number>>();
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
      // Free power first, then assign it: the same legal moves a player makes with − and +.
      for (const s of ['sails', 'pumps'] as const) while (allocate(c.player, s, -1));
      for (const s of ['cannons', 'ward'] as const) while (allocate(c.player, s, 1));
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
export interface VoyageMetrics { seed: number; policy: PolicyId; outcome: 'win' | 'lose' | 'timeout'; endedAt: string; fights: FightMetrics[] }

export const benchmarkFeatures: FeatureAdapters = {
  boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) },
};

function stageOf(run: RunState, seen: number): Stage {
  const node = nodeAt(run.chart, run.currentNode)!;
  return node.kind === 'boss' ? 'boss' : seen === 0 ? 'opening' : 'second';
}

/** Runs one fight to a result or the active-time limit. Hazard = fire, breach, capture progress or a boarder aboard. */
export function runFight(c: Combat, policy: Policy, seed: number, stage: Stage, features: FeatureAdapters = benchmarkFeatures): FightMetrics {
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
    step(c, BENCHMARK.dt);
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
export interface PolicySummary { policy: PolicyId; label: string; voyages: number; wins: number; losses: number; timeouts: number; stages: Record<Stage, StageSummary> }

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
