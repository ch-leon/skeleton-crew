/**
 * Walking about a ship, one adjacent room at a time (#46). Every order (a move, staging for a hook, falling
 * back to retreat, the enemy's own decisions) goes through `walkTo` and every tick through `walk`.
 *
 * `Pirate.room` is always the room they are really in, so its fire, water and fights reach them there. A step
 * takes `STEP_SECONDS` and ends in the next room; `Pirate.travel` is the walking time left for the whole trip.
 * The route is chosen when the order is given and does not change by itself.
 */
import type { Pirate, Room } from './combat';

/** Walking time between two adjacent rooms at full speed. */
export const STEP_SECONDS = 1.2;
/** What makes a room worth walking around: fire that burns crew, and water deep enough to harm the room. */
export const AVOID = { fire: .05, water: .4 } as const;
const EPSILON = 1e-8;
const column = (room: number) => room % 3, deck = (room: number) => Math.floor(room / 3);

export const roomDistance = (a: number, b: number) => Math.abs(column(a) - column(b)) + Math.abs(deck(a) - deck(b));
export const walking = (p: Pirate) => p.travel > 0 && p.room !== p.destination;

/** Roughly the health a second in this room costs, and for water the time lost as well. */
const danger = (r: Room) => (r.fire > AVOID.fire ? r.fire * 2.5 : 0) + (r.water > AVOID.water ? r.water : 0);

/**
 * The rooms to enter, in order, ending at `to`. All shortest routes compete; the least fire and deep water on
 * the way wins. Then a step already begun `towards` a room is kept, and last comes the fixed order: along the
 * deck first, changing deck as late as possible.
 */
export function planRoute(rooms: readonly Room[], from: number, to: number, towards?: number): number[] {
  const across = Math.abs(column(to) - column(from)), side = Math.sign(column(to) - column(from));
  const climb = 3 * Math.sign(deck(to) - deck(from));
  let best: number[] = [], bestDanger = Infinity;
  for (let climbAfter = across; climbAfter >= 0; climbAfter--) {
    const route: number[] = [];
    let at = from;
    for (let i = 0; i <= across; i++) {
      if (i === climbAfter && climb) route.push(at += climb);
      if (i < across) route.push(at += side);
    }
    const cost = route.slice(0, -1).reduce((sum, room) => sum + danger(rooms[room]), 0);
    const tied = Math.abs(cost - bestDanger) <= EPSILON;
    if (tied ? route[0] === towards && best[0] !== towards : cost < bestDanger) { best = route; bestDanger = cost; }
    if (!climb) break; // One deck, one shortest route.
  }
  return best;
}

export interface Trip { room: number; route: number[];
  /** Walking time left in the current step. */
  step: number }
/**
 * Where a walker is and what is left of the trip. A state recorded before routes existed holds only an origin,
 * a destination and the time left; it gets the usual route and the room that much walking has reached.
 */
export function tripOf(rooms: readonly Room[], p: Pirate): Trip {
  let room = p.room;
  const known = p.route?.length && p.route.at(-1) === p.destination && !p.route.includes(room)
    && p.route.every((next, i) => roomDistance(i ? p.route![i - 1] : room, next) === 1);
  const route = known ? [...p.route!] : planRoute(rooms, room, p.destination);
  while (route.length && p.travel <= STEP_SECONDS * (route.length - 1) + EPSILON) room = route.shift()!;
  return { room, route, step: Math.max(0, p.travel - STEP_SECONDS * Math.max(0, route.length - 1)) };
}

/** Stops a pirate in the room they are in. */
export function stand(p: Pirate) { p.destination = p.room; p.travel = 0; delete p.route; }

/**
 * Orders a walk from the current room. Rooms already passed stay passed. A step already begun counts only if
 * the new route takes it too; otherwise it starts again, so no string of orders beats going there directly.
 */
export function walkTo(rooms: readonly Room[], p: Pirate, to: number) {
  if (p.room === to) { stand(p); return; }
  const trip = walking(p) ? tripOf(rooms, p) : null;
  if (trip) p.room = trip.room;
  if (p.room === to) { stand(p); return; }
  const route = planRoute(rooms, p.room, to, trip?.route[0]);
  p.travel = trip && trip.route[0] === route[0] ? p.travel + STEP_SECONDS * (route.length - trip.route.length) : STEP_SECONDS * route.length;
  p.destination = to; p.route = route;
}

/** Share of full walking speed: low spirits and flood water both slow a pirate. */
export const walkRate = (p: Pirate, room: Room) => (p.morale < 35 ? .6 : 1) * (1 - room.water * .55);

/** One tick of walking. The room being left sets the pace. */
export function walk(rooms: readonly Room[], p: Pirate, dt: number) {
  const settle = () => { const trip = tripOf(rooms, p); p.room = trip.room; p.route = trip.route; };
  settle();
  p.travel = Math.max(0, p.travel - dt * walkRate(p, rooms[p.room]));
  if (p.travel < EPSILON) { p.travel = 0; p.room = p.destination; stand(p); } else settle();
}

/** Real seconds until arrival if conditions along the route stay as they are. */
export function arrivalSeconds(rooms: readonly Room[], p: Pirate): number {
  if (p.travel <= 0) return 0;
  const { room, route, step } = tripOf(rooms, p);
  return route.reduce((sum, _, i) => sum + (i ? STEP_SECONDS : step) / walkRate(p, rooms[i ? route[i - 1] : room]), 0);
}
