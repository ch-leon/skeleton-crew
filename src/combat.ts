import { BOARDING, allCrew, createBoarding, fall, occupants, engaged, stationary, stepBoarding, melee, updateCapture, finalizeBoarding, shipId, type Faction, type ShipId, type Transit, type BoardingState } from './boarding';
export { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, occupants } from './boarding';
import { beginCues, emitCue, sweepCues } from './cues';
import type { Job } from './enemy-crew';
import { AVOID, stand, walkTo } from './movement';
export type System = 'cannons' | 'ward' | 'sails' | 'pumps';
export type Trait = 'Gunner' | 'Mender' | 'Witch-touched' | 'None';
export const SYSTEMS: System[] = ['cannons', 'ward', 'sails', 'pumps'];
export const ROOM_NAMES = ['Cannons', 'Ward-witch', 'Sails', 'Bilge pumps', 'Cargo hold', 'Quarters'];
export interface Room { health: number; fire: number; water: number; breach: number }
export interface Pirate { id: string; faction: Faction; shipId: ShipId; transit: Transit | null; name: string; trait: Trait; room: number; destination: number; travel: number; morale: number; health: number;
  /** Rooms still to enter on this walk, in order (#46). Absent while standing still. */
  route?: number[];
  /** A station the captain gave them for this voyage (#45); absent means their `homeStation`. */
  post?: number;
  /** Enemy pirates aboard their own ship: what they last decided to do (#47). Absent means on duty at their post. */
  job?: Job }
export interface Ship { hull: number; maxHull: number; ward: number; charge: number; hitAgo: number; power: Record<System, number>; rooms: Room[]; crew: Pirate[] }
/** Structural snapshot seam: C derives these values; no equipment catalog logic lives here. */
export interface CombatModifiers { weapon: { damage: number; reload: number; roomMultiplier: number }; damageControlMultiplier: number; wardCapacity: number }
export const DEFAULT_COMBAT_MODIFIERS: CombatModifiers = { weapon: { damage: 10, reload: 16, roomMultiplier: 2 }, damageControlMultiplier: 1, wardCapacity: 12 };
export interface Combat { boarding: BoardingState; modifiers: CombatModifiers; player: Ship; enemy: Ship; paused: boolean; elapsed: number; target: number; ghost: boolean; result: 'win' | 'lose' | null; events: string[]; effects: Effect[]; rng: () => number; spreadClock: number;
  /** Player room the enemy's loading broadside is aimed at; null until the warning window opens. */
  incoming: number | null }
