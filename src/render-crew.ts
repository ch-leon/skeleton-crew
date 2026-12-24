import { drawEnemyBadge, drawMark, pirateMark, type MarkShape } from './identity';
import { allCrew, BOARDING, engaged, type ShipId } from './boarding';
import { drawPirateArt } from './battle-art';
import { clamp, type Combat, type Pirate } from './combat';
import type { Box } from './render';

export const colors = ['#e9bb70', '#8fe6bd', '#82bbcf', '#cf9ce0', '#eaa89b'];
const enemyColor = '#ed9180';
const secondsPerRoom = 1.2; // Same unit as the simulation's remaining Pirate.travel.
const soloPosition = [.68, .35, .5, .34, .5, .5];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const roomIndex = (ship: ShipId, index: number) => (ship === 'enemy' ? 6 : 0) + index;
const walking = (p: Pirate) => p.travel > 0 && p.room !== p.destination;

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
interface Walk {
  ship: ShipId; destination: number; remaining: number; duration: number; returnAt?: number;
  start: Point; position: Point; across: number; decks: number; faceLeft: boolean;
}
const walksByBattle = new WeakMap<Combat, Map<Pirate, Walk>>();

// Store interrupted walks in room units. Resizing the canvas only changes their projection.
function walkPose(paths: Map<Pirate, Walk>, p: Pirate, origin: Point, target: Point, time: number) {
  const moving = walking(p);
  let path = paths.get(p);
  const changed = moving
    ? !path || path.returnAt !== undefined || path.destination !== p.destination || p.travel > path.remaining + 1e-8
    : path?.returnAt === undefined;
  if (path && moving && !changed && path.remaining === p.travel) return path;
  if (!path || changed) {
    const start = path?.position ?? origin;
    const across = path ? Math.abs(target.x - start.x) : Math.abs(p.room % 3 - p.destination % 3);
    const decks = path ? Math.abs(target.y - start.y) : Math.abs(Math.floor(p.room / 3) - Math.floor(p.destination / 3));
    const travel = (across + decks) * secondsPerRoom;
    // Cancellation returns to the authoritative station within one room's travel time.
    const duration = moving ? (path ? p.travel : travel) : Math.min(secondsPerRoom, Math.max(.1, travel));
    path = { ship: p.shipId, destination: p.destination, remaining: p.travel, duration,
      start, position: start, across, decks, faceLeft: path?.faceLeft ?? p.faction === 'enemy', returnAt: moving ? undefined : time };
    paths.set(p, path);
  }
  const progress = clamp(path.returnAt === undefined ? 1 - p.travel / path.duration : (time - path.returnAt) / path.duration);
  const distance = (path.across + path.decks) * progress;
  // Follow the deck first, then climb at the destination column.
  path.position = {
    x: mix(path.start.x, target.x, path.across ? clamp(distance / path.across) : progress),
    y: mix(path.start.y, target.y, path.decks ? clamp((distance - path.across) / path.decks) : 0),
  };
  if (progress > 0 && path.across) path.faceLeft = target.x < path.start.x;
  path.remaining = p.travel;
  return path;
}

