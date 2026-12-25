/**
 * Ship and pirate identity (#31). Every identity is carried by shape first:
 * hull silhouette, gunwale trim, sail cut and an emblem for ships; a badge
 * shape plus an initial for pirates. Colour only reinforces it, so a player
 * who cannot tell the palette apart can still find the Black Fin's ram or
 * Nell's circle among five crew. All art is original vector drawing: inline
 * SVG strings for the DOM and matching Canvas paths for the battlefield.
 */
import type { NodeKind } from './chart';
import type { JobKind } from './enemy-crew';

export type ShipIdentityId = 'wayward' | 'black-fin' | 'salvage' | 'pale-sovereign';
export type EmblemId = 'compass-anchor' | 'fin' | 'crossed-hooks' | 'bone-crown';
export type HullShape = 'round' | 'ram' | 'boxy' | 'spire';
export type SailCut = 'square' | 'fin' | 'patched' | 'tattered';
export type TrimStyle = 'rope' | 'teeth' | 'rivets' | 'bone';
export interface ShipIdentity {
  id: ShipIdentityId; name: string; label: string; epithet: string; emblem: EmblemId; glyph: string;
  hull: HullShape; sail: SailCut; trim: TrimStyle; masts: 1 | 2 | 3;
  palette: { hull: string; edge: string; sail: string; flag: string; label: string };
}
export const SHIPS: Readonly<Record<ShipIdentityId, ShipIdentity>> = {
  wayward: { id: 'wayward', name: 'The Wayward', label: 'THE WAYWARD • YOUR SHIP', epithet: 'round-bowed sloop · rope trim · compass-anchor flag', emblem: 'compass-anchor', glyph: '✦', hull: 'round', sail: 'square', trim: 'rope', masts: 1, palette: { hull: '#302f27', edge: '#7f6a48', sail: '#394440', flag: '#c7aa76', label: '#c7aa76' } },
  'black-fin': { id: 'black-fin', name: 'The Black Fin', label: 'THE BLACK FIN', epithet: 'ram-bowed brig · iron teeth · fin flag', emblem: 'fin', glyph: '◣', hull: 'ram', sail: 'fin', trim: 'teeth', masts: 2, palette: { hull: '#19332f', edge: '#497665', sail: '#244b45', flag: '#6db69c', label: '#8fd0b4' } },
  salvage: { id: 'salvage', name: 'The Black Fin salvage rig', label: 'BLACK FIN · SALVAGE RIG', epithet: 'patched box hull · rivets · crossed-hooks flag', emblem: 'crossed-hooks', glyph: '⚒', hull: 'boxy', sail: 'patched', trim: 'rivets', masts: 1, palette: { hull: '#2d2a22', edge: '#8a7a56', sail: '#3f3b2c', flag: '#d0b36b', label: '#d8c58f' } },
  'pale-sovereign': { id: 'pale-sovereign', name: 'The Pale Sovereign', label: 'THE PALE SOVEREIGN', epithet: 'spired ghost galleon · bone ribs · bone-crown flag', emblem: 'bone-crown', glyph: '♛', hull: 'spire', sail: 'tattered', trim: 'bone', masts: 3, palette: { hull: '#1d2b33', edge: '#9fb9c4', sail: '#2b3e48', flag: '#dfe9ea', label: '#d6e6ea' } },
};
/** Enemy identity is presentation only: chart data (and therefore saves) is unchanged. */
export function enemyIdentity(kind: NodeKind, depth: number): ShipIdentityId | null {
  if (kind === 'boss') return 'pale-sovereign';
  if (kind !== 'battle') return null;
  return depth >= 4 ? 'salvage' : 'black-fin';
}

