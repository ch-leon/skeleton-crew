/**
 * What the captain reads about each system (#44): one short value and one cause for the power rail, and a
 * full explanation with a fix for the command line. Every number comes from `systemOutput`, which the
 * simulation applies, so nothing here restates a combat rule.
 */
import { healingRate, moraleRate, ROOM_NAMES, SICK_BAY, sickBayStop, SPECIALIST, SYSTEM_ROOM, systemOutput, type SickBayStop, type Combat, type Pirate, type System, type SystemModifier, type SystemOutput, type SystemProblem } from './combat';
import { engaged, stationary, type ShipId } from './boarding';
import { UPKEEP } from './enemy-crew';
import { roomDistance } from './movement';

export interface Readout {
  /** The effective value, such as "12.8s" or "4.5%"; "OFF" when the system does nothing. */
  value: string; unit: string;
  /** The largest problem, always as a word as well as a colour. */
  cause: { kind: SystemProblem; word: string } | null;
  output: SystemOutput;
}
const UNITS: Record<System, string> = { cannons: 'reload', ward: 'ward', sails: 'dodge', pumps: 'drain' };
const EXPERT_WORD: Partial<Record<System, string>> = { cannons: 'GUNNER', ward: 'WITCH' };
const trim = (n: number, digits: number) => String(Number(n.toFixed(digits)));

function effective(system: System, amount: number): string {
  switch (system) {
    case 'cannons': return `${trim(1 / amount, 1)}s`;
    case 'ward': return `+${trim(amount, 2)}/s`;
    case 'sails': return `${trim(amount * 100, 1)}%`;
    case 'pumps': return `${trim(amount * 100, 1)}%/s`;
  }
}
function causeWord(system: System, kind: SystemProblem): string {
  switch (kind) {
    case 'captured': return 'CAPTURED';
    case 'unpowered': return 'NO POWER';
    case 'damaged': return 'DAMAGED';
    case 'flooded': return 'FLOODED';
    case 'specialist-away': return `NO ${EXPERT_WORD[system]}`;
    case 'specialist-down': return `${EXPERT_WORD[system]} DOWN`;
  }
}
export function systemReadout(c: Combat, system: System): Readout {
  const output = systemOutput(c, c.player, system), worst = output.problems[0];
  const value = output.amount <= 0 ? 'OFF' : output.wait > 0 ? `in ${Math.ceil(output.wait)}s` : effective(system, output.amount);
  return { value, unit: output.amount <= 0 ? '' : output.wait > 0 ? 'to recharge' : UNITS[system], cause: worst ? { kind: worst.kind, word: causeWord(system, worst.kind) } : null, output };
}

