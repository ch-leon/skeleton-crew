/**
 * Crew memory, loyalty and mutiny.
 *
 * Each pirate remembers what the voyage did to them. A memory moves that
 * pirate's personal loyalty; patterns of memories become readable ties
 * (bonds with crewmates, grudges against a crewmate or the captain). Low
 * loyalty together with low morale raises mutiny risk. When it boils over the
 * app raises a mutiny event on the chart that must be answered before the
 * Wayward sails again: pay or rest a lone refuser, or bribe, rally or quell a
 * showdown. Every outcome is decided by a seed fixed to the event, so a
 * reload can never re-roll it.
 *
 * Rules only: no DOM. `completeVisit` records memories; the app calls
 * `checkMutiny` after a settled visit (rules-only harnesses such as the
 * balance benchmark never raise mutinies).
 */
import { clamp, seeded, type Combat, type Pirate } from './combat';
import type { RunState } from './contracts';
import { assignMarks, type MarkShape } from './identity';

export type MemoryKind =
  | 'burned' | 'downed' | 'beaten' | 'harsh' | 'unpaid' | 'low-morale' | 'quelled' | 'slighted'
  | 'healed' | 'rescued' | 'victory' | 'raid' | 'heartened' | 'paid' | 'rested' | 'rallied' | 'side-by-side';
export const MEMORY_KINDS: readonly MemoryKind[] = ['burned', 'downed', 'beaten', 'harsh', 'unpaid', 'low-morale', 'quelled', 'slighted', 'healed', 'rescued', 'victory', 'raid', 'heartened', 'paid', 'rested', 'rallied', 'side-by-side'];
/** Loyalty change for each memory (0–100 scale). */
export const LOYALTY_DELTA: Readonly<Record<MemoryKind, number>> = {
  burned: -8, downed: -10, beaten: -6, harsh: -5, unpaid: -6, 'low-morale': -4, quelled: -15, slighted: -6,
  healed: 4, rescued: 6, victory: 5, raid: 4, heartened: 4, paid: 12, rested: 8, rallied: 10, 'side-by-side': 3,
};
export const NEGATIVE: ReadonlySet<MemoryKind> = new Set(['burned', 'downed', 'beaten', 'harsh', 'unpaid', 'low-morale', 'quelled', 'slighted']);
export const MEMORY_TEXT: Readonly<Record<MemoryKind, { icon: string; text: string }>> = {
  burned: { icon: '♨', text: 'left burning in a fire' },
  downed: { icon: '✖', text: 'cut down in battle' },
  beaten: { icon: '☗', text: 'took a heavy hull beating' },
  harsh: { icon: '☁', text: 'suffered a harsh passage' },
  unpaid: { icon: '◌', text: 'paid in courage, not coin' },
  'low-morale': { icon: '☹', text: 'sank into low spirits' },
  quelled: { icon: '⛓', text: 'was put down by force' },
  slighted: { icon: '⚖', text: 'saw a mutineer rewarded' },
  healed: { icon: '✚', text: 'patched up after a fight' },
  rescued: { icon: '⇧', text: 'carried home when down' },
  victory: { icon: '⚑', text: 'won a battle' },
  raid: { icon: '⚔', text: 'boarded the enemy and won' },
  heartened: { icon: '☀', text: 'heartened by the captain' },
  paid: { icon: '◈', text: 'was paid a share' },
  rested: { icon: '☾', text: 'rested at anchor' },
  rallied: { icon: '✦', text: 'rallied to the captain' },
  'side-by-side': { icon: '∞', text: 'fought side by side' },
};
export interface Memory { kind: MemoryKind; arrival: number; with?: string }
export interface CrewRecord { id: string; loyalty: number; mark: MarkShape; memories: Memory[] }
export interface CrewMemory { crew: CrewRecord[] }
export type MutinyKind = 'refusal' | 'showdown';
export interface MutinyEvent { id: string; arrival: number; kind: MutinyKind; ringleader: string; mutineers: string[] }
export interface MutinyState { pending: MutinyEvent | null; lastArrival: number; quietUntil: number; count: number }

export const MEMORY_LIMIT = 8;
export const LOYALTY = { original: 60, recruit: 50 } as const;
export const RISK = { uneasy: 50, mutinous: 65, grudge: 12, bond: 5 } as const;
/** `restFogLimit` matches the checkpoint's fog bound: resting can never push the fog past what a save can hold. */
export const MUTINY = { payShare: 15, bribeShare: 15, restMorale: 15, firmMorale: 10, quellHealth: 30, desertShare: .2, quiet: 2, rallyMorale: 12, restFogLimit: 6 } as const;
export const CAPTAIN = 'captain';

