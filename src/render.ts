import { drawEmblem, drawHealSymbol, HEAL_INK, SHIPS, type MarkShape, type ShipIdentity, type ShipIdentityId } from './identity';
import { popupMotion, progress, shakeOffset, type Burst, type Popup, type VfxState } from './vfx';

import { BOARDING, allCrew, occupants, type ShipId } from './boarding';
import { drawFlameArt, drawSeaArt, drawShipArt } from './battle-art';
import { aimThreshold, clamp, healingRate, incomingBroadside, ROOM_NAMES, SICK_BAY, type Combat, type Effect, type Pirate, type Room } from './combat';
import { arrivalSeconds, walking } from './movement';
import { crewColor, drawCrew, type CrewArt } from './render-crew';
import { playerThreats, threatBadge, type Threat } from './threats';

export { colors } from './render-crew';
export interface DrawOptions {
  reducedMotion?: boolean;
  paintField?: (ctx: CanvasRenderingContext2D, boxes: Box[]) => void;
  crewArt?: CrewArt;
  /** Optional projection for the phone playtest. The standard voyage keeps its original layout. */
  layout?: (width: number, height: number) => Box[];
  cutawayLabels?: readonly string[];
  /** Ship identities; default Wayward against the Black Fin (or the Pale Sovereign in a ghost battle). */
  identities?: { player: ShipIdentityId; enemy: ShipIdentityId };
  /** Each owned pirate's mark, shared with the crew cards. */
  marks?: ReadonlyMap<string, MarkShape>;
  /** Transient effects; persistent cues are drawn from the combat state regardless. */
  vfx?: VfxState;
}
interface CrewTarget { id: string; x: number; y: number }
export interface Box {
  x: number; y: number; w: number; h: number; enemy: boolean; index: number; crewTargets: CrewTarget[];
  /** Optional cutaway anchors. Ladder is a fraction of the bay from the bow, including the 3px beam. */
  ladder?: number;
  feetY?: number;
  /** A custom gun draws its own flash. Its projectile still follows the real battle event. */
  muzzle?: { x: number; y: number };
}
type Context = CanvasRenderingContext2D;
const fullCircle = Math.PI * 2;

