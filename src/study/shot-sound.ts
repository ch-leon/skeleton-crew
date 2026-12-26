import { FIRE } from './motion';
export function createShotSound() {
  let muted = false;
  let ctx: AudioContext | undefined, master: GainNode | undefined, noise: AudioBuffer | undefined;
  function unlock() {
    try {
      if (!ctx) {
        ctx = new AudioContext();
        noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (!master) {
        master = ctx.createGain();
        master.connect(ctx.destination);
        master.gain.value = muted ? 0 : 0.34;
      }
      // WebKit may still report "running" while an earlier suspend is queued.
      ctx.resume().catch(() => {});
    } catch {
      /* Motion remains usable when the phone blocks audio. */
    }
  }
  function effect(freq: number, duration: number, volume: number, tone = false) {
    if (!ctx || !master || !noise || muted || document.hidden) return;
    const gain = ctx.createGain(),
      start = ctx.currentTime;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    gain.connect(master);
    if (tone) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, start);
      o.frequency.exponentialRampToValueAtTime(Math.max(25, freq * 0.22), start + duration * 0.48);
      o.connect(gain);
      o.start(start);
      o.stop(start + duration);
    } else {
      const n = ctx.createBufferSource(),
        f = ctx.createBiquadFilter();
      n.buffer = noise;
      f.type = 'lowpass';
      f.frequency.setValueAtTime(freq, start);
      f.frequency.exponentialRampToValueAtTime(75, start + duration * 0.65);
      n.connect(f);
      f.connect(gain);
      n.start(start);
      n.stop(start + duration);
    }
  }
  const cues: [number, () => void][] = [
    [0.32, () => effect(2150, 0.46, 0.28)],
    [
      0.65,
      () => {
        effect(1090, 0.3, 0.75);
        effect(265, 0.17, 0.47, true);
      },
    ],
    [1.58, () => effect(2930, 0.27, 0.63)],
    [1.86, () => effect(536, 0.2, 0.74)],
    [2.04, () => effect(630, 0.17, 0.36)],
    [2.22, () => effect(730, 0.27, 0.75)],
    [2.4, () => effect(660, 0.15, 0.32)],
    [2.58, () => effect(670, 0.22, 0.72)],
    [2.76, () => effect(570, 0.16, 0.36)],
    [2.94, () => effect(620, 0.23, 0.74)],
    [3.19, () => effect(5020, 0.16, 0.32)],
    [
      FIRE,
      () => {
        effect(6700, 0.42, 0.96);
        effect(1540, 1.19, 1.77);
        effect(166, 0.83, 1.27, true);
      },
    ],
    [
      FIRE + 0.17,
      () => {
        effect(640, 0.54, 0.89);
        effect(230, 0.27, 0.31, true);
      },
    ],
    [FIRE + 0.37, () => effect(2400, 0.78, 0.35)],
  ];

  function resume() {
    unlock();
  }
  function suspend() {
    master?.disconnect();
    master = undefined;
    ctx?.suspend().catch(() => {});
  }
  function setMuted(off: boolean) {
    muted = off;
    if (master) master.gain.value = muted ? 0 : 0.34;
  }
  function advance(from: number, to: number) {
    for (const [at, playSound] of cues) if (from < at && to >= at) playSound();
  }
  return { resume, suspend, setMuted, advance };
}
