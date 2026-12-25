import { describe, expect, it } from 'vitest';
import { createCombat, makeShip, seeded } from './combat';
import { BENCHMARK, formatSummaries, formatTargeting, POLICIES, runBenchmark, runFight, runTargeting, runVoyage, seedRange, visibleThreatRooms } from './benchmark';

// Fast slice of the full benchmark (`npm run benchmark` runs seeds 1–100 twice).
describe('combat balance benchmark runner (#15)', () => {
  it('is deterministic on a small seed slice and its counts add up', () => {
    const seeds = seedRange(1, 2);
    const first = runBenchmark(seeds);
    // Repeat a subset (the policies with and without reactions) and require identical output.
    const repeated = POLICIES.filter(p => p.id === 'no-orders' || p.id === 'threat-response');
    expect(JSON.stringify(runBenchmark(seeds, repeated))).toBe(JSON.stringify(first.filter(s => repeated.some(p => p.id === s.policy))));
    expect(first.map(s => s.policy)).toEqual(['no-orders', 'rook-only', 'original-stations', 'rook-nell', 'rook-nell-power', 'threat-response', 'brace-broadside']);
    for (const s of first) {
      expect(s.voyages).toBe(2); expect(s.wins + s.losses + s.timeouts).toBe(2);
      expect(s.stages.opening.fights).toBe(2);
      for (const stage of Object.values(s.stages)) expect(stage.wins + stage.losses + stage.timeouts).toBe(stage.fights);
    }
    const text = formatSummaries(first);
    expect(text).toMatch(/^FULL VOYAGES\npolicy\s+voyages\s+win\s+lose\s+t\/o/);
    expect(text).toContain('Original stations · boss');
  });

  it('plays real voyages: first-listed route, real rewards, one rng per voyage, no forced results', () => {
    const policy = POLICIES.find(p => p.id === 'original-stations')!;
    const voyage = runVoyage(1, policy);
    expect(voyage.fights.map(f => f.stage)[0]).toBe('opening');
    expect(voyage.fights.at(-1)!.stage).toBe('boss');
    for (const f of voyage.fights) { expect(f.activeSeconds).toBeGreaterThan(0); expect(f.activeSeconds).toBeLessThanOrEqual(BENCHMARK.maxSeconds); }
    expect(JSON.stringify(runVoyage(1, policy))).toBe(JSON.stringify(voyage));
    expect(voyage.fights.every(f => f.orders >= 0)).toBe(true);
  });

  it('gives policy orders through the normal command API before Resume', () => {
    const policy = POLICIES.find(p => p.id === 'rook-nell-power')!;
    const ship = makeShip(); for (const p of ship.crew) p.room = p.destination = 4;
    const c = createCombat(ship, false, seeded(4));
    for (const p of c.player.crew) p.room = p.destination = 4; // As left by an earlier rescue.
    const metrics = runFight(c, policy, 4, 'opening');
    expect(metrics.orders).toBe(2);
    expect(c.player.power).toEqual({ cannons: 3, ward: 3, sails: 0, pumps: 0 });
  });

  it('counts timeouts separately at 1,200 active seconds', () => {
    const c = createCombat(makeShip(), false, seeded(1)); c.boarding.aiEnabled = false;
    c.player.power.cannons = 0; c.enemy.power.cannons = 0;
    const metrics = runFight(c, POLICIES[0], 1, 'opening');
    expect(metrics.result).toBe('timeout'); expect(metrics.activeSeconds).toBe(1200);
  });

  it('the threat policy reacts only to what the player can see', () => {
    const c = createCombat(makeShip(), false, seeded(1));
    expect(visibleThreatRooms(c)).toEqual([]);
    c.player.rooms[5].fire = .5; c.enemy.crew[0].shipId = 'player'; c.enemy.crew[0].room = 2;
    expect(visibleThreatRooms(c)).toEqual([2, 5]);
  });
});

describe('targeting comparison (#47)', () => {
  const rows = runTargeting(seedRange(1, 4));
  it('wins every fight without boarding, whichever room the cannons stay on', () => {
    expect(rows.map(r => [r.boss, r.target])).toEqual([false, true].flatMap(boss => [0, 1, 2, 3, 4, 5].map(target => [boss, target])));
    expect(rows.every(r => r.wins === r.fights)).toBe(true);
  });
  it('aim decides whether the enemy Cannons stay guarded', () => {
    const [cannons, ward, sails] = rows; expect(cannons.openShare).toBe(0);
    for (const r of [ward, sails]) { expect(r.openShare).toBeGreaterThan(20); expect(r.openGap).toBeGreaterThan(5 * r.openError); expect(r.longestOpen).toBeGreaterThan(8); } // A raid needs 8 s: hook, crossing, capture.
  });
  it('is repeatable and clearly set apart from the voyages', () => {
    expect(runTargeting([1]).slice(0, 2)).toEqual(runTargeting([1]).slice(0, 2)); expect(formatTargeting(rows)).toMatch(/^TARGETING COMPARISON \(single fights, not voyages/);
  });
});