/** Labelled tabs sit just outside a room, so names, fires and badges inside it stay clear. */
const TAB = { h: 12, gap: 1 };
/** Under the lower deck on the shortest screens: the 3px beam between decks plus one tab. */
const LOWER_MARGIN = 3 + TAB.h + TAB.gap;
export function layoutRooms(w: number, h: number): Box[] {
  // Three 44px room targets plus beams and hull margins must fit on each deck.
  const shipW = clamp(w * .425, 3 * 44 + 28, 520);
  const roomW = (shipW - 28) / 3;
  // Crew scale with deck height. Limit it by room width in tall, narrow windows.
  const roomH = clamp(Math.min((h - 82) / 2, roomW * .78), 44, 76);
  const space = h - roomH * 2;
  const top = space - (h < 145 ? LOWER_MARGIN : clamp(Math.round(space / 3), 32, 100));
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

export const bowDirection = (enemy: boolean) => (enemy ? -1 : 1);

/** Hull silhouette: each identity has its own bow, keel and stern, readable without colour. */
function hull(ctx: CanvasRenderingContext2D, id: ShipIdentity, sx: number, shipW: number, top: number, roomH: number, enemy: boolean) {
  const dir = bowDirection(enemy), bow = enemy ? sx : sx + shipW, stern = enemy ? sx + shipW : sx;
  const deck = top - 4, keel = top + roomH * 2 + 6, mid = sx + shipW / 2;
  ctx.fillStyle = id.palette.hull; ctx.strokeStyle = id.palette.edge; ctx.lineWidth = 2;
  ctx.beginPath();
  switch (id.hull) {
    case 'round':
      ctx.moveTo(stern, deck); ctx.lineTo(bow, deck);
      ctx.quadraticCurveTo(bow + dir * 18, top + roomH * .7, bow - dir * 14, keel);
      ctx.quadraticCurveTo(mid, keel + 36, stern + dir * 18, keel + 3); ctx.lineTo(stern - dir * 4, deck + 6); break;
    case 'ram':
      ctx.moveTo(stern, deck); ctx.lineTo(bow, deck); ctx.lineTo(bow + dir * 5, top + roomH);
      ctx.lineTo(bow + dir * 28, top + roomH * 1.32); ctx.lineTo(bow, top + roomH * 1.58);
      ctx.lineTo(bow - dir * 12, keel); ctx.quadraticCurveTo(mid, keel + 26, stern + dir * 10, keel); ctx.lineTo(stern - dir * 8, deck - 6); break;
    case 'boxy':
      ctx.moveTo(stern - dir * 5, deck - 3); ctx.lineTo(bow + dir * 9, deck - 3); ctx.lineTo(bow + dir * 9, keel - 4);
      ctx.lineTo(bow - dir * 6, keel + 12); ctx.lineTo(stern + dir * 6, keel + 12); ctx.lineTo(stern - dir * 5, keel - 2); break;
    case 'spire':
      ctx.moveTo(stern - dir * 6, deck - Math.min(30, Math.max(8, top - 10))); ctx.quadraticCurveTo(stern + dir * 4, deck - 4, stern + dir * 14, deck);
      ctx.lineTo(bow, deck); ctx.quadraticCurveTo(bow + dir * 24, top + roomH * .2, bow + dir * 6, top + roomH * 1.2);
      ctx.quadraticCurveTo(bow - dir * 2, keel, bow - dir * 20, keel + 4); ctx.quadraticCurveTo(mid, keel + 44, stern + dir * 12, keel + 6); ctx.lineTo(stern - dir * 2, deck + 8); break;
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // Hull features outside the room grid: bowsprit, ram, patches, ribs.
  ctx.lineWidth = 2; ctx.strokeStyle = id.palette.edge;
  if (id.hull === 'round') { ctx.beginPath(); ctx.moveTo(bow, deck + 2); ctx.lineTo(bow + dir * 32, deck - 14); ctx.stroke(); }
  if (id.hull === 'ram') { ctx.fillStyle = '#9fb3a9'; ctx.beginPath(); ctx.moveTo(bow + dir * 14, top + roomH * 1.2); ctx.lineTo(bow + dir * 30, top + roomH * 1.32); ctx.lineTo(bow + dir * 14, top + roomH * 1.44); ctx.closePath(); ctx.fill(); }
  if (id.hull === 'boxy') {
    ctx.fillStyle = '#4a4434'; ctx.strokeStyle = '#8a7a56'; ctx.lineWidth = 1;
    for (const [fx, fy] of [[.18, 3], [.47, 6], [.73, 2]] as const) { const px = sx + shipW * fx; ctx.fillRect(px, keel - 4 + fy, 16, 8); ctx.strokeRect(px + .5, keel - 3.5 + fy, 15, 7); }
  }
  if (id.hull === 'spire') {
    ctx.strokeStyle = '#d9e5e6'; ctx.lineWidth = 1.5;
    for (let i = 1; i < 8; i++) { const rx = sx + shipW * i / 8; ctx.beginPath(); ctx.moveTo(rx - 4, keel - 2); ctx.quadraticCurveTo(rx, keel + 10, rx + 4, keel - 2); ctx.stroke(); }
    skull(ctx, bow + dir * 12, top + roomH * .35, 13, '#e3ecec');
  }
}
/** Gunwale trim along the deck line; small enough to sit under the ship's name. */
function trim(ctx: CanvasRenderingContext2D, id: ShipIdentity, sx: number, shipW: number, top: number) {
  const y = top - 4; ctx.save(); ctx.strokeStyle = id.palette.edge; ctx.fillStyle = id.palette.edge; ctx.lineWidth = 1.5;
  for (let x = sx + 6; x < sx + shipW - 6; x += id.trim === 'teeth' ? 9 : id.trim === 'bone' ? 11 : 7) {
    ctx.beginPath();
    if (id.trim === 'rope') { ctx.moveTo(x, y + 2); ctx.lineTo(x + 4, y - 2); ctx.stroke(); }
    else if (id.trim === 'teeth') { ctx.moveTo(x, y); ctx.lineTo(x + 3, y - 5); ctx.lineTo(x + 6, y); ctx.fill(); }
    else if (id.trim === 'rivets') { ctx.arc(x + 2, y, 1.4, 0, 7); ctx.fill(); }
    else { ctx.strokeStyle = '#d9e5e6'; ctx.moveTo(x, y); ctx.lineTo(x, y - 4); ctx.stroke(); ctx.beginPath(); ctx.fillStyle = '#d9e5e6'; ctx.arc(x, y - 4.5, 1.6, 0, 7); ctx.fill(); }
  }
  ctx.restore();
}
/** Masts, sails and flag (only where the battlefield is tall enough). */
function rigging(ctx: CanvasRenderingContext2D, id: ShipIdentity, sx: number, shipW: number, top: number, h: number, enemy: boolean, ghostly: boolean) {
  const mastTop = Math.max(22, top - h * .4), dir = bowDirection(enemy);
  const xs = id.masts === 1 ? [.52] : id.masts === 2 ? [.34, .68] : [.24, .5, .76];
  ctx.save(); if (ghostly) ctx.globalAlpha = .82;
  ctx.lineWidth = 1; ctx.strokeStyle = '#405956';
  ctx.beginPath(); ctx.moveTo(sx + 12, top); ctx.lineTo(sx + shipW * xs[Math.floor(xs.length / 2)], mastTop + 4); ctx.lineTo(sx + shipW - 14, top); ctx.stroke();
  xs.forEach((fx, i) => {
    const mx = sx + shipW * (enemy ? 1 - fx : fx), mt = mastTop + (i === Math.floor(xs.length / 2) ? 0 : 14), span = shipW * (id.masts === 1 ? .24 : id.masts === 2 ? .16 : .11);
    ctx.strokeStyle = id.palette.edge; ctx.lineWidth = id.masts === 3 ? 3 : 4; ctx.beginPath(); ctx.moveTo(mx, top); ctx.lineTo(mx, mt); ctx.stroke();
    ctx.fillStyle = id.palette.sail; ctx.beginPath();
    if (id.sail === 'square') {
      ctx.moveTo(mx - span, mt + 18); ctx.quadraticCurveTo(mx, mt + 29, mx + span, mt + 18); ctx.lineTo(mx + span * .85, top - 28); ctx.quadraticCurveTo(mx, top - 15, mx - span * .95, top - 28); ctx.closePath();
    } else if (id.sail === 'fin') {
      ctx.moveTo(mx, mt + 6); ctx.quadraticCurveTo(mx + dir * span * 1.4, mt + (top - mt) * .45, mx + dir * span * 1.1, top - 18); ctx.lineTo(mx, top - 18); ctx.closePath();
    } else if (id.sail === 'patched') {
      ctx.rect(mx - span, mt + 14, span * 2, top - mt - 38);
    } else {
      ctx.moveTo(mx - span, mt + 16); ctx.lineTo(mx + span, mt + 16);
      const bottom = top - 26; ctx.lineTo(mx + span, bottom);
      for (let k = 6; k >= 0; k--) ctx.lineTo(mx - span + span * 2 * k / 6, bottom - (k % 2 ? 9 : 0));
      ctx.closePath();
    }
    ctx.fill();
    if (id.sail === 'patched') { ctx.fillStyle = '#5a5240'; ctx.fillRect(mx - span * .6, mt + 22, span * .5, 10); ctx.fillRect(mx + span * .2, mt + 40, span * .55, 9); }
  });
  // Flag with the emblem at the main masthead.
  const main = sx + shipW * (enemy ? 1 - xs[Math.floor(xs.length / 2)] : xs[Math.floor(xs.length / 2)]);
  ctx.fillStyle = id.palette.flag; ctx.beginPath(); ctx.moveTo(main, mastTop); ctx.lineTo(main + dir * 34, mastTop + 3); ctx.lineTo(main + dir * 30, mastTop + 11); ctx.lineTo(main + dir * 34, mastTop + 20); ctx.lineTo(main, mastTop + 20); ctx.closePath(); ctx.fill();
  drawEmblem(ctx, id.emblem, main + dir * 15, mastTop + 10, 14, '#0b1e25', id.palette.flag);
  drawEmblem(ctx, id.emblem, sx + shipW * (enemy ? 1 - xs[0] : xs[0]), (mastTop + top) / 2 + 4, Math.min(40, (top - mastTop) * .3), id.palette.flag, id.palette.sail);
  if (id.hull === 'boxy' && top - mastTop > 40) {
    // Salvage crane: a boom off the stern with a hanging hook.
    const base = enemy ? sx + shipW - 18 : sx + 18, tip = base + dir * shipW * .22;
    ctx.strokeStyle = id.palette.edge; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(base, top - 4); ctx.lineTo(tip, mastTop + 24); ctx.stroke();
    ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tip, mastTop + 24); ctx.lineTo(tip, mastTop + 44); ctx.arc(tip - 3, mastTop + 44, 3, 0, Math.PI); ctx.stroke();
  }
  ctx.restore();
}
function hexagon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, dashed = false) {
  ctx.beginPath(); for (let i = 0; i <= 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; i ? ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  if (dashed) ctx.setLineDash([3, 4]); ctx.stroke(); ctx.setLineDash([]);
}
function grapple(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(0, s * .5);
  ctx.moveTo(-s * .8, 0); ctx.quadraticCurveTo(-s * .8, s, 0, s * .5); ctx.quadraticCurveTo(s * .8, s, s * .8, 0); ctx.stroke(); ctx.restore();
}
function crossedSwords(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - s, y + s); ctx.lineTo(x + s, y - s); ctx.moveTo(x + s, y + s); ctx.lineTo(x - s, y - s);
  ctx.moveTo(x - s * .9, y + s * .3); ctx.lineTo(x - s * .3, y + s * .9); ctx.moveTo(x + s * .9, y + s * .3); ctx.lineTo(x + s * .3, y + s * .9); ctx.stroke(); ctx.restore();
}
const POPUP_STYLE: Record<Popup['tone'], { bg: string; fg: string; edge: string }> = {
  damage: { bg: '#3a1414ee', fg: '#ffd2c4', edge: '#ff8a73' },
  danger: { bg: '#3a1414ee', fg: '#ffe0b0', edge: '#ffb35c' },
  ward: { bg: '#0f3329ee', fg: '#c9ffe6', edge: '#7fe0b1' },
  good: { bg: '#123020ee', fg: '#d5f5c8', edge: '#9be08a' },
  info: { bg: '#10262cee', fg: '#e5e6d2', edge: '#83a596' },
};