export function createCrewMemory(): CrewMemory { return { crew: [] }; }
export function createMutinyState(): MutinyState { return { pending: null, lastArrival: 0, quietUntil: 0, count: 0 }; }

// ---- records ----------------------------------------------------------------
export function crewMarks(run: Pick<RunState, 'player' | 'memory'>): Map<string, MarkShape> {
  return assignMarks(run.player.crew, new Map(run.memory.crew.map(r => [r.id, r.mark])));
}
/** Creates a record for every pirate aboard, keeping marks stable, and drops departed pirates. */
export function ensureRecords(run: Pick<RunState, 'player' | 'memory'>) { run.memory.crew = completeRecords(run); }
/** Every pirate aboard with a record (existing or default), in roster order. Pure. */
export function completeRecords(run: Pick<RunState, 'player' | 'memory'>): CrewRecord[] {
  const marks = crewMarks(run);
  return run.player.crew.map(p => {
    const found = run.memory.crew.find(r => r.id === p.id);
    return found ? { ...found, mark: marks.get(p.id)! } : { id: p.id, loyalty: p.id.startsWith('recruit') ? LOYALTY.recruit : LOYALTY.original, mark: marks.get(p.id)!, memories: [] };
  });
}
export function recordOf(run: Pick<RunState, 'player' | 'memory'>, id: string): CrewRecord | undefined {
  if (!run.memory.crew.some(r => r.id === id) && run.player.crew.some(p => p.id === id)) ensureRecords(run);
  return run.memory.crew.find(r => r.id === id);
}
export function loyaltyOf(run: Pick<RunState, 'player' | 'memory'>, id: string): number {
  return run.memory.crew.find(r => r.id === id)?.loyalty ?? (id.startsWith('recruit') ? LOYALTY.recruit : LOYALTY.original);
}
/** Adds one memory (once per kind, partner and arrival) and applies its loyalty change. */
export function remember(run: RunState, id: string, kind: MemoryKind, withId?: string): boolean {
  const r = recordOf(run, id); if (!r) return false;
  if (r.memories.some(m => m.kind === kind && m.arrival === run.arrival && m.with === withId)) return false;
  r.memories.push({ kind, arrival: run.arrival, ...(withId ? { with: withId } : {}) });
  if (r.memories.length > MEMORY_LIMIT) r.memories.splice(0, r.memories.length - MEMORY_LIMIT);
  r.loyalty = clamp(r.loyalty + LOYALTY_DELTA[kind], 0, 100);
  return true;
}

// ---- recording voyage events ---------------------------------------------------
type EncounterDeal = { gold: number; hull: number; morale: number };
/** How the whole crew will remember an encounter choice, if at all. */
export function encounterMemory(choice: EncounterDeal): MemoryKind | null {
  if (choice.morale < 0) return choice.gold > 0 ? 'unpaid' : 'harsh';
  return choice.hull < 0 ? 'harsh' : choice.morale > 0 ? 'heartened' : null;
}
export function recordEncounter(run: RunState, choice: EncounterDeal) {
  const kind = encounterMemory(choice);
  if (kind) for (const p of run.player.crew) remember(run, p.id, kind);
}
export function recordFogContact(run: RunState) { for (const p of run.player.crew) remember(run, p.id, 'harsh'); }
export function recordLowMorale(run: RunState) { for (const p of run.player.crew) if (p.morale < 35) remember(run, p.id, 'low-morale'); }

