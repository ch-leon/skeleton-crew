import { brushes, type Ctx } from '../study/ink';
import { brig, gleam } from '../study/woodcut';
import { black, deep, navy, sea, teal, mist, paper, random } from './palette';

export function wave(c: Ctx, x: number, y: number, s: number, dir = 1) {
  const { group, pop, fill, dot } = brushes(c);
  group(x, y, 0, s * dir, s);
  fill('M-214 42Q-89 17 -47 -53Q-12 -114 56 -92Q15 -72 44 -56Q93 -24 133 0Q51 29 -48 42Z', sea);
  fill('M-131 28Q-44 10 -25 -45Q-9 -84 5 -88Q-1 -33 96 -13L25 -8 123 5 29 9 70 19 -19 33Z', teal);
  fill(
    'M-118 17Q-65 -5 -38 -52Q2 -134 74 -82L89 -66 63 -73 74 -53 50 -66 51 -54Q29 -64 43 -34L19 -57 17 -39 9 -54 -4 -33 -9 -48 -38 -14 -35 -26Q-54 1 -118 17Z',
    paper,
  );
  fill('M-93 26Q-48 18 -22 -4L-26 7 13 -14 -8 7 43 14 -87 29Z', navy);
  for (let i = 0; i < 6; i++) dot(i * 15 - 12, -87 - Math.cos(i * 19) * 12, 2 + (i % 3), paper);
  pop();
}
export function ocean(c: Ctx, w: number, h: number, showBrig = true, moonX?: number) {
  const { group, pop, dot, seg, fill, shade } = brushes(c),
    rnd = random(784);
  // A taller portrait frame makes more space for the sky above the ship.
  const s = Math.min(h / 720, w / 970),
    W = w / s,
    H = h / s,
    portrait = w < h;
  const horizon = portrait ? Math.max(235, H * 0.248) : Math.min(H * 0.36, 315);
  c.save();
  c.scale(s, s);
  c.fillStyle = shade(0, horizon, '#091229', sea, teal);
  c.fillRect(0, 0, W, horizon + 1);
  const moon = W * (moonX ?? (portrait ? 0.62 : 0.861)),
    y = horizon * 0.56,
    r = Math.min(horizon * 0.46, 170);
  for (let j = 0; j < horizon; j += 11)
    for (let i = j % 20; i < W; i += 13) dot(i, j, (1.85 * j) / horizon, '#c8f1cb42');
  for (let j = 0; j < 215; j++) dot(W * rnd(), rnd() * horizon, 0.5 + rnd() * 1.8, mist);
  for (let j = 0; j < 22; j++) gleam(c, W * rnd(), rnd() * horizon * 0.76, 4 + rnd() * 8, paper);
  dot(moon, y, r, paper);
  for (let i = 0; i < 35; i++) {
    const v = y + (rnd() - 0.5) * r * 1.79,
      x = moon + (rnd() - 0.5) * r;
    seg(x, v, x + rnd() * 23, v, '#e9ad599e', 1 + rnd() * 3);
  }
  for (let i = 0; i < 8; i++) {
    group(((i - 0.1) * W) / 7, (0.31 + rnd() * 0.45) * horizon, 0, 0.67 + rnd() * 0.87);
    fill('M-177 9L-33 0Q12 -43 71 -22Q94 -27 138 -3L210 5 88 9 123 14 -43 10 -103 15 -65 9Z', '#89e5cdd9');
    pop();
  }
  for (const [x, l, k] of [
    [W * 0.02, 0.8, 1],
    [W * 0.056, 0.59, 1],
    [W * 0.097, 0.45, 1],
    [W * 0.174, 0.29, 1],
    [W * 0.25, 0.27, 1],
    [W * 0.97, 0.48, -1],
    [W, 0.69, -1],
  ]) {
    group(x, horizon + 20, 0, k * l * 1.42, (l * horizon) / 195);
    fill('M-109 12L-43 -174 -19 -147 16 -232 37 -121 56 -144 99 -43 127 -54 174 7Z', navy);
    fill('M17 -225L17 -166 6 -45 35 -89 24 -14 75 0 61 -130 99 -43 117 -42 158 0 181 17 -54 16 -17 -140Z', sea);
    fill('M19 -216L23 -121 46 -56 32 -64 45 -14 16 -44Z', teal);
    for (let j = 0; j < 5; j++) seg(-9 + j * 5, -88 + j * 5, -27 + j * 5, -7, navy, 2);
    pop();
  }
  for (let i = 0; i < 6; i++) {
    group(moon - r * 1.64 + 36 * i, y + Math.sin(i * 2) * 12 - 33, 0, 0.91 + (i % 2) * 0.3);
    fill('M-21 -3Q-8 -6 0 1Q8 -12 19 -6Q4 -2 0 9Q-6 0 -21 -3Z', black);
    pop();
  }
  c.fillStyle = shade(horizon, H, '#116b78', navy, deep);
  c.fillRect(0, horizon, W, H - horizon);
  for (let i = 0; i < 22; i++) {
    const x = rnd() * W;
    seg(x, horizon + 3, x + rnd() * 155, horizon + 3, mist, 4);
  }
  const bs = Math.min(horizon / 330, 1.32);
  group(moon - 0.46 * r - 507 * bs, horizon + 17 - 252 * bs, 0, bs);
  if (showBrig) brig(c);
  pop();
  for (let j = 0; j < (H - horizon) / 50; j++) {
    for (let i = -1; i < W / 147 + 1; i++) {
      let x = (i + (j % 2) * 0.49) * 147,
        y = horizon + 23 + j * 50 + rnd() * 16;
      group(x, y, 0, 0.92 + rnd() * 0.43, 0.65 + rnd() * 0.42);
      const color = j < 2 ? mist : j % 3 === 0 ? teal : sea;
      fill('M-53 5Q-4 16 36 -9Q65 -31 91 -12Q74 -12 80 -4Q93 8 135 5L85 11 50 5Q26 22 -53 5Z', j < 3 ? sea : navy);
      fill('M-43 7Q7 13 41 -15Q64 -36 88 -11Q68 -22 77 -7L59 -13 63 -6 44 -8 51 -5Q18 11 -43 7Z', color);
      if (rnd() > 0.56) fill('M-22 19L23 14 36 18 91 16 43 24Z', j < 2 ? teal : sea);
      pop();
    }
  }
  // Hard-edged moon path and rough whitecaps.
  for (let i = 0; i < 70; i++) {
    let a = rnd() * rnd(),
      x = moon + (rnd() - 0.5) * r * (0.85 + 1.5 * a),
      v = horizon + 12 + a * H * 0.6;
    seg(x, v, x + rnd() * r * 0.44, v, a < 0.34 ? paper : teal, 2 + rnd() * 5);
  }
  wave(c, W * 0.072, H * 0.77, 1.31);
  wave(c, W * 0.011, H * 0.81, 0.81);
  wave(c, W * 0.941, H * 0.79, 1.66, -1);
  wave(c, W * 0.976, H * 0.92, 1.34, -1);
  wave(c, W * 0.788, H * 0.97, 0.81, -1);
  for (let j = 0; j < Math.min((W * H) / 490, 5800); j++) {
    c.fillStyle = rnd() > 0.6 ? '#ffebb82b' : '#0b112f29';
    c.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 5, rnd() * 2.4);
  }
  c.restore();
}