function fallbackRooms(ctx: Context, boxes: Box[]) {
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

function shipStatus(ctx: Context, c: Combat, boxes: Box[], compact: boolean, id: ShipIdentity) {
  const b = boxes[0], last = boxes[2], right = last.x + last.w;
  const ship = b.enemy ? c.enemy : c.player;
  const ghost = b.enemy && c.ghost;
  if (ship.ward > .1) {
    ctx.save(); ctx.globalAlpha = .10 + .14 * clamp(ship.ward / (b.enemy ? 12 : c.modifiers.wardCapacity));
    ctx.strokeStyle = ghost ? '#bcffe7' : '#8ccfb6'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse((b.x + right) / 2, b.y + b.h * .76, (right - b.x) * .54, b.h * 1.06, 0, Math.PI, fullCircle);
    ctx.stroke(); ctx.restore();
  } else {
    ctx.save(); ctx.strokeStyle = '#ffb35c88'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 9]);
    ctx.beginPath(); ctx.ellipse((b.x + right) / 2, b.y + b.h, (right - b.x) * .54, b.h * 1.22, 0, Math.PI, fullCircle);
    ctx.stroke(); ctx.restore();
  }
  const y = Math.max(10, b.y - Math.min(30, b.h * .63));
  // The shortest screens have one strip above the deck. There the enemy's name moves right of its
  // charge gauge, and ours gives way while a warning tab needs the space (the status bar names both).
  const shared = y + 2 > roomTab(b, 0).y, marked = incomingBroadside(c)?.room ?? 5;
  if (shared && !b.enemy && marked < 2) return;
  const x = b.x + (shared && b.enemy ? chargeTabWidth(b) + 4 : 0);
  drawEmblem(ctx, id.emblem, x + 6, y - 3, compact ? 11 : 14, id.palette.label);
  ctx.textAlign = 'left'; ctx.font = compact ? 'bold 9px ui-monospace, monospace' : 'bold 11px ui-monospace, monospace';
  lettering(ctx, id.label, x + 16, y, id.palette.label, right - x - 16);
}

