/**
 * Player-facing threats: boarders (#14) and the aimed broadside (#43). Pure reads of the combat state, so the
 * same facts drive the command strip, the canvas markers and the teaching tip.
 */
import { incomingBroadside, ROOM_NAMES, type Combat, type Pirate } from './combat';
import { BOARDING } from './boarding';
import { roomDistance } from './movement';

export type ThreatKind = 'hook' | 'crossing' | 'boarder' | 'capturing' | 'captured' | 'aimed';
export interface Threat {
  kind: ThreatKind; room: number; attacker: string; seconds: number;
  /** Aimed broadsides only: why the shot is waiting, and who is bracing the room or on the way. */
  held?: 'captured' | 'unpowered'; bracer?: string; runner?: string;
  /** Boarders only: walking through on their way out, so they start no capture here. */
  passing?: boolean;
}
const SEVERITY: Record<ThreatKind, number> = { captured: 0, capturing: 1, boarder: 2, crossing: 3, hook: 4, aimed: 5 };
/** What stops working when a room is captured, and in plain words. Quarters is the sick bay (#50); Cargo hold has nothing to lose. */
export const ROOM_SYSTEM_EFFECT = ['cannons stop charging', 'ward stops recharging', 'sails stop dodging', 'pumps stop draining', 'no system here, but boarders keep fighting', 'your crew cannot heal there'] as const;
export const ROOM_SYSTEM = ['Cannons', 'Ward', 'Sails', 'Bilge pumps', null, 'Healing'] as const;

/** Threats against the player's ship, most severe first, then by room. */
export function playerThreats(c: Combat): Threat[] {
  const threats: Threat[] = [];
  for (const p of c.enemy.crew) {
    if (p.health <= 0) continue;
    const t = p.transit;
    if (t && !t.retreat && t.destinationShip === 'player') {
      if (t.phase === 'attachment') threats.push({ kind: 'hook', room: t.destinationRoom, attacker: p.name, seconds: t.remaining + BOARDING.cross });
      else if (t.phase === 'crossing') threats.push({ kind: 'crossing', room: t.destinationRoom, attacker: p.name, seconds: t.remaining });
    }
  }
  c.boarding.capture.player.forEach((capture, room) => {
    const boarders = c.enemy.crew.filter(p => onPlayerShip(p) && p.room === room);
    if (!boarders.length) return;
    const staying = boarders.find(p => p.travel === 0), attacker = (staying ?? boarders[0]).name;
    if (capture.captured) threats.push({ kind: 'captured', room, attacker, seconds: 0 });
    else if (capture.progress > 0) threats.push({ kind: 'capturing', room, attacker, seconds: Math.max(0, BOARDING.capture - capture.progress) });
    else threats.push({ kind: 'boarder', room, attacker, seconds: 0, ...(staying ? {} : { passing: true }) });
  });
  const shot = incomingBroadside(c);
  const runner = shot && c.player.crew.find(p => p.health > 0 && p.shipId === 'player' && !p.transit && p.travel > 0 && p.destination === shot.room);
  if (shot) threats.push({
    kind: 'aimed', room: shot.room, attacker: 'Broadside', seconds: shot.seconds,
    ...(shot.held ? { held: c.boarding.capture.enemy[0].captured ? 'captured' as const : 'unpowered' as const } : {}),
    ...(shot.bracer ? { bracer: shot.bracer.name } : runner ? { runner: runner.name } : {}),
  });
  return threats.sort((a, b) => SEVERITY[a.kind] - SEVERITY[b.kind] || a.room - b.room);
}
const onPlayerShip = (p: Pirate) => p.health > 0 && p.shipId === 'player' && p.transit?.phase !== 'crossing';

/** Identity of the current set of threats; a change means a new urgent alert. A boarder on their way out is not one, room after room. */
export function threatKey(threats: Threat[]): string { return threats.filter(t => !t.passing).map(t => `${t.kind}:${t.room}:${t.attacker}`).join('|'); }
export function isNewAlert(previousKey: string, threats: Threat[]): boolean {
  const before = new Set(previousKey ? previousKey.split('|') : []);
  return threats.some(t => !t.passing && !before.has(`${t.kind}:${t.room}:${t.attacker}`));
}