interface Actor extends Point {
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

function drawActor(ctx: CanvasRenderingContext2D, c: Combat, actor: Actor, selected: boolean, time: number, mark?: MarkShape) {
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
  if (!drawPirateArt(ctx, p, x, feetY, height, faceLeft)) {
    ctx.save(); ctx.translate(x, feetY); ctx.scale(direction * height / 27, height / 27);
    ctx.fillStyle = color; ctx.fillRect(-5, -22, 11, 8); ctx.fillRect(-6, -14, 12, 11);
    ctx.fillStyle = '#152830'; ctx.fillRect(-7, -24, 14, 4); ctx.fillRect(1, -19, 4, 2);
    ctx.fillStyle = '#a4bab4'; ctx.fillRect(-5, -4, 3, 4); ctx.fillRect(2, -4, 3, 4);
    ctx.restore();
  }
  const badgeX = Math.round(x - direction * height * .32);
  const badgeSize = Math.min(20, Math.max(14, height * .5));
  if (p.faction === 'enemy') drawEnemyBadge(ctx, badgeX, feetY - 5, 12, color);
  else if (mark) drawMark(ctx, pirateMark(p.name, mark), badgeX, feetY - 5, badgeSize, color);
  else { ctx.fillStyle = color; ctx.fillRect(badgeX - 1, feetY - 4, 3, 3); }
  if (action === 'repair' && beat > .55) {
    const handX = Math.round(x + direction * height * .42);
    ctx.fillStyle = c[p.shipId].rooms[p.room].fire > 0 ? '#94d8e1' : '#ffce79';
    ctx.fillRect(handX, feetY - height * .34, 3, 1);
    ctx.fillRect(handX + 3 * direction, feetY - height * .34 - 3, 1, 2);
  }
  ctx.restore();
  return { x, y: feetY - height / 2 };
}

/** Draw each traveller in one place. The simulation retains room occupancy until the last travel tick. */
export function drawCrew(ctx: CanvasRenderingContext2D, c: Combat, boxes: Box[], selected: Pirate | undefined, time: number, marks?: ReadonlyMap<string, MarkShape>, reduced = false) {
  const crew = allCrew(c);
  const paths = walksByBattle.get(c) ?? new Map<Pirate, Walk>();
  walksByBattle.set(c, paths);
  for (const [p, path] of paths) {
    const arrived = !walking(p) && (path.returnAt === undefined
      ? p.room === path.destination : c.elapsed >= path.returnAt + path.duration);
    if (arrived || c.boarding.finalized || p.shipId !== path.ship || p.transit?.phase === 'crossing' || !crew.includes(p)) paths.delete(p);
  }
  const rooms = boxes.map((box, location) => {
    const residents = crew.filter(p => roomIndex(p.shipId, p.room) === location
      && p.transit?.phase !== 'crossing' && !walking(p) && !paths.has(p));
    return { box, residents, shown: visibleCrew(residents, selected) };
  });
  const height = Math.min(52, boxes[0].h - 17, boxes[0].h * .7);
  function deckPosition(ship: ShipId, index: number, p: Pirate): Point {
    const { box, residents, shown } = rooms[roomIndex(ship, index)];
    // Include an arriving pirate in the prospective lineup so a step ends at their actual station.
    const lineup = residents.includes(p) ? shown : visibleCrew(crew.filter(q => q === p || residents.includes(q)), selected);
    const slot = lineup.indexOf(p);
    const fraction = lineup.length > 1 && slot >= 0 ? (slot + .65) / (lineup.length + .3) : soloPosition[index];
    return { x: index % 3 + box.w * fraction / (box.w + 3), y: Math.floor(index / 3) };
  }
  function project(ship: ShipId, position: Point): Point {
    const first = boxes[roomIndex(ship, 0)];
    return { x: first.x + position.x * (first.w + 3), y: first.y + first.h - 5 + position.y * (first.h + 3) };
  }
  const actors: Actor[] = [];
  for (const p of crew) {
    const from = deckPosition(p.shipId, p.room, p);
    let point = project(p.shipId, from);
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
    } else if (walking(p) || paths.has(p)) {
      const to = deckPosition(p.shipId, p.destination, p);
      const path = walkPose(paths, p, from, to, c.elapsed);
      if (!reduced) point = project(p.shipId, path.position);
      faceLeft = path.faceLeft;
      action = 'walk';
    } else {
      if (!rooms[roomIndex(p.shipId, p.room)].shown.includes(p)) continue;
      const room = c[p.shipId].rooms[p.room];
      if (p.health > 0 && engaged(c, p)) action = 'fight';
      else if (p.health > 0 && p.faction === p.shipId && (room.health < 100 || room.breach > 0 || room.fire > 0)) action = 'repair';
    }
    actors.push({ pirate: p, ...point, faceLeft, height, action });
  }
  actors.sort((a, b) => Number(a.pirate === selected) - Number(b.pirate === selected));
  for (const actor of actors) {
    const center = drawActor(ctx, c, actor, actor.pirate === selected, time, marks?.get(actor.pirate.id));
    const p = actor.pirate;
    if (p.faction !== 'player' || p.shipId !== 'player' || p.health <= 0 || p.transit) continue;
    // Split the three-pixel beam between adjacent rooms, even when a walk stops on it.
    const box = boxes.find(b => !b.enemy && center.x >= b.x - 1.5 && center.x < b.x + b.w + 1.5
      && center.y >= b.y - 1.5 && center.y < b.y + b.h + 1.5);
    box?.crewTargets.push({ id: p.id, ...center });
  }
  return rooms.map(room => room.residents.length - room.shown.length);
}