export interface Effect { fromEnemy: boolean; room: number; kind: 'hit' | 'ward' | 'dodge'; life: number }
/** The enemy commits to a room for the last `warning` seconds of a full-rate reload (#43). */
export const BROADSIDE = { warning: 4, reload: 19, bossReload: 16.5, hazardChance: .3, braceMultiplier: .5 } as const;
export const enemyReload = (c: Combat) => c.ghost ? BROADSIDE.bossReload : BROADSIDE.reload;
/** Enemy charge at which the target is chosen. A damaged gun loads slower, so its warning lasts longer than 4 s, never shorter. */
export const aimThreshold = (c: Combat) => 1 - BROADSIDE.warning / enemyReload(c);
export const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));
export function seeded(seed: number) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
/** Stable home stations for the original crew and for enemy crews; recruits start in Quarters. */
export const HOME_STATIONS: Readonly<Record<string, number>> = { rook: 0, nell: 3, vesper: 1, 'enemy-0': 4, 'enemy-1': 0, 'enemy-2': 1 };
export const RECRUIT_STATION = 5;
export function homeStation(p: Pick<Pirate, 'id'>): number { return HOME_STATIONS[p.id] ?? RECRUIT_STATION; }
/** Where a pirate belongs: the post the captain gave them, or their home station. */
export function postOf(p: Pick<Pirate, 'id' | 'post'>): number { return p.post ?? homeStation(p); }
export const DEFAULT_POWER: Readonly<Record<System, number>> = { cannons: 2, ward: 2, sails: 1, pumps: 1 };
export function legalPower(power: unknown): power is Record<System, number> {
  if (!power || typeof power !== 'object') return false;
  const values = SYSTEMS.map(s => (power as Record<string, unknown>)[s]);
  return values.every(v => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 3) && (values as number[]).reduce((a, b) => a + b, 0) <= 6;
}
export function makeShip(hull = 180, withCrew = true): Ship {
  return { hull, maxHull: hull, ward: 12, charge: 0, hitAgo: 9, power: { ...DEFAULT_POWER }, rooms: Array.from({ length: 6 }, () => ({ health: 100, fire: 0, water: 0, breach: 0 })), crew: withCrew ? [
    { id: 'rook', faction: 'player', shipId: 'player', transit: null, name: 'Rook', trait: 'Gunner', room: 0, destination: 0, travel: 0, morale: 75, health: 100 },
    { id: 'nell', faction: 'player', shipId: 'player', transit: null, name: 'Nell', trait: 'Mender', room: 3, destination: 3, travel: 0, morale: 75, health: 100 },
    { id: 'vesper', faction: 'player', shipId: 'player', transit: null, name: 'Vesper', trait: 'Witch-touched', room: 1, destination: 1, travel: 0, morale: 75, health: 100 },
  ] : [] };
}
export function createCombat(player: Ship, ghost = false, rng = Math.random, modifiers: CombatModifiers = DEFAULT_COMBAT_MODIFIERS): Combat {
  const enemy = makeShip(ghost ? 170 : 130, false);
  enemy.crew = Array.from({ length: ghost ? BOARDING.bossDefenders : BOARDING.defenders }, (_, i): Pirate => {
    const id = `enemy-${i}`, room = homeStation({ id });
    return { id, faction: 'enemy', shipId: 'enemy', transit: null, name: ['Brine', 'Keel', 'Wraith'][i], trait: 'None', room, destination: room, travel: 0, morale: BOARDING.defenderMorale, health: BOARDING.defenderHealth };
  });
  enemy.power = { cannons: 2, ward: 1, sails: ghost ? 1 : 0, pumps: 1 };
  player.rooms = makeShip().rooms; player.ward = modifiers.wardCapacity; player.charge = 0; player.hitAgo = 9;
  // Each battle opens with every owned pirate back at its post: the home station (#13), or a room given in Crew orders (#45). The
  // end-of-battle rescue still lands everyone in Cargo hold; this runs once, on entry.
  for (const p of player.crew) { p.room = postOf(p); stand(p); p.shipId = 'player'; p.faction = 'player'; p.transit = null; }
  if (!legalPower(player.power)) player.power = { ...DEFAULT_POWER };
  const c: Combat = { boarding: createBoarding(), modifiers: { ...modifiers, weapon: { ...modifiers.weapon } }, player, enemy, paused: true, elapsed: 0, target: 0, ghost, result: null, events: ['All hands to stations. Choose a target, then resume.'], effects: [], rng, spreadClock: 0, incoming: null };
  beginCues(c);
  return c;
}
export function allocate(ship: Ship, system: System, delta: number): boolean {
  const next = ship.power[system] + delta;
  if (next < 0 || next > 3 || Object.values(ship.power).reduce((a, b) => a + b, 0) + delta > 6) return false;
  ship.power[system] = next; return true;
}
export function moraleRate(p: Pirate) { return p.morale < 35 ? 0.6 : 1; }
/** Health per second a pirate recovers anywhere safe and unengaged. */
export const REST_RATE = .15;
/**
 * Quarters is the Wayward's sick bay (#50). `rate` is health per second for each hurt pirate resting there,
 * kept below the 5 per second of one attacker (`BOARDING.melee`). Enemy crews have none: see `healingRate`.
 */
export const SICK_BAY = { room: 5, rate: 3 } as const;
export type SickBayStop = 'captured' | 'fire' | 'flooded';
/** Why the sick bay heals nobody at the moment, or null while it works. Any fire counts, and water deep enough to harm a room. */
export function sickBayStop(c: Combat): SickBayStop | null {
  const r = c.player.rooms[SICK_BAY.room];
  return c.boarding.capture.player[SICK_BAY.room].captured ? 'captured' : r.fire > 0 ? 'fire' : r.water > AVOID.water ? 'flooded' : null;
}
/**
 * Health per second this pirate gets from the sick bay now; 0 when it does nothing for them. The one source for
 * the simulation and everything on screen. Only the captain's own crew, aboard, conscious, hurt, standing still
 * and not in a fight. Low spirits slow it like everything else they do; a crowd does not.
 */