/** What one battle did to each pirate; built from live observation (`observeBattle`). */
export interface BattleLedger { startHull: number; burn: Map<string, number>; downed: Set<string>; boarded: Set<string>; together: Map<string, number> }
export const LEDGER = { burnSeconds: 3, togetherSeconds: 2, beatenShare: .4 } as const;
export function createLedger(c: Combat): BattleLedger { return { startHull: c.player.hull, burn: new Map(), downed: new Set(), boarded: new Set(), together: new Map() }; }
/** Call after each simulation step. Pure bookkeeping: never changes the battle. */
export function observeBattle(ledger: BattleLedger, c: Combat, dt: number) {
  const fighting = new Map<string, string[]>();
  for (const p of c.player.crew) {
    if (p.health <= 0) { ledger.downed.add(p.id); continue; }
    if (p.transit?.phase === 'crossing') continue;
    if (p.shipId === 'enemy') ledger.boarded.add(p.id);
    const room = c[p.shipId].rooms[p.room];
    if (room.fire > .1) ledger.burn.set(p.id, (ledger.burn.get(p.id) ?? 0) + dt);
    const foes = c.enemy.crew.some(e => e.health > 0 && e.shipId === p.shipId && e.room === p.room && e.transit?.phase !== 'crossing');
    if (foes && p.travel === 0) { const key = `${p.shipId}:${p.room}`; fighting.set(key, [...(fighting.get(key) ?? []), p.id]); }
  }
  for (const ids of fighting.values()) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const key = [ids[i], ids[j]].sort().join('|'); ledger.together.set(key, (ledger.together.get(key) ?? 0) + dt);
  }
}
/**
 * Records a won battle, before the victory recovery heals everyone. Without a
 * ledger the final battle state stands in (used by rules-only callers).
 */
export function recordBattle(run: RunState, c: Combat, ledger?: BattleLedger) {
  const startHull = ledger?.startHull ?? c.player.maxHull;
  const beaten = startHull - c.player.hull >= c.player.maxHull * LEDGER.beatenShare;
  for (const p of c.player.crew) {
    const downed = p.health <= 0 || !!ledger?.downed.has(p.id);
    const burned = (ledger?.burn.get(p.id) ?? 0) >= LEDGER.burnSeconds || (!ledger && p.health > 0 && c[p.shipId].rooms[p.room].fire > .1);
    if (burned) remember(run, p.id, 'burned');
    if (downed) remember(run, p.id, 'downed');
    if (beaten) remember(run, p.id, 'beaten');
    remember(run, p.id, 'victory');
    if (ledger?.boarded.has(p.id)) remember(run, p.id, 'raid');
    if (downed) remember(run, p.id, 'rescued');
    else if (p.health < 50) remember(run, p.id, 'healed');
  }
  for (const [pair, seconds] of ledger?.together ?? []) {
    if (seconds < LEDGER.togetherSeconds) continue;
    const [a, b] = pair.split('|');
    remember(run, a, 'side-by-side', b); remember(run, b, 'side-by-side', a);
  }
}

// ---- ties --------------------------------------------------------------------
export interface Tie { kind: 'bond' | 'grudge'; with: string; name: string; reason: string; icon: string; label: string }
/** Readable bonds and grudges derived from a pirate's memories. */
export function tiesOf(run: Pick<RunState, 'player' | 'memory'>, id: string): Tie[] {
  const r = run.memory.crew.find(x => x.id === id); if (!r) return [];
  const ties: Tie[] = [], name = (pid: string) => run.player.crew.find(p => p.id === pid)?.name;
  const bonds = new Set<string>(), grudges = new Map<string, MemoryKind>();
  for (const m of r.memories) {
    if (!m.with || m.with === CAPTAIN || !name(m.with)) continue;
    if (m.kind === 'side-by-side') { bonds.add(m.with); grudges.delete(m.with); }
    if (m.kind === 'slighted') { grudges.set(m.with, m.kind); bonds.delete(m.with); }
  }
  for (const pid of bonds) ties.push({ kind: 'bond', with: pid, name: name(pid)!, reason: MEMORY_TEXT['side-by-side'].text, icon: '∞', label: `Bond: ${name(pid)}` });
  for (const pid of grudges.keys()) ties.push({ kind: 'grudge', with: pid, name: name(pid)!, reason: 'rewarded for mutiny', icon: '⚔', label: `Grudge: ${name(pid)}` });
  const recent = r.memories.slice(-6), negatives = recent.filter(m => NEGATIVE.has(m.kind) && m.kind !== 'slighted');
  if (negatives.length >= 3 || recent.some(m => m.kind === 'quelled')) {
    const worst = [...recent].reverse().find(m => m.kind === 'quelled') ?? negatives[negatives.length - 1];
    ties.push({ kind: 'grudge', with: CAPTAIN, name: 'Captain', reason: MEMORY_TEXT[worst.kind].text, icon: '⚔', label: 'Grudge: Captain' });
  }
  return ties;
}
export const hasCaptainGrudge = (run: Pick<RunState, 'player' | 'memory'>, id: string) => tiesOf(run, id).some(t => t.kind === 'grudge' && t.with === CAPTAIN);