// ---- emblems ---------------------------------------------------------------
/** Emblem paths on a 24×24 grid, shared by SVG and Canvas. */
const EMBLEM_PATHS: Record<EmblemId, { fill: string[]; stroke: string[] }> = {
  'compass-anchor': { fill: ['M12 1 L14 9 L22 12 L14 15 L12 23 L10 15 L2 12 L10 9 Z'], stroke: ['M12 7 V19', 'M7 15 Q12 21 17 15', 'M9 9 H15'] },
  fin: { fill: ['M4 18 Q9 4 19 2 Q14 9 16 18 Z'], stroke: ['M2 21 Q5 19 8 21 T14 21 T20 21 T23 21'] },
  'crossed-hooks': { fill: ['M10.5 10.5 h3 v3 h-3 Z'], stroke: ['M4 20 L18 6', 'M20 20 L6 6', 'M18 6 Q22 3 20 1', 'M6 6 Q2 3 4 1', 'M3 17 L7 21', 'M21 17 L17 21'] },
  'bone-crown': { fill: ['M3 11 L6 4 L9 9 L12 2 L15 9 L18 4 L21 11 Z', 'M6 12 H18 V18 Q12 23 6 18 Z'], stroke: [] },
};
const EMBLEM_HOLES: Partial<Record<EmblemId, string[]>> = { 'bone-crown': ['M9 15 m-1.6 0 a1.6 1.6 0 1 0 3.2 0 a1.6 1.6 0 1 0 -3.2 0', 'M15 15 m-1.6 0 a1.6 1.6 0 1 0 3.2 0 a1.6 1.6 0 1 0 -3.2 0'] };
export function emblemSvg(id: EmblemId, size = 18, title?: string): string {
  const e = EMBLEM_PATHS[id], holes = EMBLEM_HOLES[id] ?? [];
  const a11y = title ? `role="img" aria-label="${title.replace(/"/g, '')}"` : 'aria-hidden="true"';
  return `<svg class="emblem emblem-${id}" width="${size}" height="${size}" viewBox="0 0 24 24" ${a11y} focusable="false">${e.fill.map(d => `<path d="${d}" fill="currentColor"/>`).join('')}${holes.map(d => `<path d="${d}" fill="#0b1e25"/>`).join('')}${e.stroke.map(d => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`).join('')}</svg>`;
}
export function drawEmblem(ctx: CanvasRenderingContext2D, id: EmblemId, cx: number, cy: number, size: number, color: string, hole = '#0b1e25') {
  if (typeof Path2D === 'undefined') return;
  const e = EMBLEM_PATHS[id];
  ctx.save(); ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(size / 24, size / 24);
  ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (const d of e.fill) ctx.fill(new Path2D(d));
  ctx.fillStyle = hole; for (const d of EMBLEM_HOLES[id] ?? []) ctx.fill(new Path2D(d));
  for (const d of e.stroke) ctx.stroke(new Path2D(d));
  ctx.restore();
}

// ---- pirate marks ------------------------------------------------------------
export type MarkShape = 'triangle' | 'circle' | 'diamond' | 'square' | 'star';
export const MARK_SHAPES: readonly MarkShape[] = ['triangle', 'circle', 'diamond', 'square', 'star'];
export const MARK_GLYPH: Readonly<Record<MarkShape, string>> = { triangle: '▲', circle: '●', diamond: '◆', square: '■', star: '★' };
export const MARK_NAME: Readonly<Record<MarkShape, string>> = { triangle: 'triangle', circle: 'circle', diamond: 'diamond', square: 'square', star: 'star' };
/** The original crew keep their marks; recruits take the first free one. */
export const HOME_MARKS: Readonly<Record<string, MarkShape>> = { rook: 'triangle', nell: 'circle', vesper: 'diamond' };
const RECRUIT_ORDER: readonly MarkShape[] = ['square', 'star', 'circle', 'triangle', 'diamond'];
export interface PirateMark { shape: MarkShape; initial: string; glyph: string; label: string }

/**
 * One distinct mark per pirate. `fixed` carries marks already recorded for
 * this voyage (so a departure never reshuffles the others); everyone else is
 * assigned deterministically in roster order.
 */
export function assignMarks(crew: readonly { id: string }[], fixed: ReadonlyMap<string, MarkShape> = new Map()): Map<string, MarkShape> {
  const out = new Map<string, MarkShape>(), used = new Set<MarkShape>();
  for (const p of crew) { const m = fixed.get(p.id); if (m && !used.has(m)) { out.set(p.id, m); used.add(m); } }
  for (const p of crew) {
    if (out.has(p.id)) continue;
    const home = HOME_MARKS[p.id];
    const shape = home && !used.has(home) ? home : RECRUIT_ORDER.find(s => !used.has(s)) ?? MARK_SHAPES[out.size % MARK_SHAPES.length];
    out.set(p.id, shape); used.add(shape);
  }
  return out;
}
export function initialOf(name: string): string { const ch = [...name.trim()].find(c => /\p{L}|\p{N}/u.test(c)); return (ch ?? '?').toUpperCase(); }
export function pirateMark(name: string, shape: MarkShape): PirateMark {
  const initial = initialOf(name);
  return { shape, initial, glyph: MARK_GLYPH[shape], label: `${MARK_NAME[shape]} mark ${initial}` };
}
const MARK_PATH: Record<MarkShape, string> = {
  triangle: 'M12 2 L23 21 H1 Z',
  circle: 'M12 1.5 A10.5 10.5 0 1 1 11.99 1.5 Z',
  diamond: 'M12 1 L23 12 L12 23 L1 12 Z',
  square: 'M2.5 2.5 H21.5 V21.5 H2.5 Z',
  star: 'M12 1 L14.9 8.6 L23 9 L16.7 14.1 L18.8 22 L12 17.6 L5.2 22 L7.3 14.1 L1 9 L9.1 8.6 Z',
};
const MARK_TEXT_Y: Record<MarkShape, number> = { triangle: 18.5, circle: 16.2, diamond: 16.2, square: 16.2, star: 16.6 };
/** Badge used on crew cards and inspectors; `currentColor` keeps it themeable. */
export function markSvg(mark: PirateMark, size = 22): string {
  const fontSize = mark.shape === 'triangle' || mark.shape === 'star' ? 9 : 11;
  return `<svg class="mark mark-${mark.shape}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${MARK_PATH[mark.shape]}" fill="currentColor" stroke="#071820" stroke-width="1.2" stroke-linejoin="round"/><text x="12" y="${MARK_TEXT_Y[mark.shape]}" text-anchor="middle" font-family="ui-monospace,monospace" font-weight="700" font-size="${fontSize}" fill="#071820">${escapeXml(mark.initial)}</text></svg>`;
}
const escapeXml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export function drawMark(ctx: CanvasRenderingContext2D, mark: PirateMark, cx: number, cy: number, size: number, fill: string) {
  ctx.save(); ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(size / 24, size / 24);
  ctx.fillStyle = fill; ctx.strokeStyle = '#071820'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
  if (typeof Path2D !== 'undefined') { const path = new Path2D(MARK_PATH[mark.shape]); ctx.fill(path); ctx.stroke(path); }
  else { ctx.fillRect(2, 2, 20, 20); }
  ctx.fillStyle = '#071820'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${mark.shape === 'triangle' || mark.shape === 'star' ? 10 : 13}px ui-monospace, monospace`;
  ctx.fillText(mark.initial, 12, MARK_TEXT_Y[mark.shape] + 1);
  ctx.restore();
}
/** Enemy boarders share one spiked badge that no crew mark resembles. */
export function drawEnemyBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, fill: string) {
  ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = fill; ctx.strokeStyle = '#071820'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) { const r = i % 2 ? size * .22 : size * .5, a = i * Math.PI / 8; i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(r, 0); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#071820'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-size * .16, -size * .16); ctx.lineTo(size * .16, size * .16); ctx.moveTo(size * .16, -size * .16); ctx.lineTo(-size * .16, size * .16); ctx.stroke();
  ctx.restore();
}

