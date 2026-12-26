import { random } from '../decks/palette';
import { brushes, type Ctx } from './ink';
import { FIRE, ease, flashAt, recoil, pose, joint, pt, between, length, type Point } from './motion';

// Four plates, ink and paper. Keep the light edges broken, like a hand-cut relief.
const black = '#0a1123',
  navy = '#152944',
  sea = '#157482',
  teal = '#42c7bb',
  mist = '#9ae3cd',
  paper = '#fff0bf',
  rust = '#be3232',
  red = '#ff4328',
  gold = '#ffb43b';
export function gleam(c: Ctx, x: number, y: number, r: number, color: string) {
  const { group, pop, fill } = brushes(c);
  group(x, y, 0, r * 0.01);
  fill('M0 -110L12 -14 70 1 14 13 1 112 -14 14 -74 0 -13 -14Z', color);
  pop();
}
export function brig(c: Ctx) {
  const { fill, group, pop, line, seg, dot } = brushes(c);
  group(507, 252, -0.095, 0.86, 0.86);
  fill('M-175 -44L-98 -19 -53 -19 14 -14 75 -22 106 -46 146 -54 142 -25 132 -26 107 4 -102 4 -109 -18Z', black);
  fill('M-89 -12L8 -8 114 -25 94 -18 31 -5 -66 -6Z', teal);
  for (let i = 0; i < 12; i++) dot(-72 + i * 14, -2 - i * i * 0.067, 1.87, paper);
  for (const [x, y, h] of [
    [81, -143, 0.73],
    [-68, -161, 0.84],
    [1, -217, 1],
  ]) {
    group(x, y, 0.065, h);
    seg(0, 0, 0, 188, black, 6);
    fill('M-2 0Q40 -24 66 2L37 0 58 11Q13 2 0 22Z', red);
    for (let j = 0; j < 3; j++) {
      group(0, j * 53 + 33, -0.085, 1 + j * 0.19, 1);
      seg(-39, 1, 36, -2, black, 4);
      fill('M-30 0L31 -2Q11 16 43 55L15 44 16 52 5 44Q-27 36 -49 52Q-47 28 -30 0Z', black);
      fill('M-31 1L23 1 -26 5 -45 45Z', sea);
      line('M-12 5L-23 25M-6 5L-14 21', navy, 2);
      pop();
    }
    if (x === 1) {
      group(-8, 109, -0.05, 1);
      fill('M-19 4Q-30 -21 0 -22Q27 -20 18 6L10 9 8 17 -7 16 -10 9Z', paper);
      fill('M-16 -8L-4 -2 -8 5 -15 2ZM15 -9L4 -2 9 4 14 2ZM0 1L-4 9H3Z', black);
      seg(-17, 16, 15, 22, paper, 3);
      seg(17, 15, -15, 23, paper, 3);
      pop();
    }
    pop();
  }
  line('M-153 -36L-81 -143 -11 -201 70 -123 132 -41', black, 1.8);
  pop();
}

