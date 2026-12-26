import { drawEnemyBadge, drawHealSymbol, drawJobSymbol, drawMark, pirateMark, type MarkShape } from './identity';
import { allCrew, BOARDING, engaged, type ShipId } from './boarding';
import { drawPirateArt } from './battle-art';
import { clamp, healingRate, type Combat, type Pirate } from './combat';
import { jobOf } from './enemy-crew';
import { STEP_SECONDS, tripOf, walking, type Trip } from './movement';
import type { Box } from './render';

export const colors = ['#e9bb70', '#8fe6bd', '#82bbcf', '#cf9ce0', '#eaa89b'];
const enemyColor = '#ed9180';
const soloPosition = [.68, .35, .5, .34, .5, .5];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const roomIndex = (ship: ShipId, index: number) => (ship === 'enemy' ? 6 : 0) + index;

export function crewColor(c: Combat, p: Pirate) {
  return p.faction === 'enemy' ? enemyColor : colors[Math.max(0, c.player.crew.indexOf(p)) % colors.length];
}

// Reserve space for the selected pirate and for a representative of either faction.
function visibleCrew(crew: Pirate[], selected?: Pirate) {
  if (crew.length <= 3) return crew;
  const liveFirst = [...crew].sort((a, b) => Number(b.health > 0) - Number(a.health > 0));
  const priority = new Set<Pirate>();
  if (selected && crew.includes(selected)) priority.add(selected);
  for (const faction of ['player', 'enemy'] as const) {
    const representative = liveFirst.find(p => p.faction === faction);
    if (representative) priority.add(representative);
  }
  for (const p of liveFirst) {
    if (priority.size === 3) break;
    priority.add(p);
  }
  return crew.filter(p => priority.has(p));
}

interface Point { x: number; y: number }
/** The step being drawn. `left` is the time until `target`; `backBy` is set instead of a step once they are told to stop. */
interface Walk { ship: ShipId; room: number; next: number; left: number; backBy?: number; position: Point; target: Point; faceLeft: boolean }
const walksByBattle = new WeakMap<Combat, Map<Pirate, Walk>>();

/**
 * Slides a pirate towards the next room in step with the simulation. Every frame covers the elapsed share of
 * what is left, along the deck and then up or down, so a new order or a changed line-up never makes them jump.
 * Positions are in room units: resizing the canvas only changes their projection.
 */
function walkPose(paths: Map<Pirate, Walk>, p: Pirate, trip: Trip, station: Point, ahead: Point, time: number, ladder?: number) {
  const moving = walking(p), { room } = trip, next = moving ? trip.route[0] : room, target = moving ? ahead : station;
  let path = paths.get(p);
  const same = path && path.room === room && (moving ? path.backBy === undefined && path.next === next && trip.step <= path.left + 1e-8 : path.backBy !== undefined);
  if (!path || !same) {
    // Walk on from the end of the last step, or from wherever a new order caught them.
    const position = path?.room === room ? path.position : path?.next === room ? path.target : station;
    const back = clamp((Math.abs(target.x - position.x) + Math.abs(target.y - position.y)) * STEP_SECONDS, .1, STEP_SECONDS);
    path = { ship: p.shipId, room, next, left: moving ? STEP_SECONDS : back, backBy: moving ? undefined : time + back, position, target, faceLeft: path?.faceLeft ?? p.faction === 'enemy' };
    paths.set(p, path);
  }
  const left = path.backBy === undefined ? trip.step : Math.max(0, path.backBy - time), { position } = path;
  // In a cutaway the ladder is fixed in the hull. Walk up to it, climb, then step off
  // to the station, all in the same simulation step. A changed order can reverse the climb.
  const decks = Math.abs(target.y - position.y);
  const via = decks && ladder !== undefined ? room % 3 + ladder : target.x;
  const approach = Math.abs(via - position.x), exit = Math.abs(target.x - via);
  const distance = (approach + decks + exit) * (path.left > 0 ? clamp(1 - left / path.left) : 1);
  const x = distance > approach + decks && exit
    ? mix(via, target.x, clamp((distance - approach - decks) / exit))
    : approach ? mix(position.x, via, clamp(distance / approach)) : via;
  if (Math.abs(x - position.x) > .0001) path.faceLeft = x < position.x;
  path.position = { x, y: decks ? mix(position.y, target.y, clamp((distance - approach) / decks)) : target.y };
  path.target = target; path.left = left;
  return path;
}

