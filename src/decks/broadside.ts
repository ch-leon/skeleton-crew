import { type Ctx, brushes } from '../study/ink';
import { figures, gleam } from '../study/woodcut';
import { FLOOR } from '../study/motion';
import { wave } from './tide';
import {
  black,
  deep,
  navy,
  slate,
  sea,
  teal,
  mist,
  paper,
  gold,
  wood,
  oak,
  rust,
  red,
  random,
} from './palette';
import { box, fixture, hand, keg, lamp, skull } from './props';
export const W = 450,
  H = 220;
// All anchors are local to an unmirrored working bay. Both hulls and the drill
// use the same fixture coordinates. The standing line comes from Rook’s boots.
export const GUN = { x: 8, y: 25, scale: 0.36 };
export const FEET_Y = GUN.y + FLOOR * GUN.scale;
export const LADDER_X = 72;
export const center = (i: number) => ({ x: ((i % 3) + 0.5) * W, y: (Math.floor(i / 3) - 0.5) * H });
export function hull(c: Ctx, foe: boolean) {
  const { group, pop, dot, fill, seg, path, shade, line } = brushes(c),
    rand = random(550);
  const main = foe ? rust : sea,
    lit = foe ? red : teal,
    cloth = foe ? navy : paper;
  c.save();
  // The main and two smaller masts, standing rigging, painted canvas.
  for (const [x, y, k] of [
    [195, -595, 0.65],
    [1160, -610, 0.66],
    [675, -880, 1],
  ]) {
    group(x, 0);
    seg(0, 0, 0, y, black, 35 * k);
    seg(-2, 0, -2, y, wood, 19 * k);
    for (let j = 0; j < 7; j++) seg(-17 * k, y + j * 86 * k, 16 * k, y + j * 86 * k, gold, 7 * k);
    for (let d of [-1, 1]) {
      group(0, 0, 0, d, 1);
      line('M0 ' + (y + 82 * k) + 'Q' + 154 * k + ' ' + y * 0.51 + ' ' + 484 * k + ' -16', black, 6);
      for (let a of [137, 208]) seg(0, y + 99 * k, a * k, 0, black, 6);
      for (let i = 1; i < 15; i++) {
        const n = i / 15;
        seg(n * 137 * k, (y + 99 * k) * (1 - n), n * 208 * k, (y + 99 * k) * (1 - n), navy, 4);
      }
      pop();
    }
    group(0, y, 0, k);
    dot(0, 0, 18, black);
    dot(0, -3, 12, gold);
    for (const [dy, f] of [
      [105, 0.75],
      [300, 1.04],
    ]) {
      group(0, dy, -0.045, f);
      seg(-312, 0, 329, 0, black, 24);
      seg(-310, -5, 324, -5, wood, 8);
      path('M-277 5Q-287 138 -350 246Q-136 197 -68 240Q124 277 304 220Q244 145 262 4Z', cloth, black, 9);
      fill(
        'M-279 10Q-271 134 -316 219L-282 211 -257 168 -259 203Q-161 193 -70 223L83 235Q229 232 282 217Q162 266 -57 237Q-155 202 -340 237Z',
        lit,
      );
      fill(
        'M151 13H205Q196 113 246 216L182 225Q137 104 151 13ZM-232 14L-192 15Q-183 87 -215 199L-265 210Q-222 91 -232 14Z',
        main,
      );
      fill('M-269 12L243 10 128 26 -141 31Z', foe ? slate : '#fab855');
      for (let i = 0; i < 15; i++) seg(-250 + i * 35, -9, -251 + i * 35, 17, black, 4);
      if (x === 675 && dy === 300) {
        if (foe) skull(c, -9, 134, 1.68);
        else {
          group(-10, 132, -0.06, 1.14);
          dot(0, -61, 20, navy);
          dot(0, -61, 9, paper);
          fill(
            'M-9 -50H9L11 -24H36V-11H12L14 50Q47 48 65 24L48 23 87 -3 86 45 73 33Q48 64 0 84Q-50 62 -73 33L-87 45 -87 -3 -48 23 -65 24Q-44 49 -14 50L-12 -11H-36V-24H-10Z',
            navy,
          );
          gleam(c, 0, 18, 15, teal);
          pop();
        }
      }
      pop();
    }
    path('M-78 75H79L57 127H-54Z', wood, black, 8);
    seg(-79, 78, 80, 78, gold, 10);
    seg(-57, 108, 60, 108, black, 10);
    pop();
    pop();
  }
  // Gold strakes follow the stern and taper to a narrow keel.
  line('M1222 6L1572 -157', black, 32);
  line('M1222 6L1572 -157', wood, 17);
  for (let i = 0; i < 5; i++) seg(1453 + i * 18, -119 - i * 8, 1468 + i * 18, -87 - i * 8, gold, 6);
  line('M1170 -546Q1310 -285 1540 -143', black, 6);
  path(
    'M-206 -89L-8 -61 11 -21H1348L1554 -79Q1498 324 1300 473L1163 520H146Q-68 512 -115 293Z',
    black,
    black,
    13,
  );
  path(
    'M-194 -76L-8 -40 7 36 1351 41 1541 -64Q1494 301 1287 466L1138 508H165Q-62 494 -105 275Z',
    main,
    black,
    6,
  );
  for (let i = 0; i < 6; i++) {
    const y = i * 16;
    line(
      'M-161 ' +
        (59 + y) +
        'Q-93 ' +
        (490 + y * 0.14) +
        ' 173 ' +
        (453 + y * 0.51) +
        'H1174Q1439 ' +
        (438 + y * 0.22) +
        ' 1506 ' +
        (44 + y),
      i % 2 ? black : navy,
      i % 2 ? 5 : 26,
    );
  }
  for (const [y, color, size] of [
    [-30, gold, 9],
    [-2, black, 10],
    [14, lit, 10],
  ] as const) {
    group(0, y);
    line('M-159 23L-125 171 -13 202H1353L1482 148 1515 25', color, size);
    line('M-91 318L-62 374 38 462H1295L1393 367', color, size);
    pop();
  }
  for (let j = 0; j < 3; j++) {
    group(-138 + 48 * j, 29 + j * 6, -0.12);
    path('M-14 87V0Q0 -33 14 0V87Z', gold, black, 9);
    seg(-11, 32, 10, 32, black, 5);
    seg(0, 2, 0, 82, black, 4);
    pop();
  }
  for (const [x, y] of [
    [-77, 250],
    [1416, 142],
    [1397, 218],
    [1370, 305],
  ]) {
    dot(x, y, 28, black);
    dot(x, y, 22, gold);
    dot(x, y, 15, navy);
    dot(x - 4, y - 6, 5, teal);
  }
  group(1453, 5, 0.24);
  path('M-45 80L-24 -26 -66 -99 -3 -65 28 -125 38 -84 94 -84 68 -44 111 -12 58 8 31 0Z', gold, black, 9);
  fill('M-38 55L-9 -31 -40 -74 5 -50 25 -92 28 -63 69 -72 54 -49 25 -16 63 -26 80 -14 35 -10Z', rust);
  dot(25, -42, 11, black);
  dot(28, -43, 5, paper);
  pop();
  // Rails behind the open, continuous weather deck.
  for (let x = -180; x < 1420; x += 57) {
    seg(x, 2, x, -87, black, 16);
    seg(x, 0, x, -87, wood, 6);
    dot(x, -88, 8, gold);
  }
  for (let y of [-79, -43, -12]) {
    seg(-202, y, 1434, y, black, 18);
    seg(-203, y - 3, 1437, y - 3, y === -79 ? gold : main, 7);
  }
  for (let x of [-157, 1380]) {
    seg(x, 5, x, -163, black, 16);
    seg(x, -154, x + 46, -154, black, 12);
    lamp(c, x + 42, -131, 1.15);
  }
  for (let i = 3; i < 9; i++) {
    const { x, y } = center(i);
    group(x, y + H / 2);
    c.fillStyle = shade(
      -H,
      0,
      i === 4 ? '#094355' : deep,
      i === 4 ? '#0c777a' : i === 8 ? '#185168' : '#643333',
      deep,
    );
    c.fillRect(-W / 2, -H, W, H);
    for (let j = 0; j < 6; j++) {
      seg(-W / 2, -j * 39 - 3, W / 2, -j * 39 - 3, '#080d22a1', 5);
      for (let l = 0; l < 5; l++) {
        let u = rand() * 350 - 212,
          v = -j * 39 - 14 - rand() * 22;
        seg(u, v, u + rand() * 61, v, '#ffc2632b', 3);
      }
    }
    for (let d of [-1, 1]) {
      group(0, 0, 0, d, 1);
      path('M87 -212L208 -103 219 -113 219 -210Z', oak, black, 7);
      line('M145 -201L208 -144', wood, 6);
      dot(187, -185, 6, gold);
      // Keep the lower hatch clear of the porthole.
      if (i >= 6 && d === -1) {
        pop();
        continue;
      }
      const px = i === 5 ? 140 : 127;
      dot(px, -120, 38, black);
      dot(px, -120, 33, wood);
      dot(px, -120, 26, navy);
      dot(px, -120, 21, i > 5 ? sea : teal);
      seg(px - 15, -113, px + 14, -125, mist, 4);
      seg(px - 21, -120, px + 21, -120, black, 4);
      seg(px, -141, px, -99, black, 4);
      pop();
    }
    for (let j = 0; j < 3; j++) seg(-219, -34 + j * 10, 217, -34 + j * 10, j === 0 ? wood : oak, 9);
    lamp(c, i >= 6 ? 174 : -174, -160, 0.84);
    if (i === 3 || i === 6) box(c, 164, -24, 0.85);
    if (i === 8) keg(c, 154, -25, 1.2);
    pop();
  }
  // Two open passageways per working deck, with solid outer hull posts.
  for (const x of [0, W, 2 * W, 3 * W]) {
    for (const y of [0, H]) {
      group(x, y);
      const outer = x === 0 || x === 3 * W;
      const end = outer ? H : 52;
      seg(0, 0, 0, end, black, 33);
      seg(0, 0, 0, end, wood, 16);
      seg(-5, 0, -5, end, oak, 9);
      if (!outer) {
        path('M-33 188V77Q0 23 33 77V188Z', deep, black, 9);
        fill('M-30 183V78Q0 29 30 78V93Q0 48 -18 86V169Z', black);
        fill('M-30 186L-18 166H19L30 186Z', oak);
        seg(-22, 175, 23, 175, wood, 3);
        line('M-33 188V77Q0 23 33 77V188', wood, 5);
        seg(-34, 188, 34, 188, gold, 5);
      }
      for (const v of outer ? [24, 188] : [24]) {
        seg(-16, v, 16, v, black, 18);
        seg(-13, v, 13, v, slate, 10);
        dot(0, v, 4, gold);
      }
      pop();
    }
  }
  for (let v of [0, 220, 440]) {
    seg(-22, v, 1367, v, black, 26);
    seg(-19, v - 3, 1365, v - 3, v === 0 ? gold : wood, 9);
    seg(0, v + 6, 1351, v + 6, main, 4);
    for (let i = 0; i < 16; i++) dot(14 + i * 88, v, 3, gold);
  }
  // Each vertical route connects the hold to the gun deck. The open deck
  // is scenery, so no ladder continues above the gun deck.
  for (let col = 0; col < 3; col++) {
    group(col * W + LADDER_X, FEET_Y);
    seg(-30, 12, 30, 12, black, 31);
    for (const x of [-18, 18]) {
      seg(x, 0, x, H, black, 13);
      seg(x, 0, x, H, wood, 7);
      dot(x, 0, 5, gold);
    }
    for (let y = 12; y < H; y += 27) {
      seg(-23, y, 23, y, black, 10);
      seg(-21, y, 21, y, gold, 5);
    }
    pop();
  }
  keg(c, 30, -15, 0.96);
  box(c, 581, -16, 0.92);
  keg(c, 1010, -11, 1.1);
  for (let j = 0; j < 17; j++) {
    dot(68 + 76 * j, 481, 10, black);
    dot(68 + 76 * j, 481, 5, j % 2 ? gold : lit);
  }
  c.restore();
}

