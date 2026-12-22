/**
 * Synthesized soundscape (#32). Every sound is built from oscillators, noise
 * and envelopes at play time: no audio files, no dependencies.
 *
 * Safety rules:
 * - The AudioContext is created (or resumed) only inside a user gesture, so
 *   iPhone Safari unlocks it; until then every cue is a silent no-op.
 * - A missing AudioContext, a blocked resume, or unavailable localStorage
 *   never throws and never blocks play.
 * - A cue with an event key plays at most once for that key, so redraws,
 *   pause/resume, a checkpoint restore or a restart never replay it.
 * - Muting takes effect at once (master gain to zero, loops stopped) and is
 *   remembered in localStorage.
 * - While the page is hidden or the phone is in portrait the context is
 *   suspended, loops stop and one-shot cues are dropped rather than queued.
 *
 * Every cue has a visible equivalent (see `VISIBLE_EQUIVALENT`): sound is
 * never the only way to learn what happened.
 */
import type { StorageLike } from './save';

export type Sfx = 'hook' | 'cannon' | 'hull' | 'ward' | 'ward-break' | 'fire' | 'clash' | 'heal' | 'coins' | 'mutiny' | 'tap' | 'victory' | 'defeat';
export const SFX: readonly Sfx[] = ['hook', 'cannon', 'hull', 'ward', 'ward-break', 'fire', 'clash', 'heal', 'coins', 'mutiny', 'tap', 'victory', 'defeat'];
export type LoopName = 'fire';
/** What the player can see when each sound plays (audio is never the only signal). */
export const VISIBLE_EQUIVALENT: Readonly<Record<Sfx, string>> = {
  hook: 'Dashed hook line, grapple glyph and ⚠ HOOK badge on the threatened room',
  cannon: 'Muzzle flash and a shot with a trail; charge badge resets',
  hull: 'Splinters, hull jolt and a floating −damage number',
  ward: 'Ward shimmer ring and a floating WARDED number',
  'ward-break': 'Ward shatter shards, WARD BROKEN pop-up and ◇ BROKEN status label',
  fire: 'Flickering flames and a FIRE! pop-up; flames stay drawn while the room burns',
  clash: 'Crossed-swords sparks and a CLASH pop-up in the contested room',
  heal: 'FIRE OUT / SEALED pop-up, room health bar refills; port shows the repair',
  coins: 'Port purchase message and the gold counter change',
  mutiny: 'Mutiny risk banner on the chart and the mutiny decision dialog',
  tap: 'The pressed button’s own state change',
  victory: 'Victory prompt, plunder in the ship’s log, or the victory screen',
  defeat: 'Defeat screen with the reason',
};

export interface AudioOptions {
  /** Factory for the context; default is window.AudioContext / webkitAudioContext. May return null. */
  createContext?: () => AudioContext | null;
  /** Storage accessor; may throw or return null. */
  storage?: () => StorageLike | null | undefined;
  /** Milliseconds clock used for the per-sound spam guard. */
  now?: () => number;
}
export type AudioStatus = 'locked' | 'running' | 'suspended' | 'unavailable';
export interface AudioController {
  readonly muted: boolean; readonly status: AudioStatus; readonly active: boolean;
  /** Call from a user-gesture handler: creates or resumes the context. */
  unlock(): void;
  /** Plays a cue. With an event key it plays at most once for that key. Returns true if sound was scheduled. */
  play(sfx: Sfx, key?: string): boolean;
  setMuted(muted: boolean): void;
  toggleMuted(): boolean;
  /** Keeps a single instance of a loop running while `on` (and audio is audible). */
  setLoop(name: LoopName, on: boolean): void;
  /** Lifecycle: false while hidden, backgrounded or in portrait. */
  setActive(active: boolean): void;
  /** Whether an event key has already been consumed. */
  heard(key: string): boolean;
  dispose(): void;
}

export const MUTE_KEY = 'skeleton-crew.muted';
const KEY_MEMORY = 512;
const MIN_GAP_MS: Partial<Record<Sfx, number>> = { tap: 60, hull: 70, ward: 70, cannon: 90, clash: 120, fire: 150, coins: 80 };
const MASTER = .5;