export interface Actor extends Point {
  pirate: Pirate;
  height: number;
  faceLeft: boolean;
  action: 'idle' | 'repair' | 'fight' | 'walk' | 'cross';
}

function drawRope(ctx: CanvasRenderingContext2D, from: Point, to: Point, sag: number, color: string) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.quadraticCurveTo((from.x + to.x) / 2, (from.y + to.y) / 2 + sag * 2, to.x, to.y);
  ctx.lineWidth = 3.5; ctx.strokeStyle = '#192629'; ctx.stroke();
  ctx.lineWidth = 1.8; ctx.strokeStyle = color; ctx.stroke();
  ctx.setLineDash([2, 5]); ctx.lineWidth = 1; ctx.strokeStyle = '#f2d396'; ctx.stroke();
  ctx.restore();
}

export interface CrewArt {
  // Optional custom rig for the isolated Ink battle.
  place(actor: Actor): void;
  draw(c: CanvasRenderingContext2D, actor: Actor, x: number, y: number, h: number): void;
}
function drawActor(ctx: CanvasRenderingContext2D, c: Combat, actor: Actor, selected: boolean, time: number, badges: (() => void)[], mark?: MarkShape, art?: CrewArt) {
  const { pirate: p, action, faceLeft } = actor;
  const color = crewColor(c, p);
  const phase = time * 8 + c[p.faction].crew.indexOf(p) * 1.7;
  const beat = p.health > 0 ? Math.sin(phase) : 0;
  const direction = faceLeft ? -1 : 1;
  const x = Math.round(actor.x + (action === 'fight' ? direction * Math.max(0, beat) * 2 : 0));
  const feetY = Math.round(actor.y - (action === 'walk' ? Math.abs(beat) * 1.3 : 0));
  const breathing = action === 'idle' && p.health > 0 && time > 0 && Math.sin(phase * .24) > .76;
  const dip = action === 'repair' ? Math.max(0, beat) * 2 : Number(breathing);
  const height = Math.round(actor.height - dip);
  ctx.save();
  if (selected) {
    ctx.beginPath(); ctx.ellipse(x, feetY - 1, height * .50, 3, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#15212b'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.globalAlpha = p.health > 0 ? 1 : .43;
  if (art) art.draw(ctx, actor, x, feetY, height);
  else if (!drawPirateArt(ctx, p, x, feetY, height, faceLeft)) {
    ctx.save(); ctx.translate(x, feetY); ctx.scale(direction * height / 27, height / 27);
    ctx.fillStyle = color; ctx.fillRect(-5, -22, 11, 8); ctx.fillRect(-6, -14, 12, 11);
    ctx.fillStyle = '#152830'; ctx.fillRect(-7, -24, 14, 4); ctx.fillRect(1, -19, 4, 2);
    ctx.fillStyle = '#a4bab4'; ctx.fillRect(-5, -4, 3, 4); ctx.fillRect(2, -4, 3, 4);
    ctx.restore();
  }
  const badgeX = Math.round(x - direction * height * .32);
  const badgeSize = Math.min(20, Math.max(14, height * .5));
  badges.push(() => {
    ctx.save(); ctx.globalAlpha = p.health > 0 ? 1 : .43;
    if (p.faction === 'enemy') {
      drawEnemyBadge(ctx, badgeX, feetY - 5, 12, color);
      // Stacked on their badge, below the room name even on the shortest deck.
      const job = jobOf(p); if (job) drawJobSymbol(ctx, job.kind, badgeX, feetY - 11 - badgeSize / 2, badgeSize);
    }
    else if (mark) drawMark(ctx, pirateMark(p.name, mark), badgeX, feetY - 5, badgeSize, color);
    else { ctx.fillStyle = color; ctx.fillRect(badgeX - 1, feetY - 4, 3, 3); }
    if (healingRate(c, p) > 0) drawHealSymbol(ctx, badgeX, feetY - 11 - badgeSize / 2, badgeSize);
    ctx.restore();
  });
  if (action === 'repair' && beat > .55) {
    const handX = Math.round(x + direction * height * .42);
    ctx.fillStyle = c[p.shipId].rooms[p.room].fire > 0 ? '#94d8e1' : '#ffce79';
    ctx.fillRect(handX, feetY - height * .34, 3, 1);
    ctx.fillRect(handX + 3 * direction, feetY - height * .34 - 3, 1, 2);
  }
  ctx.restore();
  return { x, y: feetY - height / 2 };
}

/** The selected pirate's way ahead, along the floor they will walk: outlined dashes, a dot per room, a ring at the end. */
function drawRoute(ctx: CanvasRenderingContext2D, from: Point, stops: Point[], color: string) {
  const lift = 3; // Clear of the room's condition bar.
  const line = () => {
    let at = from; ctx.beginPath(); ctx.moveTo(at.x, at.y - lift);
    for (const stop of stops) { ctx.lineTo(stop.x, at.y - lift); ctx.lineTo(stop.x, stop.y - lift); at = stop; }
    ctx.stroke();
  };
  const end = stops[stops.length - 1];
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  ctx.strokeStyle = '#091b20'; ctx.lineWidth = 5; line();
  ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.setLineDash([6, 3]); line(); ctx.setLineDash([]);
  ctx.fillStyle = color;
  for (const stop of stops.slice(0, -1)) { ctx.beginPath(); ctx.arc(stop.x, stop.y - lift, 3, 0, Math.PI * 2); ctx.fill(); }
  ctx.beginPath(); ctx.arc(end.x, end.y - lift, 4.5, 0, Math.PI * 2); ctx.fillStyle = '#091b20'; ctx.fill();
  ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}

/**
 * Draw each pirate in one place. A walker slides between the room the simulation has them in and the next one;
 * with reduced motion they stand in the first until they are in the second.
 */
export function drawCrew(ctx: CanvasRenderingContext2D, c: Combat, boxes: Box[], selected: Pirate | undefined, time: number, marks?: ReadonlyMap<string, MarkShape>, reduced = false, art?: CrewArt) {
  const crew = allCrew(c);
  const paths = walksByBattle.get(c) ?? new Map<Pirate, Walk>();
  walksByBattle.set(c, paths);
  if (reduced) paths.clear();
  for (const [p, path] of paths) {
    const settled = !walking(p) && (p.health <= 0 || p.room !== path.room
      || (path.backBy !== undefined && c.elapsed >= path.backBy));
    if (settled || c.boarding.finalized || p.shipId !== path.ship || p.transit?.phase === 'crossing' || !crew.includes(p)) paths.delete(p);
  }
  const sliding = (p: Pirate) => !reduced && (walking(p) || paths.has(p));
  const rooms = boxes.map((box, location) => {
    const residents = crew.filter(p => roomIndex(p.shipId, p.room) === location
      && p.transit?.phase !== 'crossing' && !sliding(p));
    return { box, residents, shown: visibleCrew(residents, selected) };
  });
  const height = Math.min(art ? Infinity : 52, boxes[0].h - 17, boxes[0].h * .7);
  function deckPosition(ship: ShipId, index: number, p: Pirate): Point {
    const { box, residents, shown } = rooms[roomIndex(ship, index)];
    // Include an arriving pirate in the prospective lineup so a step ends at their actual station.
    const lineup = residents.includes(p) ? shown : visibleCrew(crew.filter(q => q === p || residents.includes(q)), selected);
    const slot = lineup.indexOf(p);
    const fraction = lineup.length > 1 && slot >= 0 ? (slot + .65) / (lineup.length + .3) : soloPosition[index];
    return { x: index % 3 + box.w * fraction / (box.w + 3), y: Math.floor(index / 3) };
  }
  /** Where a walk crosses its `i`th room: at the foot or head of the ladder if they change deck there. */
  function wayPoint(ship: ShipId, route: number[], i: number, p: Pirate): Point {
    const here = deckPosition(ship, route[i], p), climbs = i + 1 < route.length && route[i + 1] % 3 === route[i] % 3;
    if (!climbs) return here;
    const ladder = boxes[roomIndex(ship, route[i])].ladder;
    return { x: ladder === undefined ? deckPosition(ship, route[i + 1], p).x : route[i] % 3 + ladder, y: here.y };
  }
  function project(ship: ShipId, position: Point): Point {
    const first = boxes[roomIndex(ship, 0)];
    // First room is at the bow. Its neighbour determines the signed direction.
    const mirrored = boxes[roomIndex(ship, 1)].x < first.x;
    const x = first.x + (mirrored ? 1 - position.x : position.x) * (first.w + 3);
    const y = (first.feetY ?? first.y + first.h - 5) + position.y * (first.h + 3);
    return { x, y };
  }
  const actors: Actor[] = [];
  let route: { from: Point; stops: Point[] } | undefined;
  for (const p of crew) {
    let point = project(p.shipId, deckPosition(p.shipId, p.room, p));
    let faceLeft = p.faction === 'enemy';
    let action: Actor['action'] = 'idle';
    const transit = p.transit;
    if (transit?.phase === 'crossing') {
      const origin = project(transit.originShip, deckPosition(transit.originShip, transit.originRoom, p));
      const to = project(transit.destinationShip, deckPosition(transit.destinationShip, transit.destinationRoom, p));
      const progress = reduced ? .5 : clamp(1 - transit.remaining / BOARDING.cross);
      const sag = Math.min(13, boxes[0].h * .23);
      const grip = height * .64;
      drawRope(ctx, { x: origin.x, y: origin.y - grip }, { x: to.x, y: to.y - grip }, sag,
        p.faction === 'enemy' ? '#bd8371' : '#ae9360');
      point = { x: mix(origin.x, to.x, progress), y: mix(origin.y, to.y, progress) + 4 * sag * progress * (1 - progress) };
      faceLeft = to.x < origin.x;
      action = 'cross';
    } else if (sliding(p)) {
      const trip = tripOf(c[p.shipId].rooms, p), station = deckPosition(p.shipId, trip.room, p);
      const next = trip.route.length ? wayPoint(p.shipId, trip.route, 0, p) : station;
      const path = walkPose(paths, p, trip, station, next, c.elapsed, boxes[roomIndex(p.shipId, trip.room)].ladder);
      point = project(p.shipId, path.position);
      faceLeft = path.faceLeft;
      action = 'walk';
    } else {
      if (!rooms[roomIndex(p.shipId, p.room)].shown.includes(p)) continue;
      const room = c[p.shipId].rooms[p.room];
      if (walking(p)) {
        const next = tripOf(c[p.shipId].rooms, p).route[0];
        if (next % 3 !== p.room % 3) faceLeft = next % 3 < p.room % 3;
        action = 'walk';
      } else if (p.health > 0 && engaged(c, p)) action = 'fight';
      else if (p.health > 0 && p.faction === p.shipId && (room.health < 100 || room.breach > 0 || room.fire > 0)) action = 'repair';
    }
    if (action === 'walk' && boxes[roomIndex(p.shipId, 1)].x < boxes[roomIndex(p.shipId, 0)].x) faceLeft = !faceLeft;
    const actor = { pirate: p, ...point, faceLeft, height, action };
    art?.place(actor);
    actors.push(actor);
  }
  if (selected && walking(selected) && selected.health > 0) {
    const at = actors.find(a => a.pirate === selected), ship = selected.shipId;
    const { route: rooms } = tripOf(c[ship].rooms, selected);
    const stops = rooms.flatMap((room, i) => {
      const previous = rooms[i - 1] ?? selected.room;
      const ladder = boxes[roomIndex(ship, room)].ladder;
      const end = project(ship, wayPoint(ship, rooms, i, selected));
      if (ladder === undefined || Math.abs(previous - room) !== 3) return [end];
      const landing = project(ship, { x: room % 3 + ladder, y: Math.floor(room / 3) });
      return [landing, end];
    });
    route = at && { from: { x: at.x, y: at.y }, stops };
  }
  actors.sort((a, b) => Number(a.pirate === selected) - Number(b.pirate === selected));
  const badges: (() => void)[] = [];
  for (const actor of actors) {
    const center = drawActor(ctx, c, actor, actor.pirate === selected, time, badges, marks?.get(actor.pirate.id), art);
    const p = actor.pirate;
    if (p.faction !== 'player' || p.shipId !== 'player' || p.health <= 0 || p.transit) continue;
    // Split the three-pixel beam between adjacent rooms, even when a walk stops on it.
    const box = boxes.find(b => !b.enemy && center.x >= b.x - 1.5 && center.x < b.x + b.w + 1.5
      && center.y >= b.y - 1.5 && center.y < b.y + b.h + 1.5);
    box?.crewTargets.push({ id: p.id, ...center });
  }
  if (route?.stops.length) drawRoute(ctx, route.from, route.stops, crewColor(c, selected!));
  for (const badge of badges) badge(); // Every pirate's mark stays readable over the route.
  return rooms.map(room => room.residents.length - room.shown.length);
}