export function crewAndSea(c: Ctx, foe: boolean, t: number, shot: number, quiet: boolean, live?: {hideCrew:boolean; gun?:(c:Ctx)=>void}) {
  const { group, pop, path, fill, seg } = brushes(c);
  for (const [x, y, k] of [
    [195, -595, 0.65],
    [1160, -610, 0.66],
    [675, -880, 1],
  ]) {
    group(x, y + 8, 0, k);
    const a = 19 * Math.sin(t * 3 + k * 3),
      b = 18 * Math.sin(t * 3 - 1.2);
    path(
      'M0 0Q-78 ' +
        (-41 + a) +
        ' -154 -17L-271 ' +
        (-43 + b) +
        ' -209 ' +
        (6 + b) +
        ' -279 ' +
        (52 + b) +
        'Q-176 82 -112 ' +
        (51 + a) +
        'L0 63Z',
      foe ? black : red,
      black,
      6,
    );
    fill('M-9 8L-106 ' + (1 + a) + ' -147 6 -220 ' + (-15 + b) + ' -158 17Z', gold);
    pop();
  }
  for (let i = 0; i < 9; i++) {
    const { x, y } = center(i);
    group(x, y - H / 2 + (i < 3 ? H - 12 : FEET_Y));
    if (i === 5) {
      group(GUN.x - W / 2, GUN.y - FEET_Y, 0, GUN.scale);
      if (live?.gun) live.gun(c);
      else figures(c, shot, quiet);
      pop();
    } else {
      group([37, -52, 22, 11, -4, 0, 0, 0, 19][i], 0);
      fixture(c, i, t);
      pop();
      if (i === 0) hand(c, -70, 0, 1.07, t, 0, foe);
      if (i === 1) hand(c, 38, 0, 1.06, t, 1, foe);
      if (!live?.hideCrew && i === 4) hand(c, -114, 0, 0.96, t, 2, foe);
      if (!live?.hideCrew && i === 8) hand(c, 117, 0, -0.97, t, 3, foe);
    }
    pop();
  }
  for (let i = 0; i < 7; i++) {
    group(-85 + i * 261 + 15 * Math.sin(t + i), 507 + Math.sin(t * 1.7 + i) * 8);
    fill('M-216 41Q-105 -8 -56 10Q-15 -9 25 -5L115 18 212 7 59 52Z', navy);
    fill('M-190 31L-21 3 71 12 126 9 51 24 67 28 -21 15Z', teal);
    seg(-95, 19, -5, 7, mist, 4);
    pop();
  }
  for (const [x, y, k] of [
    [-60, 457, 0.81],
    [1427, 464, -1],
    [1262, 531, -0.54],
    [219, 552, 0.67],
  ]) {
    wave(c, x + Math.cos(t * 1.5) * 16, y + Math.sin(t * 1.8 + x) * 9, Math.abs(k), Math.sign(k));
  }
}