const atHome = (p: Pirate) => p.health > 0 && p.shipId === 'player' && p.transit?.phase !== 'crossing';
/** Pirates who could be sent to a room: its own specialist, then anyone not manning a station, then the nearest. */
function helpers(c: Combat, system: System): Pirate[] {
  const index = SYSTEM_ROOM[system];
  const manning = new Set((Object.keys(SPECIALIST) as System[]).map(s => systemOutput(c, c.player, s).specialist));
  const rank = (p: Pirate) => p.trait === SPECIALIST[system]?.trait ? 0 : manning.has(p) ? 2 : 1;
  return c.player.crew.filter(p => atHome(p) && !p.transit)
    .sort((a, b) => rank(a) - rank(b) || roomDistance(a.room, index) - roomDistance(b.room, index) || (a.id < b.id ? -1 : 1));
}
const boarderIn = (c: Combat, index: number) => c.enemy.crew.find(p => p.health > 0 && p.shipId === 'player' && p.room === index && p.transit?.phase !== 'crossing');
/** Someone already dealing with this room, otherwise someone to send there; null when nobody can go. */
function crewFix(c: Combat, system: System, doing: string, task: string): string | null {
  const index = SYSTEM_ROOM[system], here = c.player.crew.filter(p => atHome(p) && p.room === index && stationary(p));
  const fighter = here.find(p => engaged(c, p)), runner = c.player.crew.find(p => atHome(p) && p.travel > 0 && p.destination === index);
  if (fighter) return `${fighter.name} is fighting there`;
  if (here.length) return `${here[0].name} is ${doing}`;
  if (runner) return `${runner.name} is on the way`;
  const helper = helpers(c, system)[0];
  if (helper) return `send ${helper.name} to ${task}`;
  const abroad = c.player.crew.find(p => p.health > 0 && p.shipId === 'enemy');
  return abroad ? recall(abroad) : null;
}
const recall = (p: Pirate) => p.transit?.retreat ? `${p.name} is coming home` : `retreat ${p.name} in Crew orders`;
function drainFix(c: Combat): string {
  const pumps = systemReadout(c, 'pumps');
  if (pumps.output.amount > 0) return `pumps are draining it, ${pumps.value}`;
  return pumps.cause?.kind === 'captured' ? 'win back the Bilge pumps' : 'power the Bilge pumps';
}
function expertsFor(c: Combat, system: System) { return c.player.crew.filter(p => p.trait === SPECIALIST[system]?.trait); }
/** The able specialist easiest to get back on station. */
function awayExpert(c: Combat, system: System): Pirate {
  const able = expertsFor(c, system).filter(p => p.health > 0), index = SYSTEM_ROOM[system];
  return able.find(p => atHome(p) && (p.travel > 0 ? p.destination : p.room) === index) ?? able.find(atHome) ?? able[0];
}
function problemText(c: Combat, system: System, kind: SystemProblem): string {
  const room = c.player.rooms[SYSTEM_ROOM[system]], boarder = boarderIn(c, SYSTEM_ROOM[system]);
  switch (kind) {
    case 'captured': return boarder ? `captured by ${boarder.name}` : 'captured';
    case 'unpowered': return 'no power';
    case 'damaged': return `room damaged to ${Math.round(room.health)}%`;
    case 'flooded': return `room ${Math.round(room.water * 100)}% flooded`;
    case 'specialist-away': return `${awayExpert(c, system).name} not at this post`;
    case 'specialist-down': return `${expertsFor(c, system)[0].name} is down`;
  }
}
/** An action the captain can take now, or what is already being done about it; null if neither exists. */
function problemFix(c: Combat, system: System, kind: SystemProblem): string | null {
  const room = c.player.rooms[SYSTEM_ROOM[system]];
  switch (kind) {
    case 'captured': return crewFix(c, system, 'fighting there', 'win it back');
    case 'unpowered': return Object.values(c.player.power).reduce((a, b) => a + b, 0) < 6 ? 'tap + to power it' : 'tap − on another system, then + here';
    case 'damaged': return room.fire > 0 ? crewFix(c, system, 'fighting the fire', 'put out the fire') : room.breach > 0 ? crewFix(c, system, 'sealing the breach', 'seal the breach') : crewFix(c, system, 'repairing it', 'repair it');
    case 'flooded': return (room.breach > 0 ? crewFix(c, system, room.fire > 0 ? 'fighting the fire' : 'sealing the breach', 'seal the breach') : null) ?? drainFix(c);
    case 'specialist-away': {
      const p = awayExpert(c, system), index = SYSTEM_ROOM[system], gain = `+${Math.round((SPECIALIST[system]!.boost - 1) * 100)}%`;
      if (p.shipId === 'enemy') return recall(p);
      if (p.transit?.phase === 'crossing') return null;
      if (p.travel > 0 && p.destination === index) return `${p.name} is on the way`;
      if (p.room === index && stationary(p)) return `${p.name} is fighting there`;
      return `send ${p.name} there for ${gain}`;
    }
    case 'specialist-down': return null;
  }
}

