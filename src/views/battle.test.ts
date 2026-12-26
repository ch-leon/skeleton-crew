import { Lens, layout, touchArea, place } from './lens';
import { gunTime } from './ink';
import { FIRE } from '../study/motion';
import { describe, expect, it } from 'vitest';
import { healingRate, incomingBroadside, postOf } from '../combat';
import { cuesSince } from '../cues';
import { openPosts } from '../enemy-crew';
import { Duel } from './battle';
import { duty, message, threats } from './readouts';

function until(d: Duel, tick: number) {
  if (d.combat.paused) d.toggle();
  for (let i = 0; i < tick && !d.combat.result; i++) d.tick();
}

describe('Black Fin camera playtest', () => {
  it('uses one combat stream through every camera with identical state, cues and random draws', () => {
    function play(switching: boolean) {
      const d = new Duel(),
        c = d.combat;
      const lens = new Lens();
      lens.resize(844, 244, false);
      const rolls: number[] = [],
        next = c.rng;
      c.rng = () => {
        const roll = next();
        rolls.push(roll);
        return roll;
      };
      d.crew('nell');
      d.room('player', 0);
      d.power('pumps', -1);
      d.power('cannons', 1);
      d.aim();
      if (switching) {
        d.look('player');
        d.look('sea');
        d.look('enemy');
      }
      d.room('enemy', 1);
      d.toggle();
      for (let i = 0; i < 6000 && !c.result; i++) {
        if (switching && i % 13 === 0) {
          d.look((['player', 'enemy', 'sea'] as const)[i % 3]);
          lens.jump(i % 3);
          lens.move(i % 78, -20);
          lens.zoom(1.18);
          layout(d.camera, 844, 244, lens, i);
          gunTime(c, 'player', false);
          gunTime(c, 'enemy', true);
        }
        d.tick();
      }
      expect(c.result).toBe('win');
      expect(rolls.length).toBeGreaterThan(10);
      const { rng: _, ...state } = c;
      return { state, rolls, cues: cuesSince(c, 0) };
    }
    expect(play(true)).toEqual(play(false));
  });

  it('keeps inspection, pause, cancellation and repeated Aim distinct', () => {
    const d = new Duel();
    expect(d.room('enemy', 3)).toBeUndefined();
    d.toggle();
    d.look('enemy');
    expect(d.room('enemy', 3)?.kind).toBe('paused');
    expect(d.room('enemy', 3)?.kind).toBe('info');
    d.aim();
    d.aim();
    expect(d.room('enemy', 3)?.kind).toBe('info');
    expect(d.combat.target).toBe(0);
    for (let i = 0; i < 6; i++) {
      d.aim();
      d.look('player');
      d.look('sea');
      expect(d.room('enemy', i)?.kind).toBe('aimed');
      expect(d.combat.target).toBe(i);
    }
    d.crew('nell');
    for (let i = 0; i < 6; i++) {
      d.room('player', i);
      expect(d.selected?.destination).toBe(i);
    }
    d.look('enemy');
    expect(d.room('enemy', 4)?.kind).toBe('info');
    expect(d.selected?.transit).toBeNull();
    d.board();
    d.clear();
    d.room('enemy', 4);
    expect(d.combat.player.crew[1].transit).toBeNull();
  });

  it('keeps a pending Board in Sea when tapping home, and pauses before taking orders', () => {
    const d = new Duel();
    d.crew('nell');
    const destination = d.selected!.destination;
    d.board();
    d.look('sea');
    d.toggle();
    expect(d.room('enemy', 2)?.kind).toBe('paused');
    expect(d.selected?.transit).toBeNull();
    d.room('player', 0, 'rook');
    expect(d.selected?.destination).toBe(destination);
    expect(d.ui.mode).toBe('board');
    expect(d.room('enemy', 2)?.kind).toBe('ordered');
    expect(d.selected?.transit?.destinationRoom).toBe(2);
    expect(d.combat.target).toBe(0);
  });

  it('allows posts, recall, power changes, boarding cancellation, crossing and retreat', () => {
    const d = new Duel(true);
    const fifth = d.combat.player.crew[4];
    d.crew(fifth.id);
    d.room('player', 1);
    expect(d.post().ok).toBe(true);
    d.room('player', 3);
    d.recall();
    expect(postOf(fifth)).toBe(1);
    expect(fifth.destination).toBe(1);
    expect(d.power('cannons', 1)).toBe(false);
    expect(d.power('ward', -1)).toBe(true);
    expect(d.power('cannons', 1)).toBe(true);
    d.crew('nell');
    d.board();
    d.room('enemy', 2);
    expect(d.cancel().ok).toBe(true);
    d.board();
    d.room('enemy', 2);
    expect(d.combat.target).toBe(0);
    until(d, 46);
    expect(d.selected?.transit?.phase).toBe('crossing');
    expect(d.cancel().ok).toBe(false);
    until(d, 25);
    d.crew('nell');
    expect(d.selected?.shipId).toBe('enemy');
    expect(d.retreat().ok).toBe(true);
    until(d, 65);
    expect(d.selected).toMatchObject({ room: 4, shipId: 'player', transit: null });
  });

  it('shows overlapping home threats, bracing, healing and enemy repairs from the real clock', () => {
    const d = new Duel(),
      c = d.combat;
    d.aim();
    d.room('enemy', 1);
    until(d, 153);
    expect(threats(c)).toMatchObject({ boarding: 'Boarder · Cannons', shot: 'Shot · Cargo 4s' });
    d.crew('nell');
    d.room('player', 4);
    until(d, 15);
    expect(incomingBroadside(c)?.bracer?.id).toBe('nell');
    d.look('enemy');
    until(d, 152);
    expect(openPosts(c)[0].pirate.name).toBe('Keel');
    expect(message(d)).toContain('Keel');
    const rook = c.player.crew[0];
    expect(rook.health).toBeLessThan(100);
    d.crew('rook');
    d.room('player', 5);
    until(d, 40);
    expect(healingRate(c, rook)).toBe(3);
    expect(duty(c, rook)).toBe('Healing');
  });

  it('ends in either direction and reopens without any previous orders', () => {
    const ordinary = new Duel(),
      powerless = new Duel();
    for (const s of ['cannons', 'ward'] as const) {
      powerless.power(s, -1);
      powerless.power(s, -1);
    }
    until(ordinary, 6000);
    until(powerless, 6000);
    expect(ordinary.combat.result).toBe('win');
    expect(powerless.combat.result).toBe('lose');
    const fresh = new Duel();
    expect(fresh.combat).toMatchObject({ elapsed: 0, target: 0, paused: true, result: null });
    expect(cuesSince(fresh.combat, 0)).toEqual([]);
  });

  it('keeps gun discharge tied to a real cue even when the camera moves', () => {
    const d = new Duel(),
      c = d.combat;
    d.toggle();
    while (!cuesSince(c, 0).some((e) => e.kind === 'cannon' && e.ship === 'player') && c.elapsed < 70)
      d.tick();
    expect(gunTime(c, 'player', false)).toBeCloseTo(FIRE);
    d.look('enemy');
    d.look('player');
    expect(gunTime(c, 'player', false)).toBeCloseTo(FIRE);
    d.tick();
    expect(gunTime(c, 'player', false)).toBeCloseTo(FIRE + 0.1);
  });

  it('maps a deck shortcut to the same simulation room on each hull', () => {
    for (const [w, h] of [
      [390, 581],
      [844, 244],
      [667, 190],
    ])
      for (const enemy of [true, false]) {
        const lens = new Lens();
        lens.resize(w, h, w < 535);
        for (let room = 0; room < 6; room++) {
          const { col, row } = place(enemy, room);
          lens.jump(row + 1, col);
          const b = layout(enemy ? 'enemy' : 'player', w, h, lens, 0)[room + (enemy ? 6 : 0)];
          expect(touchArea(b, w, lens.h)).not.toBeNull();
          expect(b.index).toBe(room);
          expect(b.enemy).toBe(enemy);
        }
      }
  });

  it('projects both facing hulls by identity, including after resize', () => {
    for (const [w, h] of [
      [844, 230],
      [667, 180],
      [390, 552],
      [320, 300],
      [360, 269],
      [568, 192],
    ]) {
      for (const camera of ['player', 'enemy', 'sea'] as const) {
        const lens = new Lens();
        lens.resize(w, h, w < 535);
        const all = layout(camera, w, h, lens, 0);
        expect(all[0].x).toBeGreaterThan(all[2].x);
        expect(all[6].x).toBeLessThan(all[8].x);
        expect(all).toHaveLength(12);
        for (const [i, box] of all.entries()) {
          expect(box.index).toBe(i % 6);
          expect(box.enemy).toBe(i >= 6);
          const visible = camera === 'sea' || camera === (box.enemy ? 'enemy' : 'player');
          expect(box.x >= 0 && box.x + box.w <= w && box.y >= 0 && box.y + box.h <= h).toBe(visible);
          expect(Math.min(box.h, box.w)).toBeGreaterThanOrEqual(44);
          if (box.index >= 3) expect(box.x).toBe(all[i - 3].x);
        }
      }
    }
  });
});