function defaultContext(): AudioContext | null {
  const w = (typeof window !== 'undefined' ? window : undefined) as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext } | undefined;
  const Ctor = w?.AudioContext ?? w?.webkitAudioContext;
  return Ctor ? new Ctor() : null;
}
function readMuted(storage: AudioOptions['storage']): boolean {
  try { return storage?.()?.getItem(MUTE_KEY) === '1'; } catch { return false; }
}
function writeMuted(storage: AudioOptions['storage'], muted: boolean) {
  try { storage?.()?.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* play on without persisting */ }
}

export function createAudio(options: AudioOptions = {}): AudioController {
  const createContext = options.createContext ?? defaultContext;
  const now = options.now ?? (() => Date.now());
  let ctx: AudioContext | null = null, master: GainNode | null = null, noise: AudioBuffer | null = null, crackle: AudioBuffer | null = null;
  let muted = readMuted(options.storage), active = true, unavailable = false, disposed = false;
  const heardKeys = new Set<string>(), keyOrder: string[] = [];
  const lastPlayed = new Map<Sfx, number>();
  const loops = new Map<LoopName, { source: AudioBufferSourceNode; gain: GainNode }>();
  const wantLoop = new Map<LoopName, boolean>();

  const safe = <T>(fn: () => T, fallback: T): T => { try { return fn(); } catch { return fallback; } };
  const quietly = (p: unknown) => { if (p && typeof (p as Promise<void>).catch === 'function') (p as Promise<void>).catch(() => {}); };
  const audible = () => !!ctx && !!master && !muted && active && !disposed && ctx.state === 'running';

  function remember(key: string) {
    heardKeys.add(key); keyOrder.push(key);
    while (keyOrder.length > KEY_MEMORY) heardKeys.delete(keyOrder.shift()!);
  }
  function build() {
    const c = createContext(); if (!c) { unavailable = true; return; }
    ctx = c;
    master = c.createGain(); master.gain.value = muted ? 0 : MASTER;
    const comp = safe(() => c.createDynamicsCompressor?.() ?? null, null);
    if (comp) { master.connect(comp); comp.connect(c.destination); } else master.connect(c.destination);
    noise = makeNoise(c, 2);
    crackle = makeCrackle(c, 2);
  }
  function unlock() {
    if (disposed || unavailable) return;
    safe(() => {
      if (!ctx) build();
      if (!ctx) return;
      if (active && ctx.state !== 'running' && ctx.state !== 'closed') quietly(ctx.resume());
      // A one-sample silent buffer completes the unlock on older iOS Safari.
      const src = ctx.createBufferSource(); src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100); src.connect(ctx.destination); src.start(0);
    }, undefined);
  }
  function setActive(next: boolean) {
    if (disposed || active === next) { active = next; return; }
    active = next;
    if (!ctx) return;
    if (!next) { stopLoops(); safe(() => quietly(ctx!.suspend()), undefined); }
    else if (!muted) safe(() => quietly(ctx!.resume()), undefined);
  }
  function setMuted(next: boolean) {
    muted = next; writeMuted(options.storage, next);
    if (master && ctx) safe(() => { master!.gain.cancelScheduledValues(ctx!.currentTime); master!.gain.setValueAtTime(next ? 0 : MASTER, ctx!.currentTime); master!.gain.value = next ? 0 : MASTER; }, undefined);
    if (next) stopLoops();
    else if (ctx && active) { safe(() => quietly(ctx!.resume()), undefined); for (const [name, on] of wantLoop) if (on) setLoop(name, true); }
  }
  function stopLoops() {
    for (const [name, loop] of loops) { safe(() => { loop.source.stop(); loop.source.disconnect(); loop.gain.disconnect(); }, undefined); loops.delete(name); }
  }
  function setLoop(name: LoopName, on: boolean) {
    wantLoop.set(name, on);
    if (!on || !audible()) {
      const loop = loops.get(name);
      if (loop) { safe(() => { loop.source.stop(); loop.source.disconnect(); loop.gain.disconnect(); }, undefined); loops.delete(name); }
      return;
    }
    if (loops.has(name) || !crackle) return;
    safe(() => {
      const c = ctx!, source = c.createBufferSource(), gain = c.createGain(), filter = c.createBiquadFilter();
      source.buffer = crackle; source.loop = true;
      filter.type = 'bandpass'; filter.frequency.value = 1400; filter.Q.value = .7;
      gain.gain.setValueAtTime(0, c.currentTime); gain.gain.linearRampToValueAtTime(.18, c.currentTime + .4);
      source.connect(filter); filter.connect(gain); gain.connect(master!); source.start();
      loops.set(name, { source, gain });
    }, undefined);
  }
  function play(sfx: Sfx, key?: string): boolean {
    if (disposed) return false;
    if (key) { if (heardKeys.has(key)) return false; remember(key); }
    if (!audible()) return false;
    const t = now(), gap = MIN_GAP_MS[sfx] ?? 40, last = lastPlayed.get(sfx);
    if (last !== undefined && t - last < gap) return false;
    lastPlayed.set(sfx, t);
    return safe(() => { RECIPES[sfx](new Voice(ctx!, master!, noise!)); return true; }, false);
  }
  return {
    get muted() { return muted; }, get active() { return active; },
    get status(): AudioStatus { return unavailable ? 'unavailable' : !ctx ? 'locked' : ctx.state === 'running' ? 'running' : 'suspended'; },
    unlock, play, setMuted, toggleMuted() { setMuted(!muted); return muted; }, setLoop, setActive,
    heard: key => heardKeys.has(key),
    dispose() { stopLoops(); disposed = true; if (ctx) safe(() => quietly(ctx!.close()), undefined); ctx = null; master = null; },
  };
}

