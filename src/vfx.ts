/**
 * Transient combat effects (#31): muzzle flashes, splinters, ward shimmer and
 * shatter, grapple bites, sword sparks, capture flags and floating pop-ups.
 *
 * Effects are built from the combat cue log and aged on the combat clock, so
 * they freeze (and stay readable) while the battle is paused and never replay.
 * They are drawn on the battle canvas, which sits beneath the DOM hit targets
 * and takes no pointer events: no effect can cover, block or move a room.
 * Persistent state (fire, breach, capture, threats, ward) is drawn from the
 * simulation every frame, so it remains when these effects expire.
 *
 * Reduced motion: no shake, no particles or travel; pop-ups and badges are
 * shown in place, at full opacity, for the same duration.
 */
import { CueReader, type Cue } from './cues';
import type { Combat } from './combat';
import type { ShipId } from './boarding';

export type PopupTone = 'damage' | 'ward' | 'danger' | 'good' | 'info';
export interface Popup { seq: number; ship: ShipId; room: number; text: string; tone: PopupTone; born: number; life: number }
export type BurstKind = 'muzzle' | 'splinter' | 'shimmer' | 'shatter' | 'spark' | 'grapple' | 'capture';
export interface Burst { seq: number; kind: BurstKind; ship: ShipId; room: number; born: number; life: number }
export const VFX = { popupLife: 1.6, popupRise: 22, maxPopups: 10, shake: .3, shakePx: 3 } as const;
const BURST_LIFE: Record<BurstKind, number> = { muzzle: .35, splinter: .6, shimmer: .55, shatter: .8, spark: .5, grapple: .7, capture: 1 };

export class VfxState {
  popups: Popup[] = [];
  bursts: Burst[] = [];
  shakeUntil: Record<ShipId, number> = { player: -1, enemy: -1 };
  private reader = new CueReader();
  /** Reads new cues from this combat (never the same cue twice) and turns them into effects. */
  update(c: Combat) { this.ingest(this.reader.read(c)); this.prune(c.elapsed); }
  ingest(cues: Cue[]) {
    for (const cue of cues) {
      const popup = (text: string, tone: PopupTone) => this.popups.push({ seq: cue.seq, ship: cue.ship, room: cue.room, text, tone, born: cue.at, life: VFX.popupLife });
      const burst = (kind: BurstKind, ship = cue.ship, room = cue.room) => this.bursts.push({ seq: cue.seq, kind, ship, room, born: cue.at, life: BURST_LIFE[kind] });
      const n = Math.round(cue.amount ?? 0);
      switch (cue.kind) {
        case 'cannon': burst('muzzle', cue.ship, 0); break;
        case 'impact': popup(`−${n} HULL`, 'damage'); burst('splinter'); this.shakeUntil[cue.ship] = cue.at + VFX.shake; break;
        case 'ward-hit': popup(`◇ −${n} WARDED`, 'ward'); burst('shimmer'); break;
        case 'ward-break': popup('◇ WARD BROKEN', 'danger'); burst('shatter'); break;
        case 'dodge': popup('≋ EVADED', 'info'); break;
        case 'ignite': popup('▲ FIRE!', 'danger'); break;
        case 'extinguish': if (cue.ship === 'player') popup('✓ FIRE OUT', 'good'); break;
        case 'sealed': if (cue.ship === 'player') popup('✓ SEALED', 'good'); break;
        case 'hook': popup(cue.faction === 'enemy' ? '⚠ HOOK!' : '⚓ HOOK SET', cue.faction === 'enemy' ? 'danger' : 'info'); burst('grapple'); break;
        case 'land': popup(`${cue.who ?? 'Boarder'} BOARDS`, cue.faction === 'enemy' ? 'danger' : 'info'); break;
        case 'clash': popup('⚔ CLASH', 'info'); burst('spark'); break;
        case 'down': popup(`✖ ${cue.who ?? 'Pirate'} DOWN`, cue.faction === 'player' ? 'danger' : 'good'); break;
        case 'captured': popup('⚑ CAPTURED', cue.ship === 'player' ? 'danger' : 'good'); burst('capture'); break;
        case 'recaptured': popup('⚑ RETAKEN', cue.ship === 'player' ? 'good' : 'info'); break;
        default: break;
      }
    }
    if (this.popups.length > VFX.maxPopups) this.popups.splice(0, this.popups.length - VFX.maxPopups);
  }
  prune(now: number) {
    this.popups = this.popups.filter(p => now - p.born < p.life && now >= p.born - 1e-9);
    this.bursts = this.bursts.filter(b => now - b.born < b.life && now >= b.born - 1e-9);
  }
}
/** 0 → 1 over an effect's life. */
export const progress = (born: number, life: number, now: number) => Math.max(0, Math.min(1, (now - born) / life));
/** Rise and fade for a pop-up; reduced motion keeps it still and fully opaque. `stack` lifts later pop-ups in the same room. */
export function popupMotion(p: Popup, now: number, reduced: boolean, stack = 0): { dy: number; alpha: number } {
  const t = progress(p.born, p.life, now), lift = stack * 15;
  if (reduced) return { dy: -lift, alpha: 1 };
  return { dy: -lift - VFX.popupRise * Math.min(1, t * 1.6), alpha: t < .75 ? 1 : Math.max(0, 1 - (t - .75) / .25) };
}
/** Decorative jolt for the struck ship's backdrop only (rooms and hit targets never move). */
export function shakeOffset(state: VfxState, ship: ShipId, now: number, reduced: boolean): { x: number; y: number } {
  const left = state.shakeUntil[ship] - now;
  if (reduced || left <= 0) return { x: 0, y: 0 };
  const k = left / VFX.shake;
  return { x: Math.sin(now * 90) * VFX.shakePx * k, y: Math.cos(now * 70) * VFX.shakePx * .6 * k };
}
