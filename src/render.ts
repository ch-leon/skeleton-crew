import { BOARDING, allCrew } from './boarding';
import { drawFlameArt, drawSeaArt, drawShipArt } from './battle-art';
import { clamp, ROOM_NAMES, type Combat, type Effect, type Pirate, type Room } from './combat';
import { crewColor, drawCrew } from './render-crew';
import { playerThreats, threatBadge } from './threats';

export { colors } from './render-crew';
export interface DrawOptions { reducedMotion?: boolean }
interface CrewTarget { id: string; x: number; y: number }
export interface Box { x: number; y: number; w: number; h: number; enemy: boolean; index: number; crewTargets: CrewTarget[] }
type Context = CanvasRenderingContext2D;
const fullCircle = Math.PI * 2;

export function layoutRooms(w: number, h: number): Box[] {
  // Three 44px room targets plus beams and hull margins must fit on each deck.
  const shipW = clamp(w * .425, 3 * 44 + 28, 520);
  const roomW = (shipW - 28) / 3;
  // Crew scale with deck height. Limit it by room width in tall, narrow windows.
  const roomH = clamp(Math.min((h - 82) / 2, roomW * .78), 44, 76);
  const space = h - roomH * 2;
  const top = space - (h < 145 ? 13 : clamp(Math.round(space / 3), 32, 100));
  return [false, true].flatMap(enemy => {
    const left = (enemy ? w - shipW - w * .025 : w * .025) + 10;
    return ROOM_NAMES.map((_, index) => ({
      x: left + (index % 3) * (roomW + 3), y: top + Math.floor(index / 3) * (roomH + 3),
      w: roomW, h: roomH, enemy, index, crewTargets: [],
    }));
  });
}

export function skull(ctx: Context, x: number, y: number, s: number, color = '#c9d5c8') {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 24, s / 24);
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(0, -2, 10, 9, 0, 0, fullCircle); ctx.fill(); ctx.fillRect(-6, 3, 12, 7);
  ctx.fillStyle = '#10252b';
  ctx.beginPath(); ctx.ellipse(-4, -2, 2.6, 3, -.2, 0, fullCircle); ctx.ellipse(4, -2, 2.6, 3, .2, 0, fullCircle); ctx.fill();
  ctx.fillRect(-3, 7, 1, 4); ctx.fillRect(2, 7, 1, 4);
  ctx.restore();
}

