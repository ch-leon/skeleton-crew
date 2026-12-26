import { type Ctx, brushes } from '../study/ink';
import { gleam } from '../study/woodcut';
import { black, navy, slate, sea, teal, mist, paper, gold, wood, oak, rust, red } from './palette';

export function skull(c: Ctx, x: number, y: number, s: number, light = paper, dark = black) {
  const { group, pop, path, fill, seg } = brushes(c);
  group(x, y, 0, s);
  for (const a of [-1, 1]) {
    group(0, 0, 0, a, 1);
    path('M-60 -43L61 37 70 39 58 44 58 54 46 44 -62 -35 -71 -35 -66 -45 -64 -53Z', light, dark, 3);
    pop();
  }
  path('M-41 7Q-59 -47 0 -51Q58 -47 41 6L25 15 20 35 -21 35 -25 16Z', light, dark, 6);
  fill('M-32 -20L-6 -9 -13 3 -27 2ZM31 -20L6 -9 12 4 25 2ZM0 0L-7 14 5 13Z', dark);
  for (const i of [-10, 0, 10]) seg(i, 26, i, 35, dark, 4);
  pop();
}
export function lamp(c: Ctx, x: number, y: number, scale = 1) {
  const { group, pop, path, fill, halo, seg } = brushes(c);
  group(x, y, 0, scale);
  halo(0, 0, 76, '#ffae3a91');
  path('M-16 -17L-8 -24 7 -24 16 -17 12 19 -11 19Z', gold, black, 4);
  fill('M-12 -12H11L6 12H-7Z', paper);
  seg(0, -13, 0, 14, wood, 2);
  seg(-16, -15, 16, -15, black, 4);
  seg(-12, 15, 12, 15, black, 4);
  pop();
}
export function keg(c: Ctx, x: number, y: number, s = 1) {
  const { group, pop, path, dot, seg, line } = brushes(c);
  group(x, y, 0, s);
  path('M-30 -80Q-42 -40 -30 -2Q-1 9 30 -2Q42 -41 30 -80Z', wood, black, 6);
  for (let i = -2; i <= 2; i++) line('M' + i * 11 + ' -76q' + i * 4 + ' 38 0 74', oak, i < 1 ? 6 : 2);
  for (let j of [-65, -24]) {
    line('M-34 ' + j + 'q35 12 68 0', black, 16);
    line('M-34 ' + j + 'q35 12 68 0', slate, 8);
    dot(16, j + 4, 2, paper);
  }
  dot(0, -80, 33, black, 10);
  dot(0, -80, 29, gold, 7);
  dot(0, -80, 25, oak, 5);
  seg(-10, -78, -3, -84, black, 2);
  pop();
}
export function box(c: Ctx, x: number, y: number, s = 1) {
  const { group, pop, path, seg, fill, dot } = brushes(c);
  group(x, y, 0, s);
  path('M-42 -69H28L42 -61V0H-42Z', oak, black, 5);
  fill('M28 -67L42 -61V0H28Z', '#4d2631');
  for (let i = -30; i < 27; i += 11) seg(i, -60, i, -6, black, 2);
  for (const [a, b, X, Y] of [
    [-38, 0, -38, -65],
    [24, 0, 24, -65],
    [-38, -3, 24, -64],
    [24, -3, -38, -64],
    [-40, -63, 25, -63],
    [-40, -5, 25, -5],
  ]) {
    seg(a, b, X, Y, black, 12);
    seg(a, b, X, Y, wood, 7);
    seg(a, b - 2, X, Y - 2, gold, 1.5);
  }
  for (let i of [-38, 24]) for (const j of [-63, -5]) dot(i, j, 2, black);
  pop();
}
export function wheel(c: Ctx, x: number, y: number, r: number, turn: number, helm = true) {
  const { group, pop, dot, seg } = brushes(c);
  group(x, y, turn, r / 80);
  dot(0, 0, 65, black);
  dot(0, 0, 59, helm ? wood : teal);
  dot(0, 0, 51, helm ? gold : sea);
  dot(0, 0, 48, black);
  dot(0, 0, 42, navy);
  for (let i = 0; i < 8; i++) {
    c.rotate(Math.PI / 4);
    seg(0, 10, 0, helm ? 81 : 51, black, 14);
    seg(0, 12, 0, helm ? 79 : 50, helm ? wood : slate, 8);
    seg(-2, 24, -2, 52, gold, 3);
    if (helm) dot(0, 77, 6, gold);
    dot(0, 55, 3, paper);
  }
  dot(0, 0, 24, black);
  dot(0, 0, 19, gold);
  dot(0, 0, 13, rust);
  dot(0, 0, 7, black);
  pop();
}
// Small jointed deck crew. Feet stay down as each torso moves.
export function hand(c: Ctx, x: number, y: number, s: number, t: number, kind = 0, foe = false) {
  const { group, pop, dot, bar, seg, fill, path, line } = brushes(c);
  const coat = foe ? rust : [sea, rust, navy, sea, '#534578',navy][kind],
    accent = foe ? red : [teal, red, gold, mist, '#a299e5',red][kind];
  const phase = Math.sin(t * 2.1 + kind),
    look = kind === 1;
  group(x, y, 0, s, Math.abs(s));
  dot(0, 0, 44, '#060a1ba8', 6);
  for (let i of [-1, 1]) {
    seg(i * 9, -53, i * 21, -12, black, 19);
    seg(i * 10, -49, i * 19, -22, slate, 8);
    path('M' + (i * 21 - 11) + ' -21h21v8l11 6v7h-33Z', black, black, 3);
    seg(i * 21 - 8, -18, i * 21 + 8, -18, gold, 3);
  }
  group(0, -52 + phase * 2, phase * 0.032);
  path('M-22 -49L12 -55 24 -39 21 3 33 22 -9 10 -41 26 -28 -7Z', coat, black, 6);
  fill('M-14 -46L13 -49 9 -7 -4 -14Z', paper);
  fill('M-31 7L-56 23 -42 3 -75 10 -49 -5 -21 -8Z', accent);
  seg(-25, -3, 21, -5, black, 10);
  seg(2, -4, 14, -5, gold, 6);
  group(0, -66, phase * 0.048);
  path('M-28 -13L10 -29 24 -14 24 -2 33 5 20 9 18 24 -7 22 -28 31 -29 13 -42 16Z', black, black, 4);
  fill('M-12 -12L21 -17 21 -2 30 5 16 9 16 15 -5 15 -12 1Z', gold);
  fill('M1 -11L20 -14 20 0 27 5 11 6Z', paper);
  seg(6, -3, 20, -6, black, 4);
  dot(14, 0, 3, black);
  dot(-15, 7, 6, gold);
  dot(-15, 7, 3, black);
  if(kind===4 && !foe){
    path('M-45 25L-50 -7 -31 -40 10 -54 41 -23 29 -9 12 -22 -16 -7 -10 15 -28 39Z','#584577',black,5)
    fill('M-41 3L-29 -33 9 -51 30 -30 2 -35Z',accent)
    path('M-18 12L23 16 12 34 -15 31Z',teal,black,4)
  } else if (kind === 0 || foe) {
    path('M-31 -12L-52 -41 -22 -37 -9 -55 13 -54 30 -36 53 -42 33 -16Z', black, black, 5);
    line('M-45 -40L-27 -19 28 -22 46 -41', accent, 5);
    skull(c, 1, -37, 0.22);
    fill('M-7 7L9 13 24 8 22 25 10 41 6 31 -4 33 -17 15Z', black);
  } else {
    path('M-34 -7Q-35 -44 0 -39L21 -30 30 -11 -34 -4 -58 8 -54 -1 -78 -10 -46 -15Z', accent, black, 4);
    seg(-29, -15, 20, -21, paper, 3);
    if (kind === 2) fill('M-23 -37L-62 -61 -51 -40 -67 -37 -32 -26Z', gold);
  }
  pop();
  if (look) {
    group(10, -67, phase * 0.08 - 0.09);
    seg(6, 0, 80, 0, black, 17);
    seg(6, 0, 73, 0, gold, 9);
    seg(36, 0, 74, 0, oak, 10);
    seg(70, -1, 84, -1, black, 25);
    seg(72, -1, 79, -1, gold, 19);
    dot(85, 0, 4, teal, 9);
    pop();
  }
  const target = look ? { x: 45, y: -68 + phase * 3 } : { x: 43, y: -30 + phase * 6 };
  const elbow = { x: -6, y: look ? -21 : -12 };
  for (let i = 0; i < 2; i++) {
    const color = i ? coat : black,
      len = i ? 12 : 21;
    bar({ x: -17, y: -42 }, elbow, color, len);
    bar(elbow, target, i ? paper : black, len);
  }
  dot(target.x, target.y, 10, black);
  dot(target.x, target.y, 7, gold);
  pop();
  pop();
}
// Each station has a distinct silhouette and a moving working part.
export function fixture(c: Ctx, id: number, t: number) {
  const { group, pop, dot, seg, line, path, fill, halo } = brushes(c);
  switch (id) {
    case 0:
      path('M-44 0L-24 -98 20 -98 46 0Z', oak, black, 6);
      wheel(c, 0, -88, 79, Math.sin(t) * 0.28);
      break;
    case 1:
      keg(c, 59, 0, 0.9);
      box(c, 0, 0, 0.72);
      group(10, -54, -0.17);
      path('M-35 -31H36L31 3H-29Z', paper, black, 4);
      line('M-27 -21L-6 -9 10 -19 21 -13', rust, 4);
      pop();
      break;
    case 2:
      path('M-62 0L-45 -57 6 -83 47 -43 65 0Z', wood, black, 7);
      group(0, -80, -0.24 + Math.sin(t) * 0.025);
      path('M-100 13L-71 -16H51L67 3 39 18Z', sea, black, 7);
      seg(-108, -11, 92, -11, black, 17);
      seg(-103, -11, 98, -11, gold, 7);
      path('M71 -11L53 -43 143 -11 57 19Z', paper, black, 6);
      fill('M79 -11L115 -11 71 7Z', teal);
      line('M37 -65Q-6 -18 45 36', black, 14);
      line('M35 -60Q-3 -14 45 34', gold, 6);
      line('M38 -65L-83 -8 42 36', black, 4);
      pop();
      wheel(c, 0, -59, 41, t * 0.14, false);
      break;
    case 3:
      seg(0, -159, 0, 0, black, 35);
      seg(0, -159, 0, 0, wood, 21);
      group(0, -149, -0.09);
      seg(-103, 0, 104, 0, black, 14);
      seg(-101, -2, 102, -2, gold, 4);
      path('M-87 3H86Q66 46 97 101Q30 145 -106 102Q-73 73 -87 3Z', paper, black, 6);
      fill('M-76 9Q-49 65 -84 93Q-20 116 84 99Q4 141 -100 100Q-68 48 -82 10Z', teal);
      fill('M22 3H50Q30 54 53 109L25 114Q6 58 22 3Z', red);
      for (let a of [-65, 65]) line('M' + a + ' 1q-14 78 2 106', black, 4);
      pop();
      break;
    case 4:
      halo(0, -84, 140, '#32fce6ae');
      for (let i of [-1, 1]) {
        group(0, 0, 0, i, 1);
        path('M-97 -143L-51 -77 -61 -58 -18 -31 -10 -12 -82 -10 -54 -26 -92 -56 -80 -73Z', sea, black, 6);
        fill('M-91 -127L-58 -73 -68 -52 -33 -31 -84 -55 -71 -74Z', mist);
        pop();
      }
      group(0, -102 + Math.sin(t * 2) * 7);
      path('M0 -60L41 0 0 61 -41 0Z', teal, black, 7);
      fill('M0 -55L0 53 36 0 0 8 -35 0Z', sea);
      gleam(c, 0, 0, 33, paper);
      pop();
      path('M-82 -24H82L98 -1H-98Z', gold, black, 6);
      break;
    case 6:
      for (const i of [-1, 1]) {
        seg(i * 107, -150, i * 107, 0, black, 14);
        seg(i * 107, -151, i * 107, -8, wood, 7);
        dot(i * 107, -146, 8, gold);
      }
      for (const y of [-134, -81]) {
        group(0, y, Math.sin(t) * 0.015);
        path('M-104 0Q-17 48 104 0Q0 133 -104 0Z', paper, black, 5);
        fill('M-95 9L-30 42 11 45 50 37 91 11Q9 111 -95 9Z', teal);
        fill('M-53 20L-31 22 -17 53 -31 49ZM14 23L26 19 33 55 21 50Z', rust);
        pop();
      }
      break;
    case 7:
      box(c, -50, -4, 1.2);
      box(c, 43, -4, 1.08);
      box(c, -12, -85, 0.93);
      keg(c, 90, 0, 1.13);
      break;
    case 8:
      line('M-112 1V-99Q-114 -140 -72 -140H8V-88', black, 39);
      line('M-112 1V-99Q-114 -140 -72 -140H8V-88', sea, 25);
      line('M-119 -60V-111Q-114 -147 -72 -147H4', teal, 5);
      for (const y of [-37, -91]) seg(-132, y, -92, y, gold, 9);
      path('M-70 -8V-84H45V-22H69V-2Z', wood, black, 6);
      wheel(c, 10, -78, 94, t * 0.63, false);
      break;
  }
}

export function medal(ctx: Ctx, id: number, enemy: boolean) {
  const { group, pop, dot, seg, path } = brushes(ctx);
  ctx.clearRect(0, 0, 128, 128);
  group(64, 64);
  dot(0, 0, 61, enemy ? red : gold);
  dot(0, 0, 57, black);
  dot(0, 0, 52, navy);
  if (enemy) {
    skull(ctx, 1, -1, 0.63);
  } else if (id === 5) {
    group(0, 0, -0.3);
    path('M-39 -21H24L40 -28V7L25 1H-32L-43 -9Z', teal, black, 6);
    seg(30, -24, 30, 6, gold, 7);
    seg(-29, -16, 15, -16, paper, 3);
    dot(-15, 17, 23, black);
    dot(-15, 17, 17, wood);
    dot(-15, 17, 9, gold);
    pop();
  } else {
    group(0, 32, 0, id === 2 ? 0.29 : 0.38);
    fixture(ctx, id, 0);
    pop();
  }
  pop();
}