export function healingRate(c: Combat, p: Pirate, fighting?: Set<Pirate>): number {
  const resting = p.faction === 'player' && p.shipId === 'player' && p.room === SICK_BAY.room && p.health > 0 && p.health < 100
    && stationary(p) && !(fighting ? fighting.has(p) : engaged(c, p));
  return resting && !sickBayStop(c) ? SICK_BAY.rate * moraleRate(p) : 0;
}
export function moveCrew(ship: Ship, index: number, room: number) {
  const p = ship.crew[index];
  if (!p || p.health <= 0 || p.shipId !== p.faction || p.transit || !Number.isInteger(room) || room < 0 || room >= 6) return;
  walkTo(ship.rooms, p, room);
}
export function efficiency(ship: Ship, index: number) { const r = ship.rooms[index]; return Math.max(.3, r.health / 100 * (1 - r.water * .65)); }
export const SYSTEM_ROOM: Readonly<Record<System, number>> = { cannons: 0, ward: 1, sails: 2, pumps: 3 };
/** The trait that speeds a system up when its owner is on station; Sails and Bilge pumps have none. */
export const SPECIALIST: Readonly<Partial<Record<System, { trait: Trait; boost: number }>>> = { cannons: { trait: 'Gunner', boost: 1.25 }, ward: { trait: 'Witch-touched', boost: 1.5 } };
/** Seconds without a hit before the ward recharges. */
export const WARD_DELAY = 5;
export type SystemProblem = 'captured' | 'unpowered' | 'damaged' | 'flooded' | 'specialist-away' | 'specialist-down';
/** `loss` is the share of output this problem alone takes away, 0-1. */
export interface SystemModifier { kind: SystemProblem; loss: number }
export interface SystemOutput {
  /**
   * What the system really does in `dt` seconds. Cannons: share of a reload. Ward: ward points. Pumps:
   * water share drained from each room. Sails: dodge chance per shot, which does not depend on `dt`.
   */
  amount: number;
  /** Ward only: seconds until recharging resumes after a hit. `amount` applies from then on. */
  wait: number;
  /** The specialist speeding it up now, if any. */
  specialist: Pirate | null;
  /** What holds it back, largest first. A specialist who is down comes last: nothing in battle fixes that. */
  problems: SystemModifier[];
}
/** Losses that would read as "100% condition" or "0% flooded" are not worth naming. */
const NOTICEABLE = .005;
/**
 * The one source of a system's effective output (#44). `step` and `impact` apply this number and the rail
 * and explanations show it, so they cannot disagree. The order of the arithmetic is deliberate: regrouping
 * it changes the last bits and, over a battle, the tick a shot fires on.
 */
