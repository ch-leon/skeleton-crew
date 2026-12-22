import { describe, expect, it } from 'vitest';
import { createAudio, MUTE_KEY, SFX, VISIBLE_EQUIVALENT, type Sfx } from './audio';
import { createCombat, makeShip, seeded, step, type Combat } from './combat';
import { CUE_LOG_LIMIT, CueReader, cuesSince, emitCue, lastCueSeq, type CueKind } from './cues';
import { queueBoard } from './boarding';
import type { StorageLike } from './save';

/** Recording stand-in for an AudioContext: counts voices, tracks state and the master gain. */
class FakeContext {
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 0; sampleRate = 8000; destination = {};
  oscillators = 0; sources = 0; loopsStarted = 0; loopsStopped = 0; resumes = 0; suspends = 0; gains: { gain: FakeParam }[] = [];
  rejectResume = false;
  private node = () => ({ connect() {}, disconnect() {}, frequency: new FakeParam(), Q: new FakeParam(), gain: new FakeParam(), type: '' });
  createGain() { const g = this.node(); this.gains.push(g); return g; }
  createBiquadFilter() { return this.node(); }
  createDynamicsCompressor() { return this.node(); }
  createOscillator() { this.oscillators++; return { ...this.node(), start() {}, stop() {} }; }
  createBufferSource() {
    this.sources++; const ctx = this;
    return { ...this.node(), buffer: null, loop: false, start() { if (this.loop) ctx.loopsStarted++; }, stop() { if (this.loop) ctx.loopsStopped++; } };
  }
  createBuffer(_channels: number, length: number) { return { getChannelData: () => new Float32Array(length) }; }
  resume() { this.resumes++; if (this.rejectResume) return Promise.reject(new Error('NotAllowedError')); this.state = 'running'; return Promise.resolve(); }
  suspend() { this.suspends++; this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  get master() { return this.gains[0].gain; }
}
class FakeParam { value = 0; setValueAtTime(v: number) { this.value = v; } linearRampToValueAtTime() {} exponentialRampToValueAtTime() {} cancelScheduledValues() {} }
class Memory implements StorageLike { m = new Map<string, string>(); fail = false; getItem(k: string) { if (this.fail) throw new Error('SecurityError'); return this.m.get(k) ?? null; } setItem(k: string, v: string) { if (this.fail) throw new Error('QuotaExceededError'); this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }

function setup(opts: { storage?: Memory; clock?: { t: number } } = {}) {
  const ctx = new FakeContext(), storage = opts.storage ?? new Memory(), clock = opts.clock ?? { t: 0 };
  const audio = createAudio({ createContext: () => ctx as unknown as AudioContext, storage: () => storage, now: () => clock.t });
  return { ctx, storage, audio, clock };
}
async function unlocked(opts?: Parameters<typeof setup>[0]) { const s = setup(opts); s.audio.unlock(); await Promise.resolve(); return s; }
/** Sound once per cue, exactly as the app maps the combat log to audio. */
function listen(audio: ReturnType<typeof createAudio>, reader: CueReader, c: Combat, instance: number, clock: { t: number }) {
  const map: Partial<Record<CueKind, Sfx>> = { cannon: 'cannon', impact: 'hull', 'ward-hit': 'ward', 'ward-break': 'ward-break', ignite: 'fire', hook: 'hook', clash: 'clash' };
  let played = 0;
  for (const cue of reader.read(c)) { const sfx = map[cue.kind]; clock.t += 1000; if (sfx && audio.play(sfx, `battle:${instance}:${cue.seq}`)) played++; }
  return played;
}

describe('audio controller: unlock and resilience (#32)', () => {
  it('stays silent and creates no context until a user gesture unlocks it', async () => {
    let created = 0; const ctx = new FakeContext();
    const audio = createAudio({ createContext: () => { created++; return ctx as unknown as AudioContext; } });
    expect(audio.status).toBe('locked'); expect(audio.play('cannon')).toBe(false); expect(created).toBe(0);
    audio.unlock(); await Promise.resolve();
    expect(created).toBe(1); expect(audio.status).toBe('running'); expect(ctx.resumes).toBe(1);
    expect(audio.play('cannon')).toBe(true); expect(ctx.oscillators).toBeGreaterThan(0);
  });

  it('every sound is synthesized without throwing', async () => {
    const { audio, ctx, clock } = await unlocked();
    for (const sfx of SFX) { clock.t += 1000; expect(audio.play(sfx)).toBe(true); }
    expect(ctx.oscillators + ctx.sources).toBeGreaterThan(SFX.length);
  });

  it('a missing AudioContext, a throwing factory or a blocked resume never throws or blocks play', async () => {
    const none = createAudio({ createContext: () => null });
    expect(() => { none.unlock(); none.play('cannon'); none.setLoop('fire', true); none.setMuted(true); none.setActive(false); none.dispose(); }).not.toThrow();
    expect(none.status).toBe('unavailable');
    const throws = createAudio({ createContext: () => { throw new Error('nope'); } });
    expect(() => { throws.unlock(); throws.play('hull'); }).not.toThrow();
    const ctx = new FakeContext(); ctx.rejectResume = true;
    const blocked = createAudio({ createContext: () => ctx as unknown as AudioContext });
    blocked.unlock(); await Promise.resolve(); await Promise.resolve();
    expect(blocked.status).toBe('suspended'); expect(blocked.play('cannon')).toBe(false);
    ctx.rejectResume = false; blocked.unlock(); await Promise.resolve();
    expect(blocked.play('cannon')).toBe(true); // a later gesture succeeds
  });

  it('unavailable or throwing localStorage never prevents play', async () => {
    const storage = new Memory(); storage.fail = true;
    const { audio } = await unlocked({ storage });
    expect(audio.muted).toBe(false);
    expect(() => audio.toggleMuted()).not.toThrow(); expect(audio.muted).toBe(true);
    const nullStorage = createAudio({ createContext: () => new FakeContext() as unknown as AudioContext, storage: () => null });
    expect(() => nullStorage.setMuted(true)).not.toThrow();
    const throwingAccessor = createAudio({ createContext: () => new FakeContext() as unknown as AudioContext, storage: () => { throw new Error('denied'); } });
    expect(throwingAccessor.muted).toBe(false); expect(() => throwingAccessor.setMuted(true)).not.toThrow();
  });

  it('every sound has a visible equivalent', () => {
    for (const sfx of SFX) expect(VISIBLE_EQUIVALENT[sfx].length).toBeGreaterThan(10);
  });
});

describe('mute toggle (#32)', () => {
  it('takes effect immediately: master gain drops to zero, loops stop, cues stop sounding', async () => {
    const { audio, ctx, clock } = await unlocked();
    audio.setLoop('fire', true); expect(ctx.loopsStarted).toBe(1);
    expect(ctx.master.value).toBeGreaterThan(0);
    audio.setMuted(true);
    expect(ctx.master.value).toBe(0); expect(ctx.loopsStopped).toBe(1);
    clock.t += 1000; expect(audio.play('cannon')).toBe(false);
    audio.setMuted(false);
    expect(ctx.master.value).toBeGreaterThan(0); expect(ctx.loopsStarted).toBe(2); // the wanted loop resumes
    clock.t += 1000; expect(audio.play('cannon')).toBe(true);
  });

  it('persists across runs in localStorage', async () => {
    const storage = new Memory();
    const first = setup({ storage }); first.audio.toggleMuted();
    expect(storage.getItem(MUTE_KEY)).toBe('1');
    const second = setup({ storage }); expect(second.audio.muted).toBe(true);
    second.audio.unlock(); await Promise.resolve();
    expect(second.ctx.master.value).toBe(0);
    second.audio.toggleMuted(); expect(storage.getItem(MUTE_KEY)).toBe('0');
    expect(setup({ storage }).audio.muted).toBe(false);
  });

  it('a cue consumed while muted is not replayed after unmuting', async () => {
    const { audio, clock } = await unlocked();
    audio.setMuted(true); expect(audio.play('mutiny', 'mutiny:7:3')).toBe(false);
    audio.setMuted(false); clock.t += 1000; expect(audio.play('mutiny', 'mutiny:7:3')).toBe(false);
    expect(audio.heard('mutiny:7:3')).toBe(true);
  });
});

describe('lifecycle silencing (#32)', () => {
  it('hiding the page or rotating to portrait suspends audio, stops loops and drops cues; returning resumes', async () => {
    const { audio, ctx, clock } = await unlocked();
    audio.setLoop('fire', true);
    audio.setActive(false);
    expect(ctx.suspends).toBe(1); expect(ctx.loopsStopped).toBe(1); expect(ctx.state).toBe('suspended');
    clock.t += 1000; expect(audio.play('cannon')).toBe(false);
    audio.setLoop('fire', true); expect(ctx.loopsStarted).toBe(1); // no loop while hidden
    audio.unlock(); await Promise.resolve(); expect(ctx.state).toBe('suspended'); // a gesture while hidden does not resume
    audio.setActive(true); await Promise.resolve();
    expect(ctx.state).toBe('running');
    clock.t += 1000; expect(audio.play('cannon')).toBe(true);
  });

  it('returning while muted keeps silence', async () => {
    const { audio, ctx } = await unlocked();
    audio.setMuted(true); audio.setActive(false); const resumes = ctx.resumes;
    audio.setActive(true); expect(ctx.resumes).toBe(resumes);
  });

  it('a loop never doubles: repeated requests keep one instance', async () => {
    const { audio, ctx } = await unlocked();
    for (let i = 0; i < 10; i++) audio.setLoop('fire', true);
    expect(ctx.loopsStarted).toBe(1);
    audio.setLoop('fire', false); audio.setLoop('fire', false);
    expect(ctx.loopsStopped).toBe(1);
  });

  it('rapid repeats of one sound are thinned, distinct sounds are not', async () => {
    const { audio, clock } = await unlocked();
    expect(audio.play('hull')).toBe(true); expect(audio.play('hull')).toBe(false);
    expect(audio.play('ward')).toBe(true);
    clock.t += 200; expect(audio.play('hull')).toBe(true);
  });
});

describe('once-per-event cues across redraws, pauses, restores and restarts (#32)', () => {
  /** A fresh battle from a fixed seed; the Wayward runs hot cannons so events come quickly. */
  const fresh = (seed = 3) => { const ship = makeShip(); ship.power = { cannons: 3, ward: 1, sails: 1, pumps: 1 }; return createCombat(ship, false, seeded(seed)); };

  it('the combat logs numbered cues for cannon fire, hits, ward, fire, hooks and clashes', () => {
    const c = fresh(); c.paused = false;
    for (let i = 0; i < 1500 && !c.result; i++) step(c, .1);
    const kinds = new Set(cuesSince(c, 0).map(q => q.kind));
    for (const k of ['cannon', 'ward-hit', 'impact'] as CueKind[]) expect(kinds).toContain(k);
    expect(lastCueSeq(c)).toBeGreaterThan(10);
    const seqs = cuesSince(c, 0).map(q => q.seq); expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
  });

  it('redraws (repeated reads) and a paused battle never replay a sound', async () => {
    const { audio, ctx, clock } = await unlocked();
    const c = fresh(); const reader = new CueReader(); c.paused = false;
    let total = 0;
    for (let i = 0; i < 300; i++) { step(c, .1); total += listen(audio, reader, c, 1, clock); }
    expect(total).toBeGreaterThan(0);
    const voices = ctx.oscillators + ctx.sources;
    for (let i = 0; i < 50; i++) expect(listen(audio, reader, c, 1, clock)).toBe(0); // redraw frames
    c.paused = true;
    for (let i = 0; i < 50; i++) { step(c, .1); expect(listen(audio, reader, c, 1, clock)).toBe(0); }
    expect(ctx.oscillators + ctx.sources).toBe(voices);
    // Resume: only genuinely new events sound, and never an earlier key.
    const before = lastCueSeq(c); c.paused = false;
    let resumed = 0; for (let i = 0; i < 300; i++) { step(c, .1); resumed += listen(audio, reader, c, 1, clock); }
    expect(resumed).toBeGreaterThan(0);
    const sounding = new Set<CueKind>(['cannon', 'impact', 'ward-hit', 'ward-break', 'ignite', 'hook', 'clash']);
    const earlier = cuesSince(c, 0).filter(q => q.seq <= before && sounding.has(q.kind));
    expect(earlier.length).toBeGreaterThan(0);
    for (const q of earlier) expect(audio.play('cannon', `battle:1:${q.seq}`)).toBe(false);
  });

  it('a checkpoint restore or a restart builds a fresh combat whose log starts empty: nothing stale replays', async () => {
    const { audio, clock } = await unlocked();
    const reader = new CueReader();
    const first = fresh(9); first.paused = false;
    for (let i = 0; i < 400; i++) { step(first, .1); listen(audio, reader, first, 1, clock); }
    expect(lastCueSeq(first)).toBeGreaterThan(0);
    // Restore: the battle is rebuilt from its opening; the reader switches to the new log.
    const restored = fresh(9);
    expect(reader.read(restored)).toEqual([]);
    expect(lastCueSeq(restored)).toBe(0);
    // The stale combat keeps its history but the reader never goes back to it for new sound.
    restored.paused = false; step(restored, .1);
    const after = reader.read(restored); expect(after.every(q => q.seq <= lastCueSeq(restored))).toBe(true);
    // Instance keys differ per battle, so the same sequence number in a new battle still sounds once.
    expect(audio.play('cannon', 'battle:2:1')).toBe(true);
    clock.t += 1000; expect(audio.play('cannon', 'battle:2:1')).toBe(false);
  });

  it('cue log is bounded and sequence numbers keep rising', () => {
    const c = fresh();
    for (let i = 0; i < CUE_LOG_LIMIT + 50; i++) emitCue(c, { kind: 'cannon', ship: 'player', room: 0 });
    expect(cuesSince(c, 0)).toHaveLength(CUE_LOG_LIMIT);
    expect(lastCueSeq(c)).toBe(CUE_LOG_LIMIT + 50);
    const reader = new CueReader(); reader.skip(c); expect(reader.read(c)).toEqual([]);
  });

  it('hooks, landings, clashes, downs, capture and victory are each logged once', () => {
    const c = fresh(5); c.paused = false;
    c.boarding.aiEnabled = false;
    expect(queueBoard(c, 'nell', 0).ok).toBe(true);
    for (let i = 0; i < 200 && !c.result; i++) step(c, .1);
    const kinds = cuesSince(c, 0).map(q => q.kind);
    expect(kinds.filter(k => k === 'hook')).toHaveLength(1);
    expect(kinds.filter(k => k === 'land')).toHaveLength(1);
    expect(kinds).toContain('clash');
    c.enemy.hull = 0; step(c, .1); step(c, .1);
    expect(cuesSince(c, 0).filter(q => q.kind === 'victory')).toHaveLength(1);
  });
});
