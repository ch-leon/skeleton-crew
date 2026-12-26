import { describe, expect, it } from 'vitest';
import { planRoute } from '../movement';
import { Duel } from './battle';
import { anchorBay } from './ink';
import { Lens, layout } from './lens';

describe('Ink ship anchors', () => {
  it.each([[667, 190], [844, 244], [390, 581]])(
    'keeps all three ladders on the matching rooms through camera changes at %i × %i',
    (width, height) => {
      const lens = new Lens();
      lens.resize(width, height, width < 535);
      const { combat } = new Duel();
      for (const camera of ['player', 'enemy', 'sea'] as const) {
        for (const close of [false, true]) {
          if (close) lens.jump(1, camera === 'enemy' ? 0 : 2);
          else lens.fitShip();
          const boxes = layout(camera, width, height, lens, 0);
          boxes.forEach(anchorBay);
          for (const side of ['player', 'enemy'] as const) {
            const enemy = side === 'enemy';
            const bays = boxes.filter((b) => b.enemy === enemy);
            const dx = (bays[0].w + 3) / 450;
            const dy = (bays[0].h + 3) / 220;
            for (let i = 0; i < 3; i++) {
              expect(planRoute(combat[side].rooms, i, i + 3)).toEqual([i + 3]);
              expect(planRoute(combat[side].rooms, i + 3, i)).toEqual([i]);
              const upper = bays[i], lower = bays[i + 3];
              const expectedX = upper.x + (enemy ? 378 : 72) * dx;
              for (const b of [upper, lower]) {
                const x = b.x + (enemy ? b.ladder! : 1 - b.ladder!) * (b.w + 3);
                expect(x).toBeCloseTo(expectedX);
                expect(b.feetY).toBeCloseTo(b.y + 193.12 * dy);
              }
              expect(lower.feetY! - upper.feetY!).toBeCloseTo(220 * dy);
            }
            const gun = bays[0];
            expect(gun.muzzle?.x).toBeCloseTo(gun.x + (enemy ? 151.84 : 298.16) * dx);
            expect(gun.muzzle?.y).toBeCloseTo(gun.y + 133.72 * dy);
            expect(bays.slice(1).every((b) => !b.muzzle)).toBe(true);
          }
        }
      }
    },
  );
});
