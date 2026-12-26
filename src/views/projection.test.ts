import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drawBattle } from '../render';
import { type Actor } from '../render-crew';
import { walk, walkTo } from '../movement';
import { VfxState } from '../vfx';
import { Duel, shortNames } from './battle';
import { anchorBay } from './ink';
import { Lens, layout } from './lens';

beforeEach(() => vi.stubGlobal('window', { devicePixelRatio: 2 }));
afterEach(() => vi.unstubAllGlobals());

// Capture the renderer's actual sprite and projectile coordinates without a browser.
function frame(duel: Duel, lens: Lens, vfx?: VfxState) {
  const actors = new Map<string, Actor>();
  const fillRect = vi.fn();
  const lineTo = vi.fn();
  const ctx = new Proxy({
    fillRect, lineTo,
    measureText: (s: string) => ({ width: s.length * 6 }),
  }, { get: (obj, k) => Reflect.get(obj, k) ?? (() => {}) });
  const canvas = {
    getBoundingClientRect: () => ({ width: lens.w, height: lens.h }),
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement;
  const boxes = drawBattle(canvas, duel.combat, null, false, 0, {
    vfx,
    layout: (w, h) => layout(duel.camera, w, h, lens, 0),
    paintField: (_, bays) => bays.forEach(anchorBay),
    crewArt: { place: (actor) => actors.set(actor.pirate.id, actor), draw() {} },
    cutawayLabels: shortNames,
  });
  return { boxes, actors, fillRect, lineTo };
}

describe('Ink crew and projectile projection', () => {
  it.each(['player', 'enemy'] as const)('walks the %s pirate over the drawn ladder while zooming', (ship) => {
    const d = new Duel();
    d.look(ship);
    const lens = new Lens();
    lens.resize(844, 244, false);
    const { rooms, crew } = d.combat[ship];
    const p = crew[0];
    p.room = p.destination = 1;
    walkTo(rooms, p, 4);
    let samples = 0;
    for (let tick = 0; tick <= 12; tick++) {
      if (tick === 5) lens.jump(1, 1);
      if (tick === 8) lens.fitShip();
      const { boxes, actors } = frame(d, lens);
      const actor = actors.get(p.id)!;
      const upper = boxes[ship === 'enemy' ? 7 : 1];
      const lower = boxes[ship === 'enemy' ? 10 : 4];
      if (actor.y > upper.feetY! + .1 && actor.y < lower.feetY! - .1) {
        expect(actor.x).toBeCloseTo(upper.x + (ship === 'enemy' ? .84 : .16) * (upper.w + 3));
        samples++;
      }
      if (tick === 12) expect(actor.y).toBeCloseTo(lower.feetY!);
      walk(rooms, p, .1);
    }
    expect(samples).toBeGreaterThan(3);
    expect(p.room).toBe(4);
  });

  it.each([false, true])('starts one shot at the painted muzzle (from enemy %s)', (fromEnemy) => {
    const d = new Duel();
    d.look('sea');
    const lens = new Lens();
    lens.resize(667, 190, false);
    d.combat.effects.push({ fromEnemy, room: 1, life: 1.1, kind: 'hit' });
    const vfx = new VfxState();
    vfx.bursts.push({ kind: 'muzzle', room: 0, ship: fromEnemy ? 'enemy' : 'player', born: 0, life: .35, seq: 1 });
    const { boxes, fillRect, lineTo } = frame(d, lens, vfx);
    const { x, y } = boxes[fromEnemy ? 6 : 0].muzzle!;
    expect(fillRect).toHaveBeenCalledWith(Math.round(x) - 3, Math.round(y) - 3, 7, 7);
    // Only the Ink rig draws the flash. The original burst would add a spoke six pixels out.
    expect(lineTo).not.toHaveBeenCalledWith(x + 6, y);
  });
});