export function systemOutput(c: Combat, ship: Ship, system: System, dt = 1, fighting?: Set<Pirate>): SystemOutput {
  const id = shipId(c, ship), index = SYSTEM_ROOM[system], room = ship.rooms[index], power = ship.power[system], expert = SPECIALIST[system];
  const captured = c.boarding.capture[id][index].captured, condition = captured ? 0 : efficiency(ship, index);
  const experts = expert ? ship.crew.filter(p => p.trait === expert.trait) : [];
  const specialist = experts.find(p => p.shipId === id && p.room === index && p.health > 0 && stationary(p) && !(fighting ? fighting.has(p) : engaged(c, p))) ?? null;
  const boost = expert && specialist ? expert.boost : 1;
  const amount = system === 'cannons' ? dt / (id === 'enemy' ? enemyReload(c) : c.modifiers.weapon.reload) * power / 2 * condition * boost
    : system === 'ward' ? .18 * power * condition * boost * dt
    : system === 'sails' ? power * .05 * condition
    : power * .035 * condition * dt;
  const problems: SystemModifier[] = [];
  if (captured) problems.push({ kind: 'captured', loss: 1 });
  if (power <= 0) problems.push({ kind: 'unpowered', loss: 1 });
  const damage = 1 - room.health / 100, flood = room.water * .65;
  if (damage >= NOTICEABLE) problems.push({ kind: 'damaged', loss: damage });
  if (flood >= NOTICEABLE) problems.push({ kind: 'flooded', loss: flood });
  if (expert && !specialist && experts.length) {
    problems.push({ kind: experts.some(p => p.health > 0) ? 'specialist-away' : 'specialist-down', loss: 1 - 1 / expert.boost });
  }
  const last = (m: SystemModifier) => Number(m.kind === 'specialist-down');
  if (problems.length > 1) problems.sort((a, b) => last(a) - last(b) || b.loss - a.loss);
  return { amount, wait: system === 'ward' ? Math.max(0, WARD_DELAY - ship.hitAgo) : 0, specialist, problems };
}
/** The home pirate bracing one of the player's rooms: conscious, standing still and not in a fight. */
export function bracingPirate(c: Combat, room: number): Pirate | null {
  return occupants(c, 'player', room).find(p => p.faction === 'player' && p.health > 0 && stationary(p) && !engaged(c, p)) ?? null;
}
export interface Broadside { room: number; seconds: number; held: boolean; bracer: Pirate | null }
/** The enemy's committed shot, or null. `held` means the guns are stalled, so the shot waits; `seconds` is then Infinity. */
export function incomingBroadside(c: Combat): Broadside | null {
  const room = c.incoming ?? null;
  if (c.result || room === null) return null;
  const rate = systemOutput(c, c.enemy, 'cannons').amount;
  return { room, seconds: rate > 0 ? (1 - c.enemy.charge) / rate : Infinity, held: rate <= 0, bracer: bracingPirate(c, room) };
}
export function impact(c: Combat, defender: Ship, roomIndex: number, damage: number, fromEnemy: boolean, roomMultiplier = 2) {
  let kind: Effect['kind'] = 'hit', bracer: Pirate | null = null;
  const ship = shipId(c, defender), attacker = ship === 'player' ? 'enemy' : 'player';
  emitCue(c, { kind: 'cannon', ship: attacker, room: roomIndex });
  if (c.rng() < systemOutput(c, defender, 'sails').amount) { kind = 'dodge'; emitCue(c, { kind: 'dodge', ship, room: roomIndex }); }
  else {
    defender.hitAgo = 0;
    const wardBefore = defender.ward;
    const absorbed = Math.min(defender.ward, damage); defender.ward -= absorbed; damage -= absorbed;
    if (absorbed > 0) emitCue(c, { kind: 'ward-hit', ship, room: roomIndex, amount: absorbed });
    if (wardBefore > 0 && defender.ward <= 0) emitCue(c, { kind: 'ward-break', ship, room: roomIndex });
    if (damage > 0) emitCue(c, { kind: 'impact', ship, room: roomIndex, amount: damage });
    if (damage <= 0) kind = 'ward';
    if (damage > 0) {
      const r = defender.rooms[roomIndex];
      defender.hull = Math.max(0, defender.hull - damage);
      r.health = Math.max(0, r.health - damage * roomMultiplier);
      // Bracing changes the odds, never the number of rolls, so matched seeds stay comparable.
      if (ship === 'player') bracer = bracingPirate(c, roomIndex);
      const chance = BROADSIDE.hazardChance * (bracer ? BROADSIDE.braceMultiplier : 1);
      if (c.rng() < chance) r.fire = clamp(r.fire + .35);
      if (roomIndex >= 3 && c.rng() < chance) r.breach = clamp(r.breach + .4);
      for (const p of occupants(c, shipId(c, defender), roomIndex)) p.morale = Math.max(0, p.morale - 3);
    }
  }
  c.effects.push({ fromEnemy, room: roomIndex, kind, life: 1.1 });
  const side = fromEnemy ? 'Our' : 'Enemy';
  c.events.push(kind === 'dodge' ? `${side} ship evaded a broadside.` : kind === 'ward' ? `${side} ward caught the cannonball.` : `${side} ${ROOM_NAMES[roomIndex].toLowerCase()} hit!${bracer ? ` ${bracer.name} braced it.` : ''}`);
  c.events = c.events.slice(-24);
}
function systems(c: Combat, ship: Ship, dt: number, enemy: boolean, fighting: Set<Pirate>) {
  ship.hitAgo += dt;
  const ward = systemOutput(c, ship, 'ward', dt, fighting);
  if (ward.wait <= 0 && ward.amount > 0) ship.ward = Math.min(enemy ? 12 : c.modifiers.wardCapacity, ship.ward + ward.amount);
  ship.charge = Math.min(1, ship.charge + systemOutput(c, ship, 'cannons', dt, fighting).amount);
  for (let i = 0; i < 6; i++) {
    const r = ship.rooms[i];
    r.water = clamp(r.water + (r.breach * .10 - systemOutput(c, ship, 'pumps').amount) * dt);
    if (r.fire > 0) {
      r.fire = clamp(r.fire + .008 * dt - r.water * .03 * dt);
      r.health = Math.max(0, r.health - r.fire * .9 * dt);
      ship.hull = Math.max(0, ship.hull - r.fire * .045 * dt);
    }
    if (r.water > .4) r.health = Math.max(0, r.health - r.water * .35 * dt);
    if (r.water > .85) ship.hull = Math.max(0, ship.hull - .08 * dt);
    if (enemy && occupants(c, 'enemy', i).length === 0 && !c.boarding.capture.enemy[i].captured) { r.fire = Math.max(0, r.fire - .012 * dt); r.breach = Math.max(0, r.breach - .008 * dt); r.health = Math.min(100, r.health + .45 * dt); }
  }
}
function crewWork(c: Combat, dt: number, fightingCrew: Set<Pirate>) {
  for (const p of [...c.player.crew, ...c.enemy.crew]) {
    if (p.health <= 0 || p.transit?.phase === 'crossing') continue;
    const r = c[p.shipId].rooms[p.room];
    const fighting = fightingCrew.has(p);
    const rate = moraleRate(p) * (1 - r.water * .55);
    if (stationary(p) && !fighting && p.shipId === p.faction) {
      const repair = dt * rate * (p.trait === 'Mender' ? 1.8 : 1) * (p.faction === 'player' ? c.modifiers.damageControlMultiplier : 1);
      if (r.fire > 0) r.fire = Math.max(0, r.fire - .20 * repair);
      else if (r.breach > 0) r.breach = Math.max(0, r.breach - .12 * repair);
      else r.health = Math.min(100, r.health + 3 * repair);
    }
    const healthRate = r.fire > .05 ? -r.fire * 2.5 : r.water > .7 ? -.3 : fighting ? 0 : healingRate(c, p, fightingCrew) || REST_RATE;
    p.health = clamp(p.health + healthRate * dt, 0, 100);
    p.morale = clamp(p.morale - (r.fire > .1 || r.water > .6 ? .25 : 0) * dt, 0, 100);
    if (p.health <= 0) fall(c, p);
  }
}
function settle(c: Combat) {
  if (c.player.hull <= 0) c.result = 'lose';
  else if (c.enemy.hull <= 0) c.result = 'win';
  if (c.result) { c.paused = true; c.incoming = null; if (c.result === 'win') finalizeBoarding(c); }
}
export function step(c: Combat, dt: number) {
  if (c.paused || c.result || dt <= 0) return;
  settle(c); if (c.result) { sweepCues(c); return; }
  c.elapsed += dt;
  stepBoarding(c, dt);
  const fighting = new Set(allCrew(c).filter(p => p.health > 0 && p.transit?.phase !== 'crossing' && engaged(c, p)));
  melee(c, dt);
  crewWork(c, dt, fighting);
  updateCapture(c, dt);
  systems(c, c.player, dt, false, fighting);
  systems(c, c.enemy, dt, true, fighting);
  c.spreadClock += dt;
  if (c.spreadClock >= 4) {
    c.spreadClock -= 4;
    for (const ship of [c.player, c.enemy]) {
      const fires = ship.rooms.map(r => r.fire);
      fires.forEach((fire, i) => {
        if (fire > .45 && c.rng() < fire * .25) {
          const adjacent = [i - 3, i + 3, ...(i % 3 > 0 ? [i - 1] : []), ...(i % 3 < 2 ? [i + 1] : [])].filter(n => n >= 0 && n < 6);
          const to = adjacent[Math.floor(c.rng() * adjacent.length)];
          ship.rooms[to].fire = clamp(ship.rooms[to].fire + .18);
        }
      });
    }
  }
  if (c.player.charge >= 1 && systemOutput(c, c.player, 'cannons').amount > 0) { c.player.charge = 0; impact(c, c.enemy, c.target, c.modifiers.weapon.damage, false, c.modifiers.weapon.roomMultiplier); }
  // The enemy commits to a room once, late in the reload. Stalled guns hold both the charge and the
  // target; ward, dodge and bracing are all decided when the shot lands.
  if (systemOutput(c, c.enemy, 'cannons').amount > 0) {
    if ((c.incoming ?? null) === null && c.enemy.charge >= aimThreshold(c)) c.incoming = Math.floor(c.rng() * 6);
    if (c.enemy.charge >= 1) { const room = c.incoming!; c.enemy.charge = 0; c.incoming = null; impact(c, c.player, room, c.ghost ? 10 : 8, true); }
  }
  c.effects = c.effects.filter(e => (e.life -= dt) > 0);
  // Losing takes precedence for simultaneous sinking; defeat freezes the final snapshot.
  settle(c);
  c.events = c.events.slice(-24);
  sweepCues(c);
}