/** Whole seconds keep the live region from re-announcing ten times a second. */
const countdown = (t: Threat) => `${Math.max(1, Math.ceil(t.seconds - 1e-6))}s`;
export function threatText(t: Threat): string {
  const room = ROOM_NAMES[t.room];
  switch (t.kind) {
    case 'hook': return `⚠ Enemy hook on your ${room} · boarder lands in ${t.seconds.toFixed(1)}s. Send crew to ${room}.`;
    case 'crossing': return `⚠ ${t.attacker} crossing to your ${room} · lands in ${t.seconds.toFixed(1)}s. Send crew to ${room}.`;
    case 'boarder': return t.passing ? `⚠ ${t.attacker} is passing through your ${room}.` : `⚠ ${t.attacker} is fighting in your ${room}. Keep crew there or it will be captured.`;
    case 'capturing': return `⚠ ${t.attacker} capturing your ${room} · ${t.seconds.toFixed(1)}s left. Send crew to ${room} now.`;
    case 'captured': return `⚠ ${room} captured: ${ROOM_SYSTEM_EFFECT[t.room]}. Send crew to defeat ${t.attacker}; control returns when no boarder remains.`;
    case 'aimed':
      if (t.held) return `Broadside at your ${room} on hold: enemy Cannons are ${t.held}.`;
      return `⚠ Broadside at your ${room} in ${countdown(t)}. ${t.bracer ? `${t.bracer} is bracing: half the fire and breach risk.` : t.runner ? `${t.runner} is on the way to brace.` : 'Send crew there to brace, or power Sails to dodge.'}`;
  }
}
/** Short label drawn on the canvas: inside a boarded room, or on the tab beside an aimed one. */
export function threatBadge(t: Threat): string {
  switch (t.kind) {
    case 'hook': return `⚠ HOOK ${t.seconds.toFixed(0)}s`;
    case 'crossing': return `⚠ BOARDER ${t.seconds.toFixed(0)}s`;
    case 'boarder': return '⚠ BOARDER';
    case 'capturing': return `⚠ CAPTURING ${t.seconds.toFixed(1)}s`;
    case 'captured': return ROOM_SYSTEM[t.room] ? `CAPTURED · ${ROOM_SYSTEM[t.room]!.toUpperCase()} OFF` : 'CAPTURED';
    case 'aimed': return t.held ? 'AIM HELD' : `${t.bracer ? 'BRACED' : 'AIMED'} ${countdown(t)}`;
  }
}

/** The first hostile hook that is visibly attached or crossing; a cancelled queue never counts. */
export function firstVisibleHook(c: Combat): Threat | null {
  return playerThreats(c).find(t => t.kind === 'hook' || t.kind === 'crossing') ?? null;
}
/** Nearest conscious home pirate who could answer a threat in `room` (stable ID tie-break). */
export function suggestedDefender(c: Combat, room: number): Pirate | null {
  return c.player.crew.filter(p => p.health > 0 && p.shipId === 'player' && !p.transit)
    .sort((a, b) => roomDistance(a.room, room) - roomDistance(b.room, room) || (a.id < b.id ? -1 : 1))[0] ?? null;
}
export function hookTipText(c: Combat, t: Threat): { title: string; body: string; example: string } {
  const room = ROOM_NAMES[t.room], defender = suggestedDefender(c, t.room);
  return {
    title: `Boarders! A hook is on your ${room}.`,
    body: `A lone boarder captures a room in ${BOARDING.capture}s and its system stops (${ROOM_SYSTEM_EFFECT[t.room]}). Crew in the room fight back.`,
    example: defender ? (defender.room === t.room && !defender.travel ? `${defender.name} is already in ${room}: keep them there.` : `Try: select ${defender.name}, then tap your ${room}.`) : `Select a pirate, then tap your ${room}.`,
  };
}