function roomStatus(ctx: Context, c: Combat, b: Box, selected: Pirate | undefined, aim: boolean, hidden: number, compact: boolean, labels?: readonly string[]) {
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
  const size = labels ? clamp(Math.round(b.w / 11), 12, 17) : compact ? 10 : 11;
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
  if (selected && walking(selected) && selected.shipId === ship && selected.destination === b.index) {
    ctx.textAlign = 'right'; ctx.font = 'bold 9px ui-monospace, monospace';
    lettering(ctx, `${arrivalSeconds(c[ship].rooms, selected).toFixed(1)}s`, labelRight, b.y + 11, crewColor(c, selected));
    labelRight -= 25;
  }
  ctx.textAlign = 'left'; ctx.font = 'bold ' + size + (labels ? 'px system-ui, sans-serif' : 'px ui-monospace, monospace');
  lettering(ctx, labels?.[b.index] ?? ROOM_NAMES[b.index], b.x + 5, b.y + size + (labels ? 3 : 1), targeted ? '#ffe09b' : '#f0ecd7', labelRight - b.x - 7);
  if (r.breach > .01) {
    ctx.font = 'bold 14px serif'; lettering(ctx, '≋', right - 10, b.y + 25, '#9ee2e8');
  }
  const here = occupants(c, ship, b.index).filter(p => p.health > 0);
  if (here.some(p => p.faction === 'player') && here.some(p => p.faction === 'enemy')) {
    crossedSwords(ctx, right - 6, b.y + 20, 5, '#ffe0b0');
  }
  const barWidth = b.w - 8;
  ctx.fillStyle = '#10232a'; ctx.fillRect(b.x + 3, floor - 4, barWidth + 2, 3);
  ctx.fillStyle = r.health < 40 ? '#ec9c68' : '#82ad96';
  ctx.fillRect(b.x + 4, floor - 3, barWidth * r.health / 100, 1.5);
  if (capture.progress > 0 || capture.captured) {
    const color = '#ffcc76';
    ctx.fillStyle = color; ctx.fillRect(b.x + 4, floor - 7, barWidth * clamp(capture.progress / BOARDING.capture), 2);
    ctx.font = 'bold 9px ui-monospace, monospace';
    lettering(ctx, capture.captured ? '⚑ CAPTURED' : '⚑ Capturing…', b.x + 5, b.y + 23, color, b.w - 10);
  }
}