function fallbackSea(ctx: Context, w: number, h: number, waterline: number, time: number) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0b2029'); sky.addColorStop(.7, '#102f36'); sky.addColorStop(1, '#071c26');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#47615e';
  for (let i = 0; i < 38; i++) ctx.fillRect((i * 137 + 29) % w, (i * 61 + 8) % (h * .45), 1, 1);
  ctx.fillStyle = '#bdd7bf'; ctx.beginPath(); ctx.arc(w * .52, h * .20, Math.min(18, h * .045), 0, fullCircle); ctx.fill();
  ctx.fillStyle = '#0a2028'; ctx.beginPath(); ctx.moveTo(w * .42, waterline);
  ctx.lineTo(w * .48, h * .62); ctx.lineTo(w * .51, h * .76); ctx.lineTo(w * .55, h * .52); ctx.lineTo(w * .62, waterline); ctx.fill();
  for (let row = 0; row < 7; row++) {
    ctx.strokeStyle = row % 2 ? '#1d4149' : '#193840'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = waterline + row * 11 + Math.sin(x * .028 + time * .4 + row) * 2;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function fallbackShip(ctx: Context, boxes: Box[], ghost: boolean) {
  const first = boxes[0], last = boxes[5];
  const left = first.x - 10, right = last.x + last.w + 12, top = first.y, floor = last.y + last.h;
  const mid = (left + right) / 2;
  ctx.strokeStyle = first.enemy ? '#52726c' : '#92794f'; ctx.lineWidth = 2;
  ctx.fillStyle = first.enemy ? '#233638' : '#3c3429';
  ctx.beginPath(); ctx.moveTo(left - 4, top - 4); ctx.lineTo(right + 4, top - 4);
  ctx.lineTo(right - 14, floor + 6); ctx.quadraticCurveTo(mid, floor + 32, left + 15, floor + 6); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (top > 72) {
    const mastTop = Math.max(20, top - first.h * 1.2);
    ctx.beginPath(); ctx.moveTo(left + 12, top - 4); ctx.lineTo(mid, mastTop); ctx.lineTo(right - 12, top - 4); ctx.stroke();
    ctx.fillStyle = first.enemy ? '#244b45' : '#52605a';
    ctx.fillRect(mid - first.w * .52, mastTop + 7, first.w * 1.04, (top - mastTop) * .62);
    skull(ctx, mid, mastTop + (top - mastTop) * .38, (top - mastTop) * .25, ghost ? '#a6eddb' : '#b1b5a0');
  }
  for (const b of boxes) {
    ctx.fillStyle = b.enemy ? '#152d30' : '#1c3033'; ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = '#45504a'; ctx.lineWidth = 1; ctx.strokeRect(b.x + .5, b.y + .5, b.w - 1, b.h - 1);
    ctx.fillStyle = '#2a3e3d';
    for (let plank = 1; plank < 4; plank++) ctx.fillRect(b.x + 1, b.y + b.h * plank / 4, b.w - 2, 1);
  }
}

function drawHazards(ctx: Context, b: Box, r: Room, captured: boolean, time: number) {
  const x = Math.round(b.x) + 2, y = Math.round(b.y) + 2;
  const w = Math.round(b.w) - 4, floor = Math.round(b.y + b.h) - 4;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, floor - y + 1); ctx.clip();
  if (r.health < 65) {
    ctx.strokeStyle = '#aa8669'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x + w * .85, y); ctx.lineTo(x + w * .80, y + 8);
    ctx.lineTo(x + w * .86, y + 12); ctx.lineTo(x + w * .82, y + 19); ctx.stroke();
  }
  if (r.water > .01) {
    const surface = Math.round(floor - (floor - y) * r.water);
    ctx.fillStyle = '#286684ab'; ctx.fillRect(x, surface, w, floor - surface + 1);
    ctx.fillStyle = '#7dbcc0';
    for (let i = 0; i < w; i += 11) {
      const ripple = Math.round(Math.sin(i * .15 + time * 3 + b.index));
      ctx.fillRect(x + i, surface + ripple, 7, 1);
    }
  }
  if (r.fire > .01) {
    ctx.fillStyle = '#cd572322'; ctx.fillRect(x, y, w, floor - y);
    const count = r.fire > .55 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const fx = x + Math.round(w * [.16, .81, .51][i]);
      const flicker = Math.sin(time * 8 + b.index + i * 2);
      const fh = Math.round((.25 + .38 * r.fire) * b.h + 2 * flicker);
      if (drawFlameArt(ctx, fx, floor, fh, Math.floor(time * 5 + i * 2.5))) continue;
      const tip = Math.round(2 * flicker);
      ctx.fillStyle = '#a33d25'; ctx.fillRect(fx - 5, floor - fh * .56, 12, fh * .56);
      ctx.fillStyle = '#ee752c'; ctx.fillRect(fx - 3, floor - fh * .78, 8, fh * .78);
      ctx.fillRect(fx + tip, floor - fh, 3, fh * .4);
      ctx.fillStyle = '#ffbd53'; ctx.fillRect(fx - 1, floor - fh * .47, 4, fh * .47);
      ctx.fillStyle = '#ffe9a1'; ctx.fillRect(fx, floor - 3, 3, 3);
    }
  }
  if (captured) {
    ctx.strokeStyle = '#ebbd713e'; ctx.lineWidth = 2; ctx.beginPath();
    for (let offset = -b.h; offset < w; offset += 12) {
      ctx.moveTo(x + offset, floor); ctx.lineTo(x + offset + b.h, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function lettering(ctx: Context, value: string, x: number, y: number, color: string, maxWidth?: number) {
  ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = '#091b20'; ctx.fillStyle = color;
  ctx.strokeText(value, x, y, maxWidth); ctx.fillText(value, x, y, maxWidth);
}

function shipStatus(ctx: Context, c: Combat, boxes: Box[], compact: boolean) {
  const b = boxes[0], last = boxes[2], right = last.x + last.w;
  const ship = b.enemy ? c.enemy : c.player;
  const ghost = b.enemy && c.ghost;
  if (ship.ward > .1) {
    ctx.save(); ctx.globalAlpha = .10 + .14 * clamp(ship.ward / (b.enemy ? 12 : c.modifiers.wardCapacity));
    ctx.strokeStyle = ghost ? '#bcffe7' : '#8ccfb6'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse((b.x + right) / 2, b.y + b.h * .76, (right - b.x) * .54, b.h * 1.06, 0, Math.PI, fullCircle);
    ctx.stroke(); ctx.restore();
  }
  const name = b.enemy ? (ghost ? 'THE PALE SOVEREIGN' : 'THE BLACK FIN') : 'THE WAYWARD • YOUR SHIP';
  ctx.textAlign = 'left'; ctx.font = compact ? 'bold 9px ui-monospace, monospace' : 'bold 11px ui-monospace, monospace';
  lettering(ctx, name, b.x + (b.enemy ? 5 : -6), Math.max(9, b.y - Math.min(30, b.h * .63)),
    b.enemy ? (ghost ? '#cbffe3' : '#a2e2be') : '#eac181');
}

function roomStatus(ctx: Context, c: Combat, b: Box, selected: Pirate | undefined, aim: boolean, hidden: number, compact: boolean) {
  const ship = b.enemy ? 'enemy' : 'player';
  const r = c[ship].rooms[b.index], capture = c.boarding.capture[ship][b.index];
  const targeted = b.enemy && c.target === b.index;
  const ordered = selected && (selected.transit?.destinationShip ?? selected.shipId) === ship
    && (selected.transit?.destinationRoom ?? selected.destination) === b.index;
  const right = b.x + b.w - 5, floor = b.y + b.h;
  if (targeted || ordered || (b.enemy && aim)) {
    ctx.strokeStyle = targeted ? '#ffd077' : ordered ? crewColor(c, selected!) : '#9aceb5';
    ctx.lineWidth = targeted || ordered ? 2 : 1; ctx.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
  }
  const size = compact ? 10 : 11;
  let labelRight = right;
  if (targeted) {
    ctx.lineWidth = 1.6; ctx.strokeStyle = '#ffd077';
    ctx.beginPath(); ctx.arc(right - 3, b.y + 8, 3.5, 0, fullCircle); ctx.stroke();
    labelRight -= 11;
  }
  if (hidden) {
    ctx.textAlign = 'right'; ctx.font = 'bold 9px ui-monospace, monospace';
    lettering(ctx, '+' + hidden, labelRight, b.y + 11, '#f7d6a0');
    labelRight -= 15;
  }
  ctx.textAlign = 'left'; ctx.font = 'bold ' + size + 'px ui-monospace, monospace';
  lettering(ctx, ROOM_NAMES[b.index], b.x + 5, b.y + size + 1, targeted ? '#ffe09b' : '#f0ecd7', labelRight - b.x - 7);
  if (r.breach > .01) {
    ctx.font = 'bold 14px serif'; lettering(ctx, '≋', right - 10, b.y + 25, '#9ee2e8');
  }
  const barWidth = b.w - 8;
  ctx.fillStyle = '#10232a'; ctx.fillRect(b.x + 3, floor - 4, barWidth + 2, 3);
  ctx.fillStyle = r.health < 40 ? '#ec9c68' : '#82ad96';
  ctx.fillRect(b.x + 4, floor - 3, barWidth * r.health / 100, 1.5);
  if (capture.progress > 0 || capture.captured) {
    const color = '#ffcc76';
    ctx.fillStyle = color; ctx.fillRect(b.x + 4, floor - 7, barWidth * clamp(capture.progress / BOARDING.capture), 2);
    ctx.font = 'bold 9px ui-monospace, monospace';
    lettering(ctx, capture.captured ? 'CAPTURED' : 'Capturing…', b.x + 5, floor - 10, color);
  }
}

function drawShot(ctx: Context, effect: Effect, boxes: Box[], reduced: boolean) {
  const source = boxes[effect.fromEnemy ? 6 : 0];
  const target = boxes[(effect.fromEnemy ? 0 : 6) + effect.room];
  const direction = effect.fromEnemy ? -1 : 1;
  const startX = source.x + source.w * (effect.fromEnemy ? .07 : .50), startY = source.y + source.h * .58;
  const endX = target.x + target.w / 2, endY = target.y + target.h * .56;
  const age = reduced ? .6 : Math.max(0, 1.1 - effect.life), progress = clamp(age / .48);
  const point = (t: number) => ({
    x: startX + (endX - startX) * t,
    y: startY + (endY - startY) * t - Math.sin(t * Math.PI) * Math.min(30, source.h * .55),
  });
  ctx.save();
  if (age < .34) {
    ctx.save(); ctx.translate(Math.round(startX), Math.round(startY)); ctx.scale(direction, 1);
    const size = age < .21 ? 1 : .7; ctx.scale(size, size);
    ctx.fillStyle = '#ef772e'; ctx.fillRect(-1, -4, 13, 9); ctx.fillRect(7, -7, 4, 15);
    ctx.fillStyle = '#ffc766'; ctx.fillRect(0, -2, 18, 5); ctx.fillRect(5, -5, 4, 10);
    ctx.fillStyle = '#ffefbc'; ctx.fillRect(1, -1, 12, 3); ctx.fillRect(21, -4, 3, 2);
    ctx.restore();
  }
  const p = point(progress);
  if (progress < 1) {
    const tail = point(Math.max(0, progress - .05));
    ctx.strokeStyle = '#fabb68'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.fillStyle = '#0d1c20'; ctx.fillRect(Math.round(p.x) - 3, Math.round(p.y) - 3, 7, 7);
    ctx.fillStyle = '#f8d5a0'; ctx.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, 3, 2);
  } else {
    const warded = effect.kind === 'ward';
    const color = warded ? '#aeffd4' : effect.kind === 'dodge' ? '#c5e1d9' : '#ffc077';
    ctx.fillStyle = color;
    const radius = 5 + (age - .48) * 19;
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3;
      ctx.fillRect(Math.round(p.x + Math.cos(angle) * radius), Math.round(p.y + Math.sin(angle) * radius), 3, 2);
    }
    if (warded) {
      ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, fullCircle); ctx.stroke();
    }
    ctx.font = 'bold 10px ui-monospace, monospace'; ctx.textAlign = 'center';
    lettering(ctx, warded ? 'WARDED' : effect.kind === 'dodge' ? 'EVADED' : 'HIT', p.x, p.y + 3, color);
  }
  ctx.restore();
}