// ---- risk --------------------------------------------------------------------
export type RiskLevel = 'steady' | 'uneasy' | 'mutinous';
/** 0–100: low loyalty and low morale both push it up; a captain grudge adds, a bond tempers. */
export function pirateRisk(run: Pick<RunState, 'player' | 'memory'>, p: Pick<Pirate, 'id' | 'morale'>): number {
  const ties = tiesOf(run, p.id);
  const raw = .55 * (100 - loyaltyOf(run, p.id)) + .45 * (100 - p.morale)
    + (ties.some(t => t.kind === 'grudge' && t.with === CAPTAIN) ? RISK.grudge : 0)
    - (ties.some(t => t.kind === 'bond') ? RISK.bond : 0);
  return Math.round(clamp(raw, 0, 100));
}
export const riskLevel = (score: number): RiskLevel => score >= RISK.mutinous ? 'mutinous' : score >= RISK.uneasy ? 'uneasy' : 'steady';
export interface CrewRisk { level: RiskLevel; score: number; mutineers: string[]; uneasy: string[]; ringleader: string | null }
export function crewRisk(run: Pick<RunState, 'player' | 'memory'>): CrewRisk {
  const scored = run.player.crew.map(p => ({ id: p.id, score: pirateRisk(run, p) })).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  const mutineers = scored.filter(s => s.score >= RISK.mutinous).map(s => s.id);
  const uneasy = scored.filter(s => s.score >= RISK.uneasy && s.score < RISK.mutinous).map(s => s.id);
  const score = scored[0]?.score ?? 0;
  return { level: riskLevel(score), score, mutineers, uneasy, ringleader: scored[0] && score >= RISK.uneasy ? scored[0].id : null };
}
/** Visible warning for the chart; null while the crew is steady. */
export function riskWarning(run: Pick<RunState, 'player' | 'memory'>): { level: Exclude<RiskLevel, 'steady'>; text: string } | null {
  const risk = crewRisk(run); if (risk.level === 'steady') return null;
  const names = (ids: string[]) => ids.map(id => run.player.crew.find(p => p.id === id)!.name).join(', ');
  return risk.level === 'mutinous'
    ? { level: 'mutinous', text: `⚠ Mutiny risk: ${names(risk.mutineers)} near revolt` }
    : { level: 'uneasy', text: `! Crew uneasy: ${names(risk.uneasy)} muttering` };
}

// ---- mutiny events --------------------------------------------------------------
/** Raises a mutiny on the chart when risk boils over. At most once per arrival, then a quiet spell. */
export function checkMutiny(run: RunState): MutinyEvent | null {
  const m = run.mutiny;
  if (run.screen !== 'map' || run.terminalOutcome || run.pendingTransition || run.activeVisit || m.pending) return null;
  if (run.arrival <= m.lastArrival || run.arrival < m.quietUntil || !run.player.crew.length) return null;
  ensureRecords(run);
  const risk = crewRisk(run);
  if (risk.level !== 'mutinous' || !risk.ringleader) return null;
  const kind: MutinyKind = risk.mutineers.length >= 2 || hasCaptainGrudge(run, risk.ringleader) ? 'showdown' : 'refusal';
  m.pending = { id: `${run.seed}:${run.arrival}:mutiny`, arrival: run.arrival, kind, ringleader: risk.ringleader, mutineers: [...risk.mutineers] };
  m.lastArrival = run.arrival;
  const leader = run.player.crew.find(p => p.id === risk.ringleader)!;
  run.journal.push(kind === 'refusal' ? `${leader.name} refused to haul a line until the crew is paid or rested.` : `Mutiny! ${leader.name} leads ${risk.mutineers.length > 1 ? `${risk.mutineers.length} pirates` : 'a revolt'} against the captain.`);
  return m.pending;
}