function muzzle(source: Box) {
  return source.muzzle ?? { x: source.x + source.w * (source.enemy ? .07 : .50), y: source.y + source.h * .58 };
}

function drawShot(ctx: Context, effect: Effect, boxes: Box[], reduced: boolean, hasVfx: boolean) {
  const source = boxes[effect.fromEnemy ? 6 : 0];
  const target = boxes[(effect.fromEnemy ? 0 : 6) + effect.room];
  const direction = effect.fromEnemy ? -1 : 1;
  const { x: startX, y: startY } = muzzle(source);
  const endX = target.x + target.w / 2, endY = target.y + target.h * .56;
  const age = reduced ? .6 : Math.max(0, 1.1 - effect.life), progress = clamp(age / .48);
  const point = (t: number) => ({
    x: startX + (endX - startX) * t,
    y: startY + (endY - startY) * t - Math.sin(t * Math.PI) * Math.min(30, source.h * .55),
  });
  ctx.save();
  if (!hasVfx && !source.muzzle && age < .34) {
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
  } else if (!hasVfx || effect.kind === 'dodge') {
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
  const warned = new Set<number>();
  for (const threat of playerThreats(c)) {
    // The broadside has its own marker, so a boarding badge in the same room never replaces it.
    if (threat.kind === 'aimed' || warned.has(threat.room)) continue;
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

/** Above an upper room, below a lower one. */
export function roomTab(b: Box, width: number) {
  return { x: b.x + (b.w - width) / 2, y: b.index < 3 ? Math.max(0, b.y - TAB.gap - TAB.h) : b.y + b.h + TAB.gap, w: width, h: TAB.h };
}
const chargeTabWidth = (b: Box) => Math.min(b.w, 92);
function reticle(ctx: Context, x: number, y: number, r: number, color: string) {
  ctx.strokeStyle = color; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, r * .62, 0, fullCircle);
  ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
}
function shield(ctx: Context, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x - r * .8, y - r); ctx.lineTo(x + r * .8, y - r); ctx.lineTo(x + r * .8, y + r * .1);
  ctx.quadraticCurveTo(x + r * .6, y + r * .8, x, y + r); ctx.quadraticCurveTo(x - r * .6, y + r * .8, x - r * .8, y + r * .1); ctx.closePath(); ctx.fill();
}

/** Corner brackets on the marked room and a labelled tab beside it (#43). `clock` is 0 for reduced motion. */
function drawIncoming(ctx: Context, threat: Threat, b: Box, clock: number) {
  const braced = !!threat.bracer && !threat.held, color = braced ? '#c9ffe6' : '#ffc861';
  // The brackets breathe outward on the combat clock, so a paused or reduced-motion marker holds still.
  const out = threat.held ? 0 : 1 + Math.sin(clock * 5);
  const arm = Math.min(13, b.w * .16), left = b.x + 1 - out, right = b.x + b.w - 1 + out, top = b.y + 1 - out, bottom = b.y + b.h - 1 + out;
  ctx.save(); ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  const corners = () => {
    ctx.beginPath();
    for (const [x, y, dx, dy] of [[left, top, 1, 1], [right, top, -1, 1], [left, bottom, 1, -1], [right, bottom, -1, -1]]) {
      ctx.moveTo(x + dx * arm, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * arm);
    }
    ctx.stroke();
  };
  ctx.strokeStyle = '#091b20'; ctx.lineWidth = 5; corners();
  ctx.strokeStyle = color; ctx.lineWidth = 2.5; corners();
  const label = threatBadge(threat);
  ctx.font = 'bold 10px ui-monospace, monospace';
  const tab = roomTab(b, Math.min(b.w + 4, ctx.measureText(label).width + 24)), middle = tab.y + tab.h / 2;
  ctx.fillStyle = '#091b20'; ctx.fillRect(tab.x, tab.y, tab.w, tab.h);
  ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.strokeRect(tab.x + .5, tab.y + .5, tab.w - 1, tab.h - 1);
  if (braced) shield(ctx, tab.x + 10, middle, 4, color); else reticle(ctx, tab.x + 10, middle, 4.5, color);
  ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(label, tab.x + 19, middle + .5, tab.w - 22);
  ctx.restore();
}

/** "✚ HEALING" under Quarters while anyone heals there (#50). An aimed broadside needs that tab, so then a cross follows the room's name, unless an arrival time is there. */
function drawHealing(ctx: Context, c: Combat, b: Box, aimed: boolean, selected: Pirate | undefined, compact: boolean) {
  const count = c.player.crew.filter(p => healingRate(c, p) > 0).length;
  if (!count) return;
  if (aimed) {
    if (selected && walking(selected) && selected.shipId === 'player' && selected.destination === b.index) return;
    ctx.save(); ctx.font = `bold ${compact ? 10 : 11}px ui-monospace, monospace`;
    const x = b.x + 5 + ctx.measureText(ROOM_NAMES[b.index]).width + 8; ctx.restore();
    drawHealSymbol(ctx, x, b.y + 8, 11); return;
  }
  const label = `HEALING${count > 1 ? ` ×${count}` : ''}`;
  ctx.save(); ctx.font = 'bold 10px ui-monospace, monospace';
  const tab = roomTab(b, Math.min(b.w + 4, ctx.measureText(label).width + 24)), middle = tab.y + tab.h / 2;
  ctx.fillStyle = '#091b20'; ctx.fillRect(tab.x, tab.y, tab.w, tab.h);
  ctx.strokeStyle = HEAL_INK; ctx.lineWidth = 1; ctx.strokeRect(tab.x + .5, tab.y + .5, tab.w - 1, tab.h - 1);
  drawHealSymbol(ctx, tab.x + 10, middle, 11);
  ctx.fillStyle = HEAL_INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(label, tab.x + 19, middle + .5, tab.w - 22);
  ctx.restore();
}

/** Enemy gun charge, always visible above the enemy Cannons. The notch is where the enemy picks a room. */
function drawEnemyCharge(ctx: Context, c: Combat, b: Box) {
  if (c.result) return;
  const stalled = c.boarding.capture.enemy[0].captured || c.enemy.power.cannons <= 0, aimed = incomingBroadside(c) !== null;
  const color = stalled ? '#9fb3a9' : aimed ? '#ffc861' : '#e0a08c';
  const tab = roomTab(b, chargeTabWidth(b)), middle = tab.y + tab.h / 2, x = b.x;
  const barX = x + 15, barW = tab.w - 15 - 30;
  ctx.save();
  ctx.fillStyle = '#091b20'; ctx.fillRect(x, tab.y, tab.w, tab.h);
  ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.strokeRect(x + .5, tab.y + .5, tab.w - 1, tab.h - 1);
  // A cannonball with a lit fuse.
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x + 7, middle + 1, 3, 0, fullCircle); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + 9, middle - 1); ctx.lineTo(x + 11.5, middle - 4); ctx.stroke();
  ctx.fillStyle = '#2d4446'; ctx.fillRect(barX, middle - 2.5, barW, 5);
  ctx.fillStyle = color; ctx.fillRect(barX, middle - 2.5, barW * clamp(c.enemy.charge), 5);
  ctx.fillStyle = '#f0ecd7'; ctx.fillRect(Math.round(barX + barW * aimThreshold(c)), middle - 4, 1, 8);
  ctx.font = 'bold 9px ui-monospace, monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
  ctx.fillText(stalled ? 'HELD' : `${Math.floor(clamp(c.enemy.charge) * 100)}%`, x + tab.w - 3, middle + .5, 26);
  ctx.restore();
}