function drawThreats(ctx: Context, c: Combat, boxes: Box[]) {
  for (const p of c.enemy.crew) {
    const t = p.transit;
    if (t?.phase !== 'attachment' || t.destinationShip !== 'player') continue;
    const from = boxes[6 + t.originRoom], to = boxes[t.destinationRoom];
    ctx.save();
    ctx.strokeStyle = '#ff8a73'; ctx.setLineDash([4, 4]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(from.x + from.w / 2, from.y + 8);
    ctx.lineTo(to.x + to.w / 2, to.y + 8); ctx.stroke(); ctx.restore();
  }
  const warned = new Set<number>();
  for (const threat of playerThreats(c)) {
    if (warned.has(threat.room)) continue;
    warned.add(threat.room);
    const b = boxes[threat.room];
    ctx.save();
    ctx.strokeStyle = '#ff8a73'; ctx.lineWidth = 3;
    if (threat.kind === 'hook' || threat.kind === 'crossing') ctx.setLineDash([6, 4]);
    ctx.strokeRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3);
    ctx.fillStyle = '#3a1414e6'; ctx.fillRect(b.x + 3, b.y + b.h - 19, b.w - 6, 13);
    ctx.font = 'bold 10px ui-monospace, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd2c4';
    ctx.fillText(threatBadge(threat), b.x + b.w / 2, b.y + b.h - 9, b.w - 10);
    ctx.restore();
  }
}