// ---- synthesis ----------------------------------------------------------------
function makeNoise(c: AudioContext, seconds: number): AudioBuffer | null {
  try {
    const rate = c.sampleRate || 44100, buffer = c.createBuffer(1, Math.floor(rate * seconds), rate), data = buffer.getChannelData(0);
    let seed = 0x2545f491; for (let i = 0; i < data.length; i++) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; data[i] = ((seed >>> 0) / 4294967296) * 2 - 1; }
    return buffer;
  } catch { return null; }
}
/** Two seconds of low rumble with sparse sharp crackles, seamless as a loop. */
function makeCrackle(c: AudioContext, seconds: number): AudioBuffer | null {
  try {
    const rate = c.sampleRate || 44100, buffer = c.createBuffer(1, Math.floor(rate * seconds), rate), data = buffer.getChannelData(0);
    let seed = 0x9e3779b9, rumble = 0;
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
    for (let i = 0; i < data.length; i++) {
      rumble = rumble * .985 + (rnd() * 2 - 1) * .015;
      data[i] = rumble * 3 + (rnd() < .0009 ? (rnd() * 2 - 1) * .9 : 0) + (rnd() * 2 - 1) * .03;
    }
    return buffer;
  } catch { return null; }
}
/** Small scheduling helper: every recipe is a few enveloped tones and noise bursts. */
class Voice {
  readonly t: number;
  constructor(readonly c: AudioContext, readonly out: AudioNode, readonly noiseBuffer: AudioBuffer | null) { this.t = c.currentTime + .005; }
  private env(gain: GainNode, at: number, peak: number, attack: number, dur: number) {
    gain.gain.setValueAtTime(0.0001, at); gain.gain.linearRampToValueAtTime(peak, at + attack); gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  }
  tone(type: OscillatorType, from: number, to: number, start: number, dur: number, peak: number, attack = .005) {
    const c = this.c, at = this.t + start, osc = c.createOscillator(), gain = c.createGain();
    osc.type = type; osc.frequency.setValueAtTime(from, at); if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), at + dur);
    this.env(gain, at, peak, attack, dur); osc.connect(gain); gain.connect(this.out); osc.start(at); osc.stop(at + dur + .05);
  }
  noise(filterType: BiquadFilterType, from: number, to: number, start: number, dur: number, peak: number, q = 1, attack = .003) {
    if (!this.noiseBuffer) return;
    const c = this.c, at = this.t + start, src = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
    src.buffer = this.noiseBuffer; filter.type = filterType; filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at); if (to !== from) filter.frequency.exponentialRampToValueAtTime(Math.max(1, to), at + dur);
    this.env(gain, at, peak, attack, dur); src.connect(filter); filter.connect(gain); gain.connect(this.out);
    src.start(at, (start * 7.3) % .5); src.stop(at + dur + .05);
  }
}
const NOTE = (semitonesFromA4: number) => 440 * Math.pow(2, semitonesFromA4 / 12);
const RECIPES: Record<Sfx, (v: Voice) => void> = {
  tap: v => { v.tone('sine', 720, 540, 0, .06, .12); },
  cannon: v => { v.noise('lowpass', 1400, 160, 0, .55, .9, .8); v.tone('sine', 90, 38, 0, .45, .9, .004); v.tone('triangle', 180, 60, 0, .12, .35); },
  hull: v => { v.noise('bandpass', 700, 240, 0, .28, .8, 1.4); v.tone('square', 130, 55, 0, .16, .22); for (let i = 0; i < 4; i++) v.noise('highpass', 2600 + i * 500, 2200, .04 + i * .035, .04, .25, 2); },
  ward: v => { v.tone('sine', 880, 1320, 0, .32, .22, .01); v.tone('triangle', 1760, 2200, .02, .25, .1, .01); v.tone('sine', 1320, 1980, .07, .22, .08, .01); },
  'ward-break': v => { v.tone('triangle', 1600, 260, 0, .5, .28, .004); v.noise('highpass', 4200, 1800, 0, .45, .45, .7); for (let i = 0; i < 5; i++) v.tone('sine', 2400 + i * 310, 2000 + i * 200, .03 + i * .05, .09, .09); },
  fire: v => { for (let i = 0; i < 5; i++) v.noise('bandpass', 1800 + i * 240, 900, i * .05, .06, .35, 3); v.noise('lowpass', 500, 300, 0, .4, .25); },
  hook: v => { v.noise('bandpass', 320, 1900, 0, .38, .45, 2.5, .08); v.tone('square', 1250, 1150, .36, .08, .18); v.tone('square', 1880, 1700, .38, .1, .12); v.tone('triangle', 620, 600, .36, .2, .18); },
  clash: v => { v.tone('square', 2350, 2200, 0, .14, .16); v.tone('square', 3120, 2900, .01, .16, .12); v.noise('highpass', 5000, 3500, 0, .12, .35, 1); v.tone('square', 2600, 2450, .13, .12, .1); v.noise('highpass', 5200, 3600, .13, .1, .25, 1); },
  heal: v => { [3, 7, 10, 15].forEach((s, i) => v.tone('sine', NOTE(s), NOTE(s), i * .07, .35, .14, .02)); },
  coins: v => { for (let i = 0; i < 4; i++) { const f = 1900 + ((i * 397) % 700); v.tone('triangle', f, f * 1.01, i * .06, .14, .14); v.tone('sine', f * 1.5, f * 1.5, i * .06 + .01, .1, .06); } },
  mutiny: v => { v.tone('sawtooth', 110, 104, 0, .9, .16, .05); v.tone('sawtooth', 116.5, 110, 0, .9, .14, .05); v.tone('sine', 70, 45, 0, .25, .7); v.tone('sine', 70, 45, .45, .25, .7); v.noise('lowpass', 300, 200, 0, .2, .3); v.noise('lowpass', 300, 200, .45, .2, .3); },
  victory: v => { [-2, 3, 7, 10].forEach((s, i) => { v.tone('triangle', NOTE(s), NOTE(s), i * .13, .3, .2); v.tone('square', NOTE(s), NOTE(s), i * .13, .12, .05); }); [3, 7, 10, 15].forEach(s => v.tone('triangle', NOTE(s), NOTE(s), .55, 1.1, .12, .03)); },
  defeat: v => { [5, 3, 0, -4].forEach((s, i) => v.tone('triangle', NOTE(s - 12), NOTE(s - 12) * .995, i * .38, .6, .2, .04)); v.tone('sine', NOTE(-28), NOTE(-30), 0, 1.9, .18, .2); },
};
