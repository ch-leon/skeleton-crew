/**
 * Combat cue log (#31, #32). The simulation appends one numbered cue for each
 * discrete event (a cannon firing, a ward breaking, a hook biting, a pirate
 * going down). Sound and visual effects consume cues by sequence number, so
 * redrawing, pausing or re-reading never repeats one, and a rebuilt battle
 * (checkpoint restore, voyage restart) starts a fresh log with nothing stale.
 *
 * The log lives beside the combat object in a WeakMap: the `Combat` shape,
 * its snapshots and the deterministic simulation are unchanged.
 */
import type { Combat } from './combat';
import type { ShipId } from './boarding';

export type CueKind =
  | 'cannon' | 'impact' | 'ward-hit' | 'ward-break' | 'dodge'
  | 'ignite' | 'extinguish' | 'sealed'
  | 'hook' | 'land' | 'clash' | 'down' | 'captured' | 'recaptured'
  | 'victory' | 'defeat';
export interface Cue {
  seq: number; kind: CueKind;
  /** Ship the event happens on (for `cannon`, the ship that fired). */
  ship: ShipId; room: number;
  /** Combat time of the event; effects age against this clock, so they freeze while paused. */
  at: number;
  amount?: number; who?: string; faction?: ShipId;
}
interface Baseline { burning: Record<ShipId, boolean[]>; breached: Record<ShipId, boolean[]>; captured: Record<ShipId, boolean[]>; down: Set<string>; hooked: Set<string>; contested: Set<string>; settled: boolean }
interface Log { seq: number; cues: Cue[]; base: Baseline }

export const CUE_LOG_LIMIT = 128;
const logs = new WeakMap<Combat, Log>();
const SHIPS: ShipId[] = ['player', 'enemy'];

function baseline(c: Combat): Baseline {
  const rooms = (f: (ship: ShipId, i: number) => boolean) => ({ player: [0, 1, 2, 3, 4, 5].map(i => f('player', i)), enemy: [0, 1, 2, 3, 4, 5].map(i => f('enemy', i)) });
  return {
    burning: rooms((s, i) => c[s].rooms[i].fire > .01),
    breached: rooms((s, i) => c[s].rooms[i].breach > .01),
    captured: rooms((s, i) => !!c.boarding.capture[s][i]?.captured),
    down: new Set([...c.player.crew, ...c.enemy.crew].filter(p => p.health <= 0).map(p => p.id)),
    hooked: new Set([...c.player.crew, ...c.enemy.crew].filter(p => p.transit && p.transit.phase !== 'queued' && p.transit.phase !== 'staging' && !p.transit.retreat).map(p => p.id)),
    contested: contestedRooms(c),
    settled: !!c.result,
  };
}
function log(c: Combat): Log {
  let l = logs.get(c);
  if (!l) { l = { seq: 0, cues: [], base: baseline(c) }; logs.set(c, l); }
  return l;
}
/** Starts the log for a new combat; existing state (none at an opening) is the baseline. */
export function beginCues(c: Combat) { logs.set(c, { seq: 0, cues: [], base: baseline(c) }); }
export function emitCue(c: Combat, cue: Omit<Cue, 'seq' | 'at'>) {
  const l = log(c);
  l.cues.push({ ...cue, seq: ++l.seq, at: c.elapsed });
  if (l.cues.length > CUE_LOG_LIMIT) l.cues.splice(0, l.cues.length - CUE_LOG_LIMIT);
}
export function cuesSince(c: Combat, seq: number): Cue[] { return log(c).cues.filter(cue => cue.seq > seq); }
export function lastCueSeq(c: Combat): number { return log(c).seq; }

function contestedRooms(c: Combat): Set<string> {
  const out = new Set<string>();
  for (const ship of SHIPS) for (let room = 0; room < 6; room++) {
    const here = [...c.player.crew, ...c.enemy.crew].filter(p => p.health > 0 && p.shipId === ship && p.room === room && p.transit?.phase !== 'crossing');
    if (here.some(p => p.faction === 'player') && here.some(p => p.faction === 'enemy')) out.add(`${ship}:${room}`);
  }
  return out;
}

/** Compares the settled tick with the last one and logs each state change exactly once. */
export function sweepCues(c: Combat) {
  const l = log(c), b = l.base;
  for (const ship of SHIPS) for (let room = 0; room < 6; room++) {
    const r = c[ship].rooms[room];
    const burning = r.fire > .01, breached = r.breach > .01, captured = !!c.boarding.capture[ship][room]?.captured;
    if (burning !== b.burning[ship][room]) emitCue(c, { kind: burning ? 'ignite' : 'extinguish', ship, room });
    if (!breached && b.breached[ship][room]) emitCue(c, { kind: 'sealed', ship, room });
    if (captured !== b.captured[ship][room]) emitCue(c, { kind: captured ? 'captured' : 'recaptured', ship, room });
    b.burning[ship][room] = burning; b.breached[ship][room] = breached; b.captured[ship][room] = captured;
  }
  for (const p of [...c.player.crew, ...c.enemy.crew]) {
    if (p.health <= 0 && !b.down.has(p.id)) emitCue(c, { kind: 'down', ship: p.shipId, room: p.room, who: p.name, faction: p.faction });
    if (p.health <= 0) b.down.add(p.id); else b.down.delete(p.id);
    const t = p.transit, biting = !!t && !t.retreat && (t.phase === 'attachment' || t.phase === 'crossing');
    if (biting && !b.hooked.has(p.id)) emitCue(c, { kind: 'hook', ship: t!.destinationShip, room: t!.destinationRoom, who: p.name, faction: p.faction });
    if (!biting && b.hooked.has(p.id) && p.health > 0 && p.shipId !== p.faction) emitCue(c, { kind: 'land', ship: p.shipId, room: p.room, who: p.name, faction: p.faction });
    if (biting) b.hooked.add(p.id); else b.hooked.delete(p.id);
  }
  const contested = contestedRooms(c);
  for (const key of contested) if (!b.contested.has(key)) { const [ship, room] = key.split(':'); emitCue(c, { kind: 'clash', ship: ship as ShipId, room: Number(room) }); }
  b.contested = contested;
  if (c.result && !b.settled) { b.settled = true; emitCue(c, { kind: c.result === 'win' ? 'victory' : 'defeat', ship: 'player', room: 0 }); }
}

/**
 * A consumer's read position. Each presentation layer (audio, visual effects)
 * owns one reader; reading twice returns nothing new, and a different combat
 * object restarts at its own beginning.
 */
export class CueReader {
  private combat: Combat | null = null;
  private seq = 0;
  read(c: Combat): Cue[] {
    if (c !== this.combat) { this.combat = c; this.seq = 0; }
    const cues = cuesSince(c, this.seq);
    if (cues.length) this.seq = cues[cues.length - 1].seq;
    return cues;
  }
  /** Marks everything logged so far as seen without returning it. */
  skip(c: Combat) { this.combat = c; this.seq = lastCueSeq(c); }
  get position() { return this.seq; }
}