function headline(c: Combat, system: System, { output, value }: Readout): string {
  const name = ROOM_NAMES[SYSTEM_ROOM[system]], off = output.amount <= 0;
  switch (system) {
    case 'cannons': return off ? `${name}: not loading` : `${name}: ${value} reload`;
    case 'ward': return `${name} ${Math.floor(c.player.ward)}/${c.modifiers.wardCapacity}: ${off ? 'not recharging' : `${effective(system, output.amount)}${output.wait > 0 ? ` ${value}` : ''}`}`;
    case 'sails': return `${name}: ${off ? '0%' : value} dodge`;
    case 'pumps': return off ? `${name}: not draining` : `${name}: drain ${value} in every room`;
  }
}
const TIPS: Record<System, string> = {
  cannons: '', ward: ' Recharges after 5s without a hit; more power is faster.',
  sails: ' Each power adds 5% to dodge a broadside.', pumps: ' More power drains faster; water slows crew and harms rooms.',
};
/** The command line's answer to a tap: value, largest problem, a fix, then anything else in the way. */
export function systemInfo(c: Combat, system: System): string {
  const readout = systemReadout(c, system), { problems, specialist } = readout.output;
  const text = (m: SystemModifier) => problemText(c, system, m.kind);
  const fixes = problems.map(m => problemFix(c, system, m.kind)), at = fixes.findIndex(Boolean), shown = at < 0 ? problems.length : at + 1;
  const boost = specialist ? ` · ${specialist.name} +${Math.round((SPECIALIST[system]!.boost - 1) * 100)}%` : '';
  const aim = system === 'cannons' ? ` Tap an enemy room to aim (now ${ROOM_NAMES[c.target]}).` : '';
  if (!problems.length) return `${headline(c, system, readout)}${boost}.${TIPS[system]}${aim}`;
  // An empty post is not news while boarders hold the room.
  const rest = problems.slice(shown).filter(m => problems[0].kind !== 'captured' || !m.kind.startsWith('specialist')).map(text);
  return `${headline(c, system, readout)} · ${problems.slice(0, shown).map(text).join(' · ')}${at < 0 ? '' : ` → ${fixes[at]}`}.${rest.length ? ` Also: ${rest.join(', ')}.` : ''}${aim}`;
}
/** Accessible name of the rail button: the same value and cause, then what a tap does. */
export function systemLabel(c: Combat, system: System): string {
  const readout = systemReadout(c, system), worst = readout.output.problems[0];
  return `${headline(c, system, readout)}${worst ? `, ${problemText(c, system, worst.kind)}` : ''}. ${system === 'cannons' ? 'Aim cannons: select, then tap an enemy room' : 'Explain'}`;
}

// ---- Quarters, the sick bay (#50) ---------------------------------------------------
const STOPPED: Record<SickBayStop, string> = { captured: 'captured', fire: 'on fire', flooded: 'flooded' };
const perSecond = (rate: number) => `+${trim(rate, 1)}/s`;
/** What Quarters does, for the captain inspecting it on either ship. */
export function sickBayInfo(c: Combat, ship: ShipId): string {
  if (ship === 'enemy') return 'Enemy crew do not heal here.';
  const stop = sickBayStop(c);
  return stop ? `Nobody heals here while it is ${STOPPED[stop]}.` : `Hurt crew standing here heal ${perSecond(SICK_BAY.rate)}. Fighting, fire, deep water or capture stops it.`;
}
/** "healing +3/s, full in 19s", or why a hurt pirate standing in Quarters is not healing; null for anyone else. */
export function healingText(c: Combat, p: Pirate): string | null {
  if (p.faction !== 'player' || p.shipId !== 'player' || p.room !== SICK_BAY.room || p.health <= 0 || p.health >= 100 || !stationary(p)) return null;
  const rate = healingRate(c, p), stop = sickBayStop(c);
  // Whole seconds, so the live region is not re-announced on every tick.
  return rate > 0 ? `healing ${perSecond(rate)}, full in ${Math.ceil((100 - p.health) / rate)}s` : stop ? `not healing: the room is ${STOPPED[stop]}` : 'not healing while fighting';
}
/**
 * A suggestion for a badly hurt pirate aboard the Wayward who is standing somewhere else, never an order. `able` is
 * false when Quarters could not heal them now. "Badly hurt" is the level the enemy crew's own symbol uses.
 */
export function sickBayAdvice(c: Combat, p: Pirate): { text: string; able: boolean } | null {
  if (c.result || p.health <= 0 || p.health >= UPKEEP.hurt || p.shipId !== 'player' || p.transit || !stationary(p) || p.room === SICK_BAY.room) return null;
  const stop = sickBayStop(c), room = ROOM_NAMES[p.room], hurt = `${p.name} is badly hurt (${Math.ceil(p.health)} health)`;
  if (stop) return { able: false, text: `${hurt} in ${room}, but Quarters cannot heal them while it is ${STOPPED[stop]}.` };
  const alone = engaged(c, p) && !c.player.crew.some(q => q !== p && q.health > 0 && q.shipId === 'player' && q.room === p.room && stationary(q));
  return { able: true, text: `${hurt} → tap Quarters to heal them, ${perSecond(SICK_BAY.rate * moraleRate(p))}.${alone ? ` That leaves ${room} undefended.` : ''}` };
}