// ---- enemy jobs (#47) ---------------------------------------------------------
/** What an enemy pirate is doing, on a 24×24 grid. One colour for all: only the shape carries the meaning. */
export const JOB_SYMBOL: Readonly<Record<JobKind, { name: string; fill?: string; stroke?: string }>> = {
  repel: { name: 'crossed swords', stroke: 'M5 5 L19 19 M19 5 L5 19 M4 14 L10 20 M20 14 L14 20' },
  fire: { name: 'flame', fill: 'M13 1 C14 7 20 9 20 15.5 A8 7.5 0 0 1 4 15.5 C4 11.5 7 10 7 6 C9.5 7 10.5 9 10.5 10.5 C12.5 8 13.5 5 13 1 Z' },
  breach: { name: 'waves', stroke: 'M3 9 Q7.5 3 12 9 T21 9 M3 18 Q7.5 12 12 18 T21 18' },
  repair: { name: 'hammer', fill: 'M4 3 H17 L21 7 V10 H4 Z M10 10 H14.5 V22 H10 Z' },
  post: { name: 'eye', stroke: 'M2 12 Q12 2 22 12 Q12 22 2 12 Z', fill: 'M12 8.5 A3.5 3.5 0 1 1 11.99 8.5 Z' },
  rest: { name: 'letter Z', stroke: 'M6 5 H18 L6 19 H18' },
};
const JOB_INK = '#fff3d2', JOB_PLATE = '#071820';
export function jobSvg(kind: JobKind, size = 16): string {
  const { fill, stroke } = JOB_SYMBOL[kind];
  return `<svg class="job-symbol" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${fill ? `<path d="${fill}" fill="currentColor"/>` : ''}${stroke ? `<path d="${stroke}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>` : ''}</svg>`;
}
export function drawJobSymbol(ctx: CanvasRenderingContext2D, kind: JobKind, cx: number, cy: number, size: number) { drawSymbol(ctx, JOB_SYMBOL[kind], cx, cy, size, JOB_INK); }
/** A pirate healing in Quarters (#50): a solid cross, a shape no job symbol or crew mark uses. */
export const HEAL_SYMBOL = { name: 'cross', fill: 'M8.5 2 H15.5 V8.5 H22 V15.5 H15.5 V22 H8.5 V15.5 H2 V8.5 H8.5 Z' } as const;
export const HEAL_INK = '#b6f7c4';
export function drawHealSymbol(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) { drawSymbol(ctx, HEAL_SYMBOL, cx, cy, size, HEAL_INK); }
function drawSymbol(ctx: CanvasRenderingContext2D, { fill, stroke }: { fill?: string; stroke?: string }, cx: number, cy: number, size: number, ink: string) {
  const inner = size - 3;
  ctx.save(); ctx.fillStyle = JOB_PLATE; ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
  ctx.translate(cx - inner / 2, cy - inner / 2); ctx.scale(inner / 24, inner / 24);
  ctx.fillStyle = ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.lineCap = 'round';
  if (typeof Path2D !== 'undefined') { if (fill) ctx.fill(new Path2D(fill)); if (stroke) ctx.stroke(new Path2D(stroke)); }
  ctx.restore();
}
