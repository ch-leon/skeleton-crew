import { occupants, allCrew, BOARDING, type ShipId } from './boarding';
import { type Combat, type Ship, ROOM_NAMES, type Pirate } from './combat';
import { playerThreats, threatBadge } from './threats';
import { drawEmblem, drawEnemyBadge, drawMark, pirateMark, SHIPS, type MarkShape, type ShipIdentity, type ShipIdentityId } from './identity';
import { popupMotion, progress, shakeOffset, type Burst, type Popup, type VfxState } from './vfx';

export interface DrawOptions {
  reducedMotion?: boolean;
  /** Ship identities; default Wayward against the Black Fin (or the Pale Sovereign in a ghost battle). */
  identities?: { player: ShipIdentityId; enemy: ShipIdentityId };
  /** Each owned pirate's mark, shared with the crew cards. */
  marks?: ReadonlyMap<string, MarkShape>;
  /** Transient effects; persistent cues are drawn from the combat state regardless. */
  vfx?: VfxState;
}
export interface Box { x: number; y: number; w: number; h: number; enemy: boolean; index: number }
export const colors = ['#e9bb70', '#8fe6bd', '#82bbcf', '#cf9ce0', '#eaa89b'];
export function skull(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color = '#c9d5c8') {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 24, s / 24); ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(0, -2, 10, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-6, 3, 12, 7);
  ctx.fillStyle = '#10252b'; ctx.beginPath(); ctx.ellipse(-4, -2, 2.6, 3, -.2, 0, 7); ctx.ellipse(4, -2, 2.6, 3, .2, 0, 7); ctx.fill();
  ctx.fillRect(-3, 7, 1, 4); ctx.fillRect(2, 7, 1, 4); ctx.restore();
}
const MARK_FALLBACK: MarkShape[] = ['triangle', 'circle', 'diamond', 'square', 'star'];
function pirate(ctx: CanvasRenderingContext2D, p: Pirate, index: number, x: number, y: number, selected: boolean, mark: MarkShape | undefined) {
  ctx.save(); ctx.translate(x, y); ctx.globalAlpha = p.health <= 0 ? .3 : p.travel > 0 ? .6 : 1;
  const tint = p.faction === 'enemy' ? '#ed9180' : colors[index % colors.length];
  if (selected) {
    // Selection is a shape, not just a colour: a doubled dashed ring and a pointer.
    ctx.strokeStyle = '#f4e3b5'; ctx.lineWidth = 2; ctx.setLineDash([4, 2]); ctx.beginPath(); ctx.ellipse(0, 2, 14, 17, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#f4e3b5'; ctx.beginPath(); ctx.moveTo(-5, -23); ctx.lineTo(5, -23); ctx.lineTo(0, -17); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = tint; ctx.beginPath(); ctx.arc(0, -5, 5, 0, 7); ctx.fill();
  ctx.fillStyle = '#142831'; ctx.fillRect(-7, -10, 14, 3); ctx.fillRect(-4, -13, 8, 4); ctx.fillRect(-1, -6, 5, 2);
  // Torso carries the identity badge: a mark with an initial for crew, a spiked badge for enemies.
  if (p.faction === 'enemy') drawEnemyBadge(ctx, 0, 7, 15, tint);
  else drawMark(ctx, pirateMark(p.name, mark ?? MARK_FALLBACK[index % 5]), 0, 7, 15, tint);
  ctx.fillStyle = p.faction === 'enemy' ? '#ed9180' : '#a4bab4';
  if (p.faction === 'enemy') { ctx.beginPath(); ctx.moveTo(9, -5); ctx.lineTo(14, 0); ctx.lineTo(9, 5); ctx.lineTo(4, 0); ctx.fill(); } else { ctx.fillRect(9, -4, 5, 5); }
  ctx.fillStyle = '#a4bab4'; ctx.fillRect(-4, 14, 3, 3); ctx.fillRect(2, 14, 3, 3);
  if (p.health <= 0) { ctx.globalAlpha = 1; ctx.strokeStyle = '#ffd2c4'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, -2); ctx.lineTo(6, 12); ctx.moveTo(6, -2); ctx.lineTo(-6, 12); ctx.stroke(); }
  ctx.restore();
}
/** Room rectangles in CSS pixels; the DOM hit targets use exactly these boxes. */
export function layoutRooms(w: number, h: number): Box[] {
  const boxes: Box[] = [], shipW = Math.min(w * .425, 520), roomW = (shipW - 28) / 3;
  const roomH = Math.max(44, Math.min(76, (h - 82) / 2));
  const top = h - roomH * 2 - (h < 145 ? 13 : 32);
  for (const enemy of [false, true]) {
    const sx = enemy ? w - shipW - w * .025 : w * .025;
    for (let i = 0; i < 6; i++) boxes.push({ x: sx + 10 + (i % 3) * (roomW + 3), y: top + Math.floor(i / 3) * (roomH + 3), w: roomW, h: roomH, enemy, index: i });
  }
  return boxes;
}
/** Which way a ship's bow points: the two ships face each other across the gap. */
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

export function drawBattle(canvas: HTMLCanvasElement, c: Combat, selected: number | string | null, aim: boolean, time: number, options: DrawOptions = {}): Box[] {
  const selectedPirate = typeof selected === 'string' ? allCrew(c).find(p => p.id === selected) : selected === null ? undefined : c.player.crew[selected];
  const rect = canvas.getBoundingClientRect(), w = rect.width, h = rect.height;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  let context: CanvasRenderingContext2D | null = null;
  try { context = canvas.getContext('2d'); } catch { context = null; }
  if (!context || typeof context.setTransform !== 'function') return layoutRooms(w, h);
  const ctx = context;
  const reduced = !!options.reducedMotion, now = c.elapsed, vfx = options.vfx;
  const ids = options.identities ?? { player: 'wayward', enemy: c.ghost ? 'pale-sovereign' : 'black-fin' };
  // Reduced motion: still frame for waves and flames; projectiles land without an arc.
  if (reduced) time = 0;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sky = ctx.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#0b2029'); sky.addColorStop(.7, '#102f36'); sky.addColorStop(1, '#071c26'); ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  // Sparse stars, moon and banks of sea mist, drawn without downloaded assets.
  for (let i = 0; i < 47; i++) { const x = (i * 137.3 + 29) % w, y = (i * 61.1 + 8) % (h * .48); ctx.fillStyle = `rgba(187,220,208,${.1 + i % 4 * .05})`; ctx.fillRect(x, y, 1, 1); }
  ctx.fillStyle = '#bdd7bf'; ctx.shadowColor = '#9ad2b3'; ctx.shadowBlur = 25; ctx.beginPath(); ctx.arc(w * .52, h * .15, Math.min(23, h * .07), 0, 7); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = '#0c252d'; ctx.beginPath(); ctx.arc(w * .535, h * .13, Math.min(22, h * .067), 0, 7); ctx.fill();
  const layout = layoutRooms(w, h);
  const boxes: Box[] = [], shipW = Math.min(w * .425, 520);
  const roomH = Math.max(44, Math.min(76, (h - 82) / 2));
  const top = h - roomH * 2 - (h < 145 ? 13 : 32);
  const small = h < 145;
  const box = (ship: ShipId, room: number) => layout.find(b => b.enemy === (ship === 'enemy') && b.index === room)!;
  // Distant rocks and water.
  ctx.fillStyle = '#0a2028'; ctx.beginPath(); ctx.moveTo(w * .42, h - 28); ctx.lineTo(w * .48, h * .62); ctx.lineTo(w * .51, h * .76); ctx.lineTo(w * .55, h * .52); ctx.lineTo(w * .62, h - 20); ctx.fill();
  const waterline = top + roomH + roomH * .65;
  for (let row = 0; row < 7; row++) {
    ctx.strokeStyle = row % 2 ? '#1d4149' : '#193840'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 0; x <= w; x += 8) { const y = waterline + row * 11 + Math.sin(x * .028 + time * .4 + row) * 2; x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke();
  }
  const contested = (ship: ShipId, room: number) => {
    const here = allCrew(c).filter(p => p.health > 0 && p.shipId === ship && p.room === room && p.transit?.phase !== 'crossing');
    return here.some(p => p.faction === 'player') && here.some(p => p.faction === 'enemy');
  };
  function ship(s: Ship, enemy: boolean) {
    const sx = enemy ? w - shipW - w * .025 : w * .025;
    const sid: ShipId = enemy ? 'enemy' : 'player', id = SHIPS[enemy ? ids.enemy : ids.player];
    // The struck ship's backdrop (hull, rigging) jolts; rooms and their hit targets never move.
    const jolt = vfx ? shakeOffset(vfx, sid, now, reduced) : { x: 0, y: 0 };
    ctx.save(); ctx.translate(jolt.x, jolt.y);
    if (top > 72) rigging(ctx, id, sx, shipW, top, h, enemy, id.id === 'pale-sovereign');
    hull(ctx, id, sx, shipW, top, roomH, enemy);
    trim(ctx, id, sx, shipW, top);
    ctx.restore();
    // Name plate: emblem badge plus the ship's name, at every screen size.
    const fontPx = small ? 9 : 11, badge = small ? 11 : 14, labelY = top - (small ? 7 : 13);
    drawEmblem(ctx, id.emblem, sx + 12 + badge / 2, labelY - fontPx * .35, badge, id.palette.label);
    ctx.font = `600 ${fontPx}px ui-monospace, monospace`; ctx.textAlign = 'left'; ctx.fillStyle = id.palette.label;
    ctx.fillText(id.label, sx + 16 + badge, labelY);
    for (let i = 0; i < 6; i++) {
      const b = layout.find(l => l.enemy === enemy && l.index === i)!, { x, y } = b, rw = b.w, rh = b.h;
      const r = s.rooms[i]; boxes.push(b);
      const targeted = enemy && c.target === i;
      ctx.fillStyle = enemy ? '#142e2e' : '#172e33'; ctx.fillRect(x, y, rw, rh);
      // Wood beams.
      ctx.strokeStyle = enemy ? '#27433a' : '#2a3c3a'; ctx.lineWidth = 1;
      for (let j = 1; j < 4; j++) { ctx.beginPath(); ctx.moveTo(x, y + rh * j / 4); ctx.lineTo(x + rw, y + rh * j / 4); ctx.stroke(); }
      if (r.health < 65) { ctx.strokeStyle = '#8b7055'; ctx.beginPath(); ctx.moveTo(x + rw * .7, y + 3); ctx.lineTo(x + rw * .6, y + 13); ctx.lineTo(x + rw * .75, y + 24); ctx.stroke(); }
      if (r.water > .01) { ctx.fillStyle = '#327e9c80'; ctx.fillRect(x, y + rh * (1 - r.water), rw, rh * r.water); }
      if (r.fire > .01) {
        // Persistent while the room burns; the flicker is motion only.
        const flicker = reduced ? 1 : .75 + .25 * Math.sin(time * 13 + i * 2.1);
        ctx.fillStyle = `rgba(242,152,69,${(.3 + r.fire * .15) * flicker})`; ctx.fillRect(x, y, rw, rh); ctx.fillStyle = '#ffb65e';
        for (let f = 0; f < 3; f++) { const fx = x + rw * (.25 + f * .25), fy = y + rh - 7; ctx.beginPath(); ctx.moveTo(fx - 5, fy); ctx.quadraticCurveTo(fx - 9, fy - 9, fx + Math.sin(time * 5 + f) * 4, fy - 16 - r.fire * 10 * flicker); ctx.quadraticCurveTo(fx + 10, fy - 6, fx + 5, fy); ctx.fill(); }
        if (!reduced) { ctx.fillStyle = '#ffd59a'; for (let e = 0; e < 4; e++) { const t = (time * .9 + e * .27) % 1; ctx.fillRect(x + rw * (.15 + .23 * e) + Math.sin(time * 3 + e) * 3, y + rh - 8 - t * rh * .7, 2, 2); } }
      }
      ctx.strokeStyle = targeted ? '#e7ad68' : selectedPirate?.shipId === sid && selectedPirate.destination === i ? colors[c.player.crew.indexOf(selectedPirate) % colors.length] : enemy && aim ? '#71b593' : '#40524c'; ctx.lineWidth = targeted ? 2 : 1; ctx.strokeRect(x + .5, y + .5, rw - 1, rh - 1);
      ctx.fillStyle = enemy ? '#a3c4b1' : '#ccd3bf'; ctx.font = `${w < 750 ? 10 : 12}px ui-monospace, monospace`; ctx.textAlign = 'left';
      ctx.fillText(ROOM_NAMES[i], x + 6, y + 14);
      ctx.fillStyle = '#354c48'; ctx.fillRect(x + 5, y + rh - 5, rw - 10, 2); ctx.fillStyle = r.health < 40 ? '#df8f68' : '#83a596'; ctx.fillRect(x + 5, y + rh - 5, (rw - 10) * r.health / 100, 2);
      const capture = c.boarding.capture[sid][i];
      if (capture.progress > 0 || capture.captured) {
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, rw, rh); ctx.clip(); ctx.strokeStyle = '#e9bb70'; ctx.lineWidth = 2;
        if (capture.captured) for (let n = -rh; n < rw; n += 12) { ctx.beginPath(); ctx.moveTo(x + n, y + rh); ctx.lineTo(x + n + rh, y); ctx.stroke(); }
        ctx.fillStyle = '#e9bb70'; ctx.fillRect(x, y + rh - 9, rw * capture.progress / BOARDING.capture, 3); ctx.restore();
        ctx.fillStyle = '#e9bb70'; ctx.font = '11px ui-monospace, monospace'; ctx.fillText(capture.captured ? '⚑ CAPTURED' : '⚑ Capturing…', x + 5, y + 28);
      }
      const crew = occupants(c, sid, i);
      const shown = crew.length > 3 ? 2 : crew.length;
      crew.slice(0, shown).forEach((p, ci) => pirate(ctx, p, Math.max(0, c.player.crew.indexOf(p)), x + rw * (ci + 1) / (shown + 1), y + rh * .58, selectedPirate?.id === p.id, options.marks?.get(p.id)));
      if (crew.length > 3) { ctx.fillStyle = '#d5dfcd'; ctx.font = 'bold 11px monospace'; ctx.fillText(`+${crew.length - shown} more · tap again`, x + 5, y + rh - 10, rw - 8); }
      if (r.breach > .01) { ctx.fillStyle = '#93cfe0'; ctx.font = 'bold 16px serif'; ctx.fillText('≋', x + rw - 19, y + 29); }
      // Melee persists as crossed swords while both sides hold the room.
      if (contested(sid, i)) crossedSwords(ctx, x + rw - 12, y + 12, 5, '#ffe0b0');
      if (targeted) { ctx.strokeStyle = '#e7ad68'; ctx.beginPath(); ctx.arc(x + rw - 12, y + 12, 5, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + rw - 20, y + 12); ctx.lineTo(x + rw - 4, y + 12); ctx.moveTo(x + rw - 12, y + 4); ctx.lineTo(x + rw - 12, y + 20); ctx.stroke(); }
    }
    // Ward arc around the ship, kept outside the rooms. A broken ward stays drawn as a dashed, gapped arc.
    const cx = sx + shipW / 2, cy = top + roomH;
    if (s.ward > .1) { ctx.strokeStyle = `rgba(127,224,177,${.12 + s.ward / 35})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, cy, shipW * .51, roomH * 1.22, 0, Math.PI, Math.PI * 2); ctx.stroke(); }
    else { ctx.save(); ctx.strokeStyle = 'rgba(255,179,92,.55)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 9]); ctx.beginPath(); ctx.ellipse(cx, cy, shipW * .51, roomH * 1.22, 0, Math.PI, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  }
  ship(c.player, false); ship(c.enemy, true);
  // Boarding threats stay readable on the canvas itself: the threatened room is
  // outlined and labelled, and an attached hook draws its line before arrival.
  for (const t of playerThreats(c)) {
    const b = boxes.find(x => !x.enemy && x.index === t.room)!;
    ctx.save(); ctx.strokeStyle = '#ff8a73'; ctx.lineWidth = 3; ctx.setLineDash(t.kind === 'hook' || t.kind === 'crossing' ? [6, 4] : []);
    ctx.strokeRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3); ctx.setLineDash([]);
    const label = threatBadge(t); ctx.font = 'bold 10px ui-monospace, monospace';
    const tw = Math.min(b.w - 6, ctx.measureText(label).width + 8);
    ctx.fillStyle = '#3a1414e6'; ctx.fillRect(b.x + 3, b.y + b.h - 19, tw, 14);
    ctx.fillStyle = '#ffd2c4'; ctx.textAlign = 'left'; ctx.fillText(label, b.x + 7, b.y + b.h - 8, b.w - 12);
    ctx.restore();
  }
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
  for (const p of allCrew(c)) {
    const t = p.transit; if (t?.phase !== 'crossing') continue;
    const from = box(t.originShip, t.originRoom), to = box(t.destinationShip, t.destinationRoom);
    const k = reduced ? .5 : 1 - t.remaining / BOARDING.cross;
    ctx.strokeStyle = p.faction === 'enemy' ? '#ed9180' : '#e9bb70'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(from.x + from.w / 2, from.y + from.h / 2); ctx.lineTo(to.x + to.w / 2, to.y + to.h / 2); ctx.stroke();
    pirate(ctx, p, Math.max(0, c.player.crew.indexOf(p)), from.x + from.w / 2 + (to.x + to.w / 2 - from.x - from.w / 2) * k, from.y + from.h / 2 + (to.y + to.h / 2 - from.y - from.h / 2) * k, selectedPirate?.id === p.id, options.marks?.get(p.id));
  }
  // Cannon shots with a short trail; the landing is announced by a pop-up.
  for (const e of c.effects) {
    const target = boxes.find(b => b.enemy === !e.fromEnemy && b.index === e.room)!;
    const source = boxes.find(b => b.enemy === e.fromEnemy && b.index === 0)!;
    const k = reduced ? 1 : Math.min(1, (1.1 - e.life) * 5);
    const at = (q: number) => ({ x: source.x + source.w / 2 + (target.x + target.w / 2 - source.x - source.w / 2) * q, y: source.y + source.h / 2 + (target.y + target.h / 2 - source.y - source.h / 2) * q - Math.sin(q * Math.PI) * 25 });
    const color = e.kind === 'ward' ? '#a0ffd0' : '#f5c27f';
    if (k < 1) for (let n = 4; n >= 1; n--) { const q = Math.max(0, k - n * .045), pt = at(q); ctx.fillStyle = `rgba(245,194,127,${.5 - n * .1})`; ctx.beginPath(); ctx.arc(pt.x, pt.y, 4 - n * .6, 0, 7); ctx.fill(); }
    const pt = at(k);
    ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = reduced ? 0 : 13; ctx.beginPath(); ctx.arc(pt.x, pt.y, k < 1 ? 4 : reduced ? 6 : e.life * 14, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
  }
  if (vfx) drawEffects(ctx, vfx, box, now, reduced, small);
  return boxes;
}

function drawEffects(ctx: CanvasRenderingContext2D, vfx: VfxState, box: (ship: ShipId, room: number) => Box, now: number, reduced: boolean, small: boolean) {
  for (const b of vfx.bursts) drawBurst(ctx, b, box(b.ship, b.room), progress(b.born, b.life, now), reduced);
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
      // Flash on the outboard edge of the Cannons room that faces the enemy.
      const x = box.enemy ? box.x - 2 : box.x + box.w + 2, y = box.y + box.h * .45, r = reduced ? 9 : 6 + 14 * Math.sin(Math.min(1, k * 1.4) * Math.PI);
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