export function gun(c: Ctx, t: number) {
  const { group, pop, line, fill, path, dot, seg } = brushes(c),
    kick = recoil(t);
  dot(585, 452, 253, black, 23);
  group(-kick, 0);
  const iron = '#234456';
  path('M448 396L451 342 499 327 541 295 683 298 725 341 750 352 749 401Z', rust, black, 8);
  fill('M447 349L548 326 716 346 738 358 529 351Z', red);
  for (let x of [476, 616, 716]) dot(x, 366, 6, gold);
  for (let x of [488, 690]) {
    group(x, 400, -kick / 52);
    dot(0, 0, 56, black);
    dot(0, 0, 47, iron);
    dot(0, 0, 41, black);
    for (let j = 0; j < 8; j++) {
      c.rotate(Math.PI / 4);
      seg(0, 12, 0, 44, rust, 11);
      seg(4, 22, 4, 32, gold, 3);
      dot(0, 50, 2, paper);
    }
    dot(0, 0, 20, black);
    dot(0, 0, 13, gold);
    dot(2, 1, 7, rust);
    pop();
  }
  // Cast sea beast with brass scales and hooked fangs.
  group(798, 302, -0.024);
  fill(
    'M-338 19L-378 19 -379 -2 -338 -3Q-322 -80 -232 -55L-82 -39 -25 -56 5 -49 11 31 2 45 -42 34 -229 46Q-311 67 -338 19Z',
    black,
  );
  fill('M-365 3L-365 13 -357 13 -356 2ZM-328 2Q-310 -72 -219 -44L-117 -37 -299 -30Z', teal);
  fill('M-314 -2L-289 -23 -135 -22 -166 -10 -251 1Z', iron);
  fill('M-260 31L-226 22 -132 16 -164 31Z', rust);
  for (let i = 0; i < 10; i++) seg(-251 + i * 13, -17, -268 + i * 13, -1, black, 3);
  for (let x of [-292, -238, -139]) {
    group(x, 0);
    path('M-5 -55L13 -54Q-3 4 12 49L-9 51Q-17 2 -5 -55Z', gold, black, 4);
    fill('M-12 4L5 -8 9 45 -6 47Z', rust);
    pop();
  }
  path(
    'M-28 44L-104 62 -91 43 -157 32 -119 10 -202 -1 -139 -22 -193 -73 -78 -37 -108 -79 -10 -47 -6 -24 -50 21Z',
    gold,
    black,
    6,
  );
  fill('M-15 -33L-73 -54 -55 -29 -151 -53 -106 -21 -153 -6 -90 6 -124 31 -36 22Z', rust);
  fill('M-18 -23L-58 -41 -53 -27 -102 -30 -61 11 -26 4Z', black);
  fill('M-34 -10L-75 -21 -56 -3 -43 -2Z', paper);
  dot(-48, -9, 5, red);
  path('M-47 9L13 -17 13 28 -56 39 -89 42Z', black, black, 4);
  fill('M-5 -19L-32 -3 -21 13 -18 -2 -10 6 -7 -6 -1 -2ZM-36 15L-31 26 -22 15 -15 24 -8 13 -3 21 -29 31Z', paper);
  fill('M-92 31L-63 10 -40 6 -70 25 -41 32Z', teal);
  path('M6 -45Q-14 -4 4 41Q17 2 6 -45Z', black, gold, 6);
  pop();
  path('M534 304L562 282 597 309 598 383 525 388Z', navy, black, 6);
  dot(562, 320, 22, gold);
  dot(562, 320, 14, black);
  gleam(c, 562, 320, 11, paper);
  pop();
  const cable = 'M' + (558 - kick) + ' 365Q' + (657 - kick * 0.65) + ' ' + (482 - kick * 1.36) + ' 801 428';
  line(cable, black, 17);
  line(cable, gold, 6);
  dot(800, 432, 13, black);
  dot(800, 432, 5, red);
}
export function pirate(c: Ctx, t: number) {
  const f = pose(t),
    { group, pop, line, path, fill, seg, bar, dot } = brushes(c),
    d = f.face;
  const { feet, hands, head, x, y, shoulders, lean } = f;
  dot(x, 465, 102, black, 9);
  for (let i = 0; i < 2; i++) {
    const boot = feet[i],
      hip = pt(x + (i ? -1 : 1) * 18 * d, y - 2),
      ankle = pt(boot.x, boot.y - 18);
    const knee = joint(hip, ankle, 69, 69, -d);
    bar(hip, knee, black, 45);
    bar(hip, knee, i ? sea : navy, 27);
    bar(knee, ankle, black, 38);
    bar(knee, ankle, navy, 21);
    group(knee.x, knee.y, atan(knee, ankle) - Math.PI * 0.5, d, 1);
    const h = length(knee, ankle);
    fill('M-32 -13L26 -8 14 12 12 ' + h + 'H-20L-18 21Z', black);
    fill('M-28 -10L24 -6 17 -1 -25 2 -13 21Z', rust);
    seg(9, 8, 8, h - 2, teal, 3);
    seg(-16, 21, 12, 14, gold, 4);
    pop();
    group(boot.x, boot.y, 0, d, 1);
    fill('M-21 -24L13 -22 29 -13 56 -10 51 -1 9 2 -25 1Z', black);
    fill('M6 -20L44 -11 18 -11Z', paper);
    pop();
  }
  const arm = (i: number) => {
    const a = shoulders[i],
      b = hands[i],
      e = joint(a, b, 68, 71, d);
    bar(a, e, black, 51);
    bar(e, b, black, 37);
    bar(a, e, i ? paper : teal, 39);
    bar(e, b, i ? gold : rust, 24);
    group(e.x, e.y, atan(a, e) - Math.PI * 0.5);
    path('M-34 -17L27 -24 33 6 -27 10Z', i ? paper : sea, black, 5);
    fill('M-25 -10L23 -14 -16 -3Z', navy);
    pop();
    const band = between(b, e, 0.4);
    group(band.x, band.y, atan(e, b) - Math.PI * 0.5);
    fill('M-23 -17L21 -21 15 16 -15 17Z', black);
    seg(-13, 6, 15, 0, red, 6);
    pop();
  };
  arm(0);
  group(x, y, lean, d, 1);
  // Broad coat, long split tails, striped shirt and shoulder clasp.
  const lift = 13 * Math.sin(t * 6) + f.running * 29;
  path(
    'M-31 -6L-119 ' +
      (75 - lift) +
      ' -85 66 -96 89 -52 56 -61 80 27 17 71 39 35 -21 48 -95 61 -138 -9 -98 -61 -135 -63 -74Z',
    navy,
    black,
    10,
  );
  fill('M-44 -13L-128 ' + (71 - lift) + ' -76 49 -85 68 -37 16 -59 57 6 3Z', red);
  fill('M-41 -10L-88 ' + (62 - lift) + ' -62 37 -68 49 9 3Z', rust);
  fill('M-47 -98L-15 -84 27 -98 12 -12Z', paper);
  fill('M-26 -76L24 -81 23 -73 -19 -66ZM-4 -48L22 -52 20 -46 0 -39Z', red);
  fill('M-67 -133L-6 -76 -23 -78 -1 -33 -43 -62 -34 -66Z', teal);
  fill('M57 -125L20 -77 38 -83 22 -42 49 -78 42 -78Z', gold);
  for (let i = 0; i < 3; i++) dot(-31 + 5 * i, -59 + 13 * i, 4, gold);
  path('M-51 -27L41 -18 45 4 -50 -2Z', black, black, 4);
  path('M-3 -24L19 -22 20 -4 -6 -6Z', gold, black, 3);
  fill('M2 -19L15 -18 14 -9 1 -10Z', black);
  pop();
  arm(1);
  const { rammer: r } = f;
  c.save();
  c.beginPath();
  c.rect(802, 42, 409, 453);
  c.clip();
  bar(r.tip, r.butt, black, 16);
  bar(r.tip, r.butt, gold, 6);
  group(r.tip.x, r.tip.y, r.a);
  path('M-13 -16L16 -14 21 14 -16 16Z', rust, black, 6);
  seg(6, -11, 6, 11, paper, 4);
  pop();
  c.restore();
  // Hooked profile, triangular beard, red knotted silk. Preserve the eye in recoil.
  group(head.x + f.push * 18, head.y - 20, lean * 0.51 - f.recoilPose * 0.12, d, 1);
  group(-51, -46, Math.sin(t * 7) * 0.1 - f.running * 0.18);
  path('M5 -16Q-37 1 -76 -16L-121 -3 -94 4 -110 14Q-58 -5 -8 12L-47 32 -60 72 -33 55 -35 65 18 1Z', red, black, 5);
  fill('M-5 3L-81 -11 -111 -4 -58 -5Z', gold);
  pop();
  path('M-63 -4L-74 -56 -13 -76 53 -42 59 -6 81 14 53 15 41 56 -47 49 -76 65 -68 36 -92 46Z', black, black, 7);
  fill('M-21 -39L58 -47 55 -19 46 -11 76 11 45 11 53 32 10 27 -12 10Z', gold);
  fill('M29 -33L59 -44 54 -23 43 -9 73 10 47 9 30 -7Z', paper);
  fill('M22 10L55 11 46 18Z', rust);
  path('M-38 -9Q-77 -26 -54 19L-34 27Z', gold, black, 5);
  dot(-49, 23, 16, gold);
  dot(-49, 23, 9, black);
  fill('M-59 3L-43 10 -48 3Z', rust);
  fill('M-42 8L-13 19 17 28 47 21 60 38 51 71 44 53 30 91 24 75 14 114 -12 82 -15 98 -41 45 -58 50Z', black);
  fill('M-45 28L-16 55 -21 40 12 92 -32 59 -25 58Z', sea);
  fill('M2 27L27 16 51 19 81 29 89 19 78 43 53 41 27 28Z', black);
  fill('M24 22L41 20 69 29 44 26Z', teal);
  fill('M19 44L49 39 39 49 29 49Z', paper);
  fill('M-47 -25L51 -9 57 -18 -26 -40Z', black);
  fill('M-16 -28L24 -24 16 1 -2 8 -20 -6Z', black);
  seg(-16, -19, 8, -13, navy, 4);
  if (f.recoilPose > 0.27 || Math.abs(0.82 - t) < 0.05) seg(24, -1, 46, -7, black, 6);
  else {
    fill('M22 -15L50 -11 39 0 24 -2Z', paper);
    dot(39, -8, 5, black);
  }
  fill('M17 -11L24 -28 58 -16 35 -16 22 -8Z', black);
  path('M-73 -29L-62 -73 -27 -102 14 -96 57 -67 66 -34 31 -38 -34 -27 -68 -13Z', red, black, 7);
  fill('M-58 -70L-28 -97 14 -90 48 -68 3 -78 11 -72 -23 -80Z', gold);
  fill('M-66 -48L23 -57 58 -43 -29 -40 -55 -31Z', rust);
  fill('M-68 -28L-26 -39 60 -43 -12 -32Z', gold);
  gleam(c, 13, -51, 12, paper);
  pop();
  if (f.hauling > 0) {
    const cord = `M${508 - recoil(t)} 253Q${446 - recoil(t)} ${322 - 41 * f.hauling} ${hands[0].x} ${hands[0].y}L${hands[1].x} ${hands[1].y}l-8 19`;
    line(cord, black, 10);
    line(cord, gold, 4);
  }
  for (const b of hands) {
    group(b.x, b.y, t < 1.62 ? r.a : 0.16, d, 1);
    path('M-18 -7L-12 -18 16 -14 20 0 11 15 -10 14 -18 4Z', gold, black, 5);
    fill('M-14 -8L-8 -15 13 -11 -4 -7 -6 -1Z', paper);
    for (let i = 0; i < 3; i++) seg(i * 7 - 4, -9, i * 7 - 2, -2, rust, 2);
    pop();
  }
}
const atan = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
export function figures(c: Ctx, t: number, reduced: boolean) {
  const { seg } = brushes(c);
  c.save();
  c.lineJoin = 'miter';
  c.lineCap = 'butt';
  c.miterLimit = 3;
  if (!reduced && t > 1.73 && t < 2.87)
    for (let j = 0; j < 7; j++) {
      const a = pose(t).x,
        y = 345 + Math.sin(j * 7) * 72;
      seg(a + 65, y, a + 134 + Math.sin(j * 13) * 80, y, j % 2 ? red : paper, 1 + (j % 3));
    }
  gun(c, t);
  pirate(c, t);
  flash(c, t, reduced);
  c.restore();
}
export function flash(c: Ctx, t: number, reduced: boolean) {
  const { group, pop, path, fill, line } = brushes(c);
  const age = t - FIRE;
  if (age >= 0 && age < 1.32) {
    group(806 - recoil(t), 302);
    if (age < 0.355) {
      const k = reduced ? 0.6 : Math.pow(flashAt(t), 0.43);
      group(0, 0, 0, k, k);
      path(
        'M-7 -9L26 -79 118 -84 97 -179 266 -102 421 -143 311 -47 696 -1 403 35 483 104 198 57 121 171 91 82 6 58Z',
        red,
        black,
        8,
      );
      fill(
        'M-6 4L58 -69 69 -41 112 -51 129 -117 189 -65 285 -72 229 -43 450 -20 359 7 400 57 220 28 236 49 140 38 102 84 49 22Z',
        gold,
      );
      fill('M-7 1L96 -45 71 -21 177 -37 163 -14 401 -6 241 7 264 21 144 9 177 41 85 16 62 35Z', paper);
      pop();
    }
    if (!reduced) {
      const rnd = random(117);
      for (let i = 0; i < 8; i++) {
        const b = age - i * 0.022;
        if (b < 0.02) continue;
        const x = rnd() * 130 + b * (122 + rnd() * 220),
          y = (rnd() - 0.5) * (97 + b * 180) - 147 * b * b;
        const k = Math.min(1, b * 3.52) * (1 - ease(0.55, 1.08, b)) * (0.38 + 0.78 * rnd());
        if (k < 0.014) continue;
        group(x, y, b * 1.65, k);
        path(
          'M-76 17Q-86 -11 -62 -19Q-68 -69 -25 -66Q-3 -93 29 -55Q79 -60 73 -16Q96 22 51 42Q41 73 2 53Q-17 89 -50 46Q-67 52 -76 17Z',
          mist,
          black,
          6,
        );
        fill(
          'M-71 2Q-51 -23 -44 -7Q-50 -50 -15 -45Q9 -82 19 -27Q33 -44 60 -28Q22 -14 19 23Q-42 -15 2 -31Q-39 -35 -21 25Z',
          paper,
        );
        line('M-57 19Q-25 50 24 32Q62 6 34 -10Q11 -16 29 8', sea, 5);
        pop();
      }
      for (let j = 0; j < 27; j++) {
        const dx = 120 + 920 * rnd(),
          dy = rnd() * 646 - 365;
        if (age < 0.7) gleam(c, age * dx, age * dy + 133 * age * age, rnd() * 16 * (1 - age), j % 2 ? gold : red);
      }
    }
    pop();
  }
}