export function drawBattle(canvas: HTMLCanvasElement, c: Combat, selected: number | string | null, aim: boolean, time = c.elapsed, options: DrawOptions = {}): Box[] {
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const boxes = layoutRooms(w, h), ships = [boxes.slice(0, 6), boxes.slice(6)];
  let ctx: Context | null;
  try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
  if (!ctx || typeof ctx.setTransform !== 'function') {
    for (const p of c.player.crew) {
      if (p.shipId === 'player' && !p.transit && p.health > 0) boxes[p.room].crewTargets.push({ id: p.id, x: 0, y: 0 });
    }
    return boxes;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingEnabled = false;
  const waterline = boxes[0].y + boxes[0].h * 1.65;
  const clock = options.reducedMotion ? 0 : c.paused || c.result ? c.elapsed : time;
  const selectedPirate = typeof selected === 'string' ? allCrew(c).find(p => p.id === selected)
    : selected === null ? undefined : c.player.crew[selected];

  if (!drawSeaArt(ctx, w, h, waterline)) fallbackSea(ctx, w, h, waterline, clock);
  for (const rooms of ships) {
    const enemy = rooms[0].enemy, ghost = enemy && c.ghost;
    if (!drawShipArt(ctx, rooms, enemy, ghost)) fallbackShip(ctx, rooms, ghost);
  }
  for (const b of boxes) {
    const ship = b.enemy ? 'enemy' : 'player';
    drawHazards(ctx, b, c[ship].rooms[b.index], c.boarding.capture[ship][b.index].captured, clock);
  }
  const hidden = drawCrew(ctx, c, boxes, selectedPirate, clock);
  for (const effect of c.effects) drawShot(ctx, effect, boxes, !!options.reducedMotion);
  for (const rooms of ships) shipStatus(ctx, c, rooms, w < 750);
  for (const [i, box] of boxes.entries()) roomStatus(ctx, c, box, selectedPirate, aim, hidden[i], w < 750);
  drawThreats(ctx, c, boxes);
  return boxes;
}
