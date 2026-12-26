// Poses are functions of shot time. Scrubbing never integrates a partial step.
export type Point = { x: number; y: number };
export const pt = (x: number, y: number): Point => ({ x, y });
export const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const mix = (a: number, b: number, f: number) => a + (b - a) * f;
export const between = (a: Point, b: Point, k: number) => pt(mix(a.x, b.x, k), mix(a.y, b.y, k));
export function ease(a: number, b: number, t: number) {
  const p = clamp((t - a) / (b - a));
  return p * p * (3 - 2 * p);
}
export const DURATION = 4.8,
  FIRE = 3.46,
  STEP = 1.68,
  STOP = 2.94,
  FLOOR = 467;
export const phases = [
  { t: 0, name: 'Load' },
  { t: 0.38, name: 'Ram' },
  { t: 0.94, name: 'Withdraw' },
  { t: 1.6, name: 'Step clear' },
  { t: 3.03, name: 'Prime' },
  { t: FIRE, name: 'Fire' },
  { t: 3.94, name: 'Recover' },
];
export const phaseAt = (t: number) => phases.filter((p) => p.t <= t).at(-1)!.name;
export const frames = [0, 0.7, 1.35, 2.51, 3.28, FIRE + 0.045, 4.52];
export function flashAt(t: number) {
  const a = t - FIRE;
  return a < 0 ? 0 : Math.exp(-10 * a) * (1 - ease(0.24, 0.37, a));
}
export function recoil(t: number) {
  const a = t - FIRE;
  return a < 0
    ? 0
    : a < 0.175
      ? 68 * (1 - (1 - a / 0.175) ** 3)
      : 68 - 14 * ease(0.175, 0.39, a) + 4 * ease(0.39, 0.54, a) - 3 * ease(0.54, 0.87, a);
}
export function joint(a: Point, b: Point, r: number, s: number, sign: number) {
  const d = Math.max(0.001, length(a, b)),
    x = (b.x - a.x) / d,
    y = (b.y - a.y) / d;
  const along = d > r + s ? (d * r) / (r + s) : Math.max(0, Math.min(r, (r * r + d * d - s * s) / (2 * d)));
  const h = Math.sqrt(Math.max(0, r * r - along * along));
  return pt(a.x + x * along - y * sign * h, a.y + y * along + x * sign * h);
}
export function rodPose(t: number) {
  const ram = ease(0.29, 0.67, t),
    draw = ease(0.87, 1.19, t),
    rack = ease(1.19, 1.61, t);
  const a = mix(-0.025, 1.477, rack),
    front = 817 - 126 * ram + 164 * draw;
  const butt = between(pt(front + 283, 303 - (front + 283 - 798) * Math.tan(0.025)), pt(1155, 449), rack);
  const onRod = (d: number) => pt(butt.x - (285 - d) * Math.cos(a), butt.y - (285 - d) * Math.sin(a));
  return { butt, tip: onRod(0), far: onRod(141), near: onRod(215), a };
}
export function pose(t: number) {
  const push = ease(0.29, 0.67, t) - ease(0.87, 1.2, t);
  const stow = ease(1.16, 1.57, t),
    reach = ease(2.99, 3.28, t) - ease(3.28, FIRE, t);
  const recoilPose = ease(3.32, 3.53, t) - ease(3.62, 4.37, t);
  // Pivot across the last stride. The profile switches on the passing pose,
  // while the head, shoulders and swinging arms follow a continuous arc.
  const turn = ease(2.72, 3, t) * 2 - 1;
  const face = turn < 0 ? -1 : 1;
  const gait = clamp((t - STEP) / (STOP - STEP)) * 7;
  const running = ease(1.57, 1.82, t) - ease(2.71, 3.05, t);
  // The support foot stays at its world position throughout each half stride.
  // Intermediate steps place the next foot ahead of the translating hip.
  const startX = 1031 - 104 * push;
  function foot(j: number) {
    let x = j === 0 ? startX - 46 : startX + 46,
      y = FLOOR;
    if (t < STEP) {
      // Let the hip follow the lead boot before planting it for the push.
      const shift = ease(j ? 0.47 : 0.16, j ? 0.68 : 0.47, t) - ease(j ? 0.84 : 1.055, j ? 1.055 : 1.27, t);
      x = (j ? 1077 : 985) - 95 * shift;
      y -= Math.sin(Math.PI * shift) * 17;
    } else {
      const steps = j ? [1, 3, 5, 7] : [2, 4, 6];
      for (const s of steps) {
        const q = clamp(gait - (s - 1));
        const target = s >= 6 ? (j ? 204 : 307) : 1031 - (s + 0.5) * 111;
        x = mix(x, target, ease(0, 1, q));
        y -= Math.sin(Math.PI * q) * 47;
      }
    }
    return pt(x, y);
  }
  const feet = [foot(0), foot(1)];
  const x = mix(startX, 255, gait / 7) + 10 * reach - 9 * recoilPose;
  const y =
    347 + 7 * push + 5 * stow + running * (7 + 9 * Math.cos(gait * 2 * Math.PI)) + reach * 9 + 13 * recoilPose;
  const lean =
    turn * (0.09 + push * 0.34 + running * 0.19 + reach * 0.23 - recoilPose * 0.36) -
    stow * (1 - running) * 0.19 * Math.max(0, -turn) +
    Math.sin(t * 5) * 0.022;
  const local = (dx: number, dy: number) =>
    pt(x + Math.cos(lean) * dx * turn - Math.sin(lean) * dy, y + Math.sin(lean) * dx * turn + Math.cos(lean) * dy);
  const shoulders = [local(27, -81), local(-27, -81)];
  const rammer = rodPose(t);
  const hauling = ease(2.92, 3.24, t) - ease(3.63, 3.97, t);
  const pulling = ease(3.28, FIRE, t);
  const hands = shoulders.map((s, i) => {
    const sw = (i ? -1 : 1) * Math.sin(gait * Math.PI) * running;
    const rest = pt(s.x + turn * (40 + sw * 92), s.y + 70 - 38 * Math.abs(sw) - recoilPose * 40);
    const grip = between(i ? rammer.near : rammer.far, rest, ease(i ? 1.48 : 1.31, i ? 1.7 : 1.53, t));
    return between(grip, pt(409 - 89 * pulling - 47 * i, 306 + 25 * pulling + 7 * i), hauling);
  });
  return {
    feet,
    x,
    y,
    lean,
    face,
    hands,
    shoulders,
    rammer,
    reach,
    push,
    running,
    hauling,
    recoilPose,
    gait,
    head: local(6, -155),
  };
}