export function drawBattle(canvas: HTMLCanvasElement, c: Combat, selected: number | string | null, aim: boolean, time = c.elapsed, options: DrawOptions = {}): Box[] {
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const boxes = (options.layout ?? layoutRooms)(w, h), ships = [boxes.slice(0, 6), boxes.slice(6)];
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

  const reduced = !!options.reducedMotion, vfx = options.vfx;
  const ids = options.identities ?? { player: 'wayward', enemy: c.ghost ? 'pale-sovereign' : 'black-fin' };
  const box = (ship: ShipId, room: number) => boxes[(ship === 'enemy' ? 6 : 0) + room];
  if (options.paintField) options.paintField(ctx, boxes);
  else {
    if (!drawSeaArt(ctx, w, h, waterline)) fallbackSea(ctx, w, h, waterline, clock);
    for (const rooms of ships) {
      const first = rooms[0], enemy = first.enemy, side = enemy ? 'enemy' : 'player';
      const id = SHIPS[ids[side]], ghost = id.id === 'pale-sovereign';
      const sx = first.x - 10, shipW = first.w * 3 + 28, top = first.y;
      const jolt = vfx ? shakeOffset(vfx, side, c.elapsed, reduced) : { x: 0, y: 0 };
      // Animate only the silhouette behind the cutaway. The interior and controls stay aligned.
      ctx.save(); ctx.translate(jolt.x, jolt.y);
      if (top > 72) rigging(ctx, id, sx, shipW, top, h, enemy, ghost);
      hull(ctx, id, sx, shipW, top, first.h, enemy);
      ctx.restore();
      if (!drawShipArt(ctx, rooms, enemy, ghost)) fallbackRooms(ctx, rooms);
      trim(ctx, id, sx, shipW, top);
    }
  }
  for (const b of boxes) {
    const ship = b.enemy ? 'enemy' : 'player';
    drawHazards(ctx, b, c[ship].rooms[b.index], c.boarding.capture[ship][b.index].captured, clock);
  }
  const hidden = drawCrew(ctx, c, boxes, selectedPirate, clock, options.marks, reduced, options.crewArt);
  for (const effect of c.effects) drawShot(ctx, effect, boxes, reduced, !!vfx);
  if (!options.cutawayLabels) {
    for (const rooms of ships) shipStatus(ctx, c, rooms, w < 750, SHIPS[ids[rooms[0].enemy ? 'enemy' : 'player']]);
  }
  for (const [i, box] of boxes.entries()) roomStatus(ctx, c, box, selectedPirate, aim, hidden[i], w < 750, options.cutawayLabels);
  // Grappling hooks: a dashed line while attaching, with the grapple travelling along it.
  for (const p of allCrew(c)) {
    const t = p.transit; if (t?.phase !== 'attachment' || t.retreat) continue;
    const from = box(t.originShip, t.originRoom), to = box(t.destinationShip, t.destinationRoom);
    const color = p.faction === 'enemy' ? '#ff8a73' : '#e9bb70';
    const fx = from.x + from.w / 2, fy = from.y + 8, tx = to.x + to.w / 2, ty = to.y + 8;
    ctx.save(); ctx.strokeStyle = color; ctx.setLineDash([4, 4]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.quadraticCurveTo((fx + tx) / 2, Math.min(fy, ty) - 26, tx, ty); ctx.stroke(); ctx.restore();
    const k = reduced ? 1 : 1 - t.remaining / BOARDING.attach, q = 1 - k;
    const gx = q * q * fx + 2 * q * k * (fx + tx) / 2 + k * k * tx, gy = q * q * fy + 2 * q * k * (Math.min(fy, ty) - 26) + k * k * ty;
    grapple(ctx, gx, gy - 2, 6, color);
  }
  if (vfx) drawEffects(ctx, vfx, box, c.elapsed, reduced, h < 145);
  drawEnemyCharge(ctx, c, boxes[6]);
  drawThreats(ctx, c, boxes);
  const aimed = playerThreats(c).find(t => t.kind === 'aimed');
  drawHealing(ctx, c, boxes[SICK_BAY.room], aimed?.room === SICK_BAY.room, selectedPirate, w < 750);
  if (aimed) drawIncoming(ctx, aimed, boxes[aimed.room], clock);
  return boxes;
}

function drawEffects(ctx: CanvasRenderingContext2D, vfx: VfxState, box: (ship: ShipId, room: number) => Box, now: number, reduced: boolean, small: boolean) {
  for (const b of vfx.bursts) {
    const room = box(b.ship, b.room);
    if (b.kind === 'muzzle' && room.muzzle) continue;
    drawBurst(ctx, b, room, progress(b.born, b.life, now), reduced);
  }
  // Pop-ups on top, stacked per room so simultaneous events stay legible.
  const stacks = new Map<string, number>();
  for (const p of [...vfx.popups].sort((a, b) => a.seq - b.seq)) {
    const key = `${p.ship}:${p.room}`, stack = stacks.get(key) ?? 0; stacks.set(key, stack + 1);
    const b = box(p.ship, p.room), m = popupMotion(p, now, reduced, stack), style = POPUP_STYLE[p.tone];
    if (m.alpha <= 0) continue;
    ctx.save(); ctx.globalAlpha = m.alpha;
    ctx.font = `bold ${small ? 10 : 12}px ui-monospace, monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = Math.min(b.w + 20, ctx.measureText(p.text).width + 10), th = small ? 14 : 17;
    const x = b.x + b.w / 2, y = b.y + b.h * .38 + m.dy;
    ctx.fillStyle = style.bg; ctx.strokeStyle = style.edge; ctx.lineWidth = 1;
    ctx.fillRect(x - tw / 2, y - th / 2, tw, th); ctx.strokeRect(x - tw / 2 + .5, y - th / 2 + .5, tw - 1, th - 1);
    ctx.fillStyle = style.fg; ctx.fillText(p.text, x, y + .5, b.w + 14);
    ctx.restore();
  }
}
function drawBurst(ctx: CanvasRenderingContext2D, b: Burst, box: Box, k: number, reduced: boolean) {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  ctx.save();
  switch (b.kind) {
    case 'muzzle': {
      const { x, y } = muzzle(box), r = reduced ? 9 : 6 + 14 * Math.sin(Math.min(1, k * 1.4) * Math.PI);
      ctx.globalAlpha = reduced ? 1 : 1 - k * .7; ctx.fillStyle = '#ffe3a1'; ctx.beginPath();
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, rr = i % 2 ? r * .45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
      if (!reduced) { ctx.fillStyle = 'rgba(190,200,190,.35)'; ctx.beginPath(); ctx.arc(x + (box.enemy ? -1 : 1) * k * 18, y - k * 10, 5 + k * 9, 0, 7); ctx.fill(); }
      break;
    }
    case 'splinter': {
      ctx.strokeStyle = '#d9b27c'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      if (reduced) { ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 5 : 11; ctx.lineTo(box.x + 14 + Math.cos(a) * r, box.y + box.h - 16 + Math.sin(a) * r); } ctx.closePath(); ctx.stroke(); break; }
      ctx.globalAlpha = 1 - k;
      for (let i = 0; i < 9; i++) { const a = i * 2.4 + b.seq, d = 6 + k * 30; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d + k * k * 14); ctx.lineTo(cx + Math.cos(a) * (d + 6), cy + Math.sin(a) * (d + 6) + k * k * 14); ctx.stroke(); }
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = Math.max(0, .6 - k * 2); ctx.lineWidth = 3; ctx.strokeRect(box.x + 1.5, box.y + 1.5, box.w - 3, box.h - 3);
      break;
    }
    case 'shimmer': {
      ctx.strokeStyle = '#9ff5cf'; ctx.lineWidth = 2;
      if (reduced) { hexagon(ctx, cx, cy, Math.min(box.w, box.h) * .42); break; }
      ctx.globalAlpha = 1 - k; hexagon(ctx, cx, cy, 8 + k * Math.min(box.w, box.h) * .5); ctx.globalAlpha = (1 - k) * .5; hexagon(ctx, cx, cy, 4 + k * Math.min(box.w, box.h) * .3);
      break;
    }
    case 'shatter': {
      ctx.strokeStyle = '#ffb35c'; ctx.fillStyle = '#c9ffe6'; ctx.lineWidth = 1.5;
      if (reduced) { hexagon(ctx, cx, cy, Math.min(box.w, box.h) * .42, true); break; }
      ctx.globalAlpha = 1 - k;
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + .3, d = 10 + k * 40, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d + k * k * 18;
        ctx.save(); ctx.translate(x, y); ctx.rotate(k * 6 + i); ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(4, 3); ctx.lineTo(-4, 3); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      break;
    }
    case 'spark': {
      if (reduced) break; // The persistent crossed swords carry the meaning.
      ctx.strokeStyle = '#fff2c2'; ctx.lineWidth = 1.5; ctx.globalAlpha = 1 - k;
      for (let i = 0; i < 7; i++) { const a = i * .9 + b.seq, d = 3 + k * 16; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * d, cy - 6 + Math.sin(a) * d); ctx.lineTo(cx + Math.cos(a) * (d + 4), cy - 6 + Math.sin(a) * (d + 4)); ctx.stroke(); }
      break;
    }
    case 'grapple': {
      ctx.globalAlpha = reduced ? 1 : 1 - k * .6; grapple(ctx, cx, box.y + 12, 7, '#ff8a73');
      if (!reduced) { ctx.strokeStyle = '#ff8a73'; ctx.globalAlpha = 1 - k; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, box.y + 12, 6 + k * 16, 0, 7); ctx.stroke(); }
      break;
    }
    case 'capture': {
      const y = box.y + 8 - (reduced ? 0 : (1 - k) * 8);
      ctx.strokeStyle = '#e9bb70'; ctx.fillStyle = '#e9bb70'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(box.x + box.w - 22, y + 22); ctx.lineTo(box.x + box.w - 22, y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(box.x + box.w - 22, y); ctx.lineTo(box.x + box.w - 9, y + 4); ctx.lineTo(box.x + box.w - 22, y + 9); ctx.closePath(); ctx.fill();
      break;
    }
  }
  ctx.restore();
}