export type MutinyChoiceId = 'pay' | 'rest' | 'stand-firm' | 'bribe' | 'rally' | 'quell';
export interface MutinyOption { id: MutinyChoiceId; title: string; effect: string; available: boolean; reason: string; odds?: number }
const nameOf = (run: RunState, id: string) => run.player.crew.find(p => p.id === id)?.name ?? 'A pirate';
const loyalCrew = (run: RunState, e: MutinyEvent) => run.player.crew.filter(p => !e.mutineers.includes(p.id) && p.health > 0);
const strength = (p: Pirate) => p.health / 100 * (p.trait === 'Gunner' ? 1.2 : 1);
export function rallyOdds(run: RunState, e: MutinyEvent): number {
  const loyal = loyalCrew(run, e);
  const bonds = e.mutineers.reduce((n, id) => n + tiesOf(run, id).filter(t => t.kind === 'bond' && !e.mutineers.includes(t.with)).length, 0);
  const morale = loyal.length ? loyal.reduce((n, p) => n + p.morale, 0) / loyal.length : 0;
  return Math.round(clamp(.3 + .1 * bonds + .06 * loyal.length + (morale - 50) / 250, .1, .9) * 100) / 100;
}
export function quellOdds(run: RunState, e: MutinyEvent): number {
  const loyal = loyalCrew(run, e).reduce((n, p) => n + strength(p), 0);
  const rebels = run.player.crew.filter(p => e.mutineers.includes(p.id)).reduce((n, p) => n + strength(p), 0);
  if (loyal <= 0) return 0;
  return Math.round(clamp(loyal / (loyal + rebels) + .1, .1, .9) * 100) / 100;
}
export const bribeCost = (e: MutinyEvent) => MUTINY.bribeShare * e.mutineers.length;
export function mutinyOptions(run: RunState): MutinyOption[] {
  const e = run.mutiny.pending; if (!e) return [];
  const leader = nameOf(run, e.ringleader), separation = (run.chart.nodes.find(n => n.id === run.currentNode)?.depth ?? 0) - run.fogFront;
  if (e.kind === 'refusal') return [
    { id: 'pay', title: `Pay ${leader} a share`, effect: `−${MUTINY.payShare} gold · ${leader}: +loyalty, +10 morale`, available: run.gold >= MUTINY.payShare, reason: run.gold >= MUTINY.payShare ? '' : `Need ${MUTINY.payShare - run.gold} more gold` },
    { id: 'rest', title: 'Drop anchor and rest', effect: `All crew +${MUTINY.restMorale} morale and +loyalty · fog front +1 (gap ${separation} → ${separation - 1})`, available: run.fogFront < MUTINY.restFogLimit, reason: run.fogFront < MUTINY.restFogLimit ? '' : 'The ghost armada is too close to rest' },
    { id: 'stand-firm', title: 'Stand firm', effect: `${leader} −${MUTINY.firmMorale} morale and −loyalty · others −5 morale · they may rise again`, available: true, reason: '' },
  ];
  const cost = bribeCost(e), rally = rallyOdds(run, e), quell = quellOdds(run, e), loyal = loyalCrew(run, e).length;
  return [
    { id: 'bribe', title: 'Bribe the mutineers', effect: `−${cost} gold · mutineers +loyalty · loyal crew resent it (grudge)`, available: run.gold >= cost, reason: run.gold >= cost ? '' : `Need ${cost - run.gold} more gold` },
    { id: 'rally', title: 'Rally the crew', effect: `${Math.round(rally * 100)}% chance · win: all +${MUTINY.rallyMorale} morale · fail: ${leader} deserts with ${Math.round(MUTINY.desertShare * 100)}% of the gold`, available: true, reason: '', odds: rally },
    { id: 'quell', title: 'Quell it by force', effect: `${Math.round(quell * 100)}% chance · win: mutineers −${MUTINY.quellHealth} health and a grudge · fail: ${leader} deserts with gold`, available: loyal > 0, reason: loyal > 0 ? '' : 'No loyal hands to stand with you', odds: quell },
  ];
}
export type MutinyResult = { ok: false; reason: string } | { ok: true; success: boolean; title: string; text: string; deserted: string | null };
/** One draw from a seed fixed to the event: reloading cannot change the outcome. */
export function mutinyRoll(run: RunState, e: MutinyEvent, choice: MutinyChoiceId): number {
  let hash = (0x811c9dc5 ^ run.seed) >>> 0;
  for (const ch of `${e.id}:${choice}`) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  return seeded(hash)();
}
function desert(run: RunState, id: string): string | null {
  if (run.player.crew.length <= 1) return null;
  const p = run.player.crew.find(x => x.id === id); if (!p) return null;
  const share = Math.floor(run.gold * MUTINY.desertShare);
  run.gold -= share;
  run.player.crew = run.player.crew.filter(x => x.id !== id);
  run.memory.crew = run.memory.crew.filter(r => r.id !== id);
  return `${p.name} deserted in the night${share ? ` with ${share} gold` : ''}.`;
}
const morale = (p: Pirate, delta: number) => { p.morale = clamp(p.morale + delta, 0, 100); };
export function resolveMutiny(run: RunState, eventId: string, choice: MutinyChoiceId): MutinyResult {
  const e = run.mutiny.pending;
  if (!e || e.id !== eventId || run.screen !== 'map' || run.terminalOutcome) return { ok: false, reason: 'No mutiny to answer' };
  const option = mutinyOptions(run).find(o => o.id === choice);
  if (!option) return { ok: false, reason: 'Not an answer to this mutiny' };
  if (!option.available) return { ok: false, reason: option.reason };
  const leader = run.player.crew.find(p => p.id === e.ringleader), leaderName = nameOf(run, e.ringleader);
  const rebels = run.player.crew.filter(p => e.mutineers.includes(p.id)), loyal = run.player.crew.filter(p => !e.mutineers.includes(p.id));
  let success = true, title = '', text = '', deserted: string | null = null;
  switch (choice) {
    case 'pay':
      run.gold -= MUTINY.payShare; if (leader) { morale(leader, 10); remember(run, leader.id, 'paid'); }
      title = 'Paid in full'; text = `${leaderName} pockets ${MUTINY.payShare} gold and takes up the line again.`; break;
    case 'rest':
      run.fogFront += 1;
      for (const p of run.player.crew) { morale(p, MUTINY.restMorale); remember(run, p.id, 'rested'); }
      title = 'A night at anchor'; text = 'The crew sleeps and sings. Behind you, the fog creeps one depth closer.'; break;
    case 'stand-firm':
      if (leader) { morale(leader, -MUTINY.firmMorale); remember(run, leader.id, 'harsh', CAPTAIN); }
      for (const p of run.player.crew) if (p !== leader) morale(p, -5);
      success = false; title = 'You stand firm'; text = `${leaderName} goes back to work, glaring. The crew remembers.`; break;
    case 'bribe':
      run.gold -= bribeCost(e);
      for (const p of rebels) { morale(p, 10); remember(run, p.id, 'paid'); }
      for (const p of loyal) remember(run, p.id, 'slighted', e.ringleader);
      title = 'Silver for silence'; text = `The mutineers take ${bribeCost(e)} gold. The loyal crew watched ${leaderName} get paid for treachery.`; break;
    case 'rally': {
      success = mutinyRoll(run, e, choice) < (option.odds ?? 0);
      if (success) {
        for (const p of run.player.crew) morale(p, MUTINY.rallyMorale);
        for (const p of rebels) remember(run, p.id, 'rallied');
        title = 'The crew rallies'; text = `Your words carry. ${leaderName} lowers the blade and the crew cheers the Wayward.`;
      } else {
        deserted = desert(run, e.ringleader);
        for (const p of run.player.crew.filter(x => e.mutineers.includes(x.id))) morale(p, -10);
        title = 'The rally fails'; text = deserted ?? `${leaderName} spits on the deck. The crew is shaken.`;
        if (!deserted) for (const p of run.player.crew) morale(p, -15);
      }
      break;
    }
    case 'quell': {
      success = mutinyRoll(run, e, choice) < (option.odds ?? 0);
      if (success) {
        for (const p of rebels) { p.health = Math.max(1, p.health - MUTINY.quellHealth); morale(p, -10); remember(run, p.id, 'quelled', CAPTAIN); }
        for (let i = 0; i < loyal.length; i++) for (let j = i + 1; j < loyal.length; j++) { remember(run, loyal[i].id, 'side-by-side', loyal[j].id); remember(run, loyal[j].id, 'side-by-side', loyal[i].id); }
        title = 'Mutiny quelled'; text = `${rebels.map(p => p.name).join(' and ')} ${rebels.length > 1 ? 'are' : 'is'} clapped in irons until dawn. Order holds, for now.`;
      } else {
        deserted = desert(run, e.ringleader);
        for (const p of loyal) { p.health = Math.max(1, p.health - 15); morale(p, -8); }
        title = 'The mutineers win the brawl'; text = deserted ?? `${leaderName} beats back your loyal hands.`;
      }
      break;
    }
  }
  run.mutiny.pending = null; run.mutiny.count++; run.mutiny.quietUntil = run.arrival + MUTINY.quiet;
  run.journal.push(`${title}: ${text}`);
  return { ok: true, success, title, text, deserted };
}
