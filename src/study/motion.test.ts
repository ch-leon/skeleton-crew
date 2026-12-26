import { describe, expect, it } from 'vitest';
import {
  DURATION,
  FIRE,
  FLOOR,
  STEP,
  STOP,
  flashAt,
  frames,
  length,
  phaseAt,
  phases,
  pose,
  pt,
  recoil,
  rodPose,
} from './motion';

describe('Rook’s cannon study', () => {
  it('keeps both hands on the two rammer grips through the push and withdrawal', () => {
    for (let k = 0; k <= 131; k++) {
      const { hands, rammer } = pose(k / 100);
      expect(hands).toEqual([rammer.far, rammer.near]);
      expect(length(rammer.tip, hands[0])).toBeCloseTo(141);
      expect(length(rammer.tip, hands[1])).toBeCloseTo(215);
    }
    expect(rodPose(0).tip.x).toBeGreaterThan(798);
    expect(rodPose(0.7).tip.x).toBeLessThan(700);
    expect(rodPose(1.19).tip.x).toBeGreaterThan(798);
    expect(rodPose(STEP)).toEqual(rodPose(DURATION));
  });

  it('plants the support foot and keeps limbs in reach at every scrub position', () => {
    for (let step = 0; step <= DURATION * 100; step++) {
      const { feet, hands, shoulders, face, x, y } = pose(step / 100);
      expect(Math.max(feet[0].y, feet[1].y)).toBeCloseTo(FLOOR);
      // Match the hip and ankle offsets and segment lengths in woodcut.pirate.
      feet.forEach((boot, i) => {
        const hip = pt(x + (i ? -18 : 18) * face, y - 2);
        const ankle = pt(boot.x, boot.y - 18);
        expect(length(hip, ankle), 'leg at ' + step / 100).toBeLessThanOrEqual(69 + 69);
        expect(length(hands[i], shoulders[i]), 'arm at ' + step / 100).toBeLessThanOrEqual(68 + 71);
      });
    }
    expect(pose(0.69).feet).toEqual(pose(0.81).feet);
    expect(pose(3.28).feet).toEqual(pose(DURATION).feet);
    for (let i = 0; i < 7; i++) {
      const t = (k: number) => STEP + ((i + k) * (STOP - STEP)) / 7;
      expect(pose(t(0.05)).feet[i % 2]).toEqual(pose(t(0.95)).feet[i % 2]);
    }
  });

  it('starts flash and carriage travel at fire and lets the ropes arrest recoil', () => {
    expect(flashAt(FIRE - 0.001)).toBe(0);
    expect(recoil(FIRE - 0.001)).toBe(0);
    expect(flashAt(FIRE)).toBe(1);
    expect(recoil(FIRE + 0.001)).toBeGreaterThan(0);
    expect(recoil(FIRE + 0.175)).toBeCloseTo(68);
    expect(recoil(DURATION)).toBeCloseTo(55);
    expect(flashAt(3.94)).toBe(0);
    expect(pose(FIRE).feet).toEqual(pose(FIRE + 0.175).feet);
  });

  it('uses a pose in each matching phase and reproduces it after seeking in either direction', () => {
    expect(frames.map(phaseAt)).toEqual(phases.map((p) => p.name));
    const forward = frames.map(pose);
    expect([...frames].reverse().map(pose).reverse()).toEqual(forward);
    let previous = pose(0).head;
    for (let k = 1; k <= DURATION * 100; k++) {
      const { head } = pose(k / 100);
      expect(length(previous, head)).toBeLessThan(9);
      previous = head;
    }
  });
});
