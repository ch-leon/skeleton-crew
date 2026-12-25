import { describe, expect, it } from 'vitest';
import { aimThreshold, allocate, BROADSIDE, bracingPirate, createCombat, impact, incomingBroadside, makeShip, seeded, step, type Combat } from './combat';
import { cancelBoard, moveCrewById, queueBoard } from './boarding';
import { commandPrompt, createCommandUI, roomInfo, roomLabel, selectSystem, tapRoom } from './commands';
import { firstVisibleHook, playerThreats, threatBadge, threatText } from './threats';
import { POLICIES, runVoyage, seedRange } from './benchmark';

function battle(rng: () => number = seeded(7), boss = true) {
  const c = createCombat(makeShip(), boss, rng); c.boarding.aiEnabled = false; c.player.power.cannons = 0; c.paused = false; return c;
}
const until = (c: Combat, done: () => boolean, limit = 600) => { for (let i = 0; i < limit && !done(); i++) step(c, .1); expect(done()).toBe(true); };
const untilAimed = (c: Combat) => until(c, () => c.incoming !== null);
/** With a shot aimed: steps until it lands and returns the room it struck. */
function land(c: Combat) { until(c, () => c.incoming === null); return c.effects.filter(e => e.fromEnemy).at(-1)!.room; }
const post = (c: Combat, id: string, room: number) => Object.assign(c.player.crew.find(p => p.id === id)!, { room, destination: room, travel: 0 });

describe('the aimed broadside (#43)', () => {
  it.each([[false, 15], [true, 12.5]])('commits to a room for the last 4 s of the reload (boss=%s)', (boss, at) => {
    const c = battle(seeded(7), boss);
    untilAimed(c); expect(c.elapsed).toBeCloseTo(at, 0);
    expect(incomingBroadside(c)).toMatchObject({ room: c.incoming, held: false });
    expect(incomingBroadside(c)!.seconds).toBeGreaterThan(3.8); expect(incomingBroadside(c)!.seconds).toBeLessThanOrEqual(4.001);
  });

  it('always strikes the marked room, shot after shot, and clears the mark on landing', () => {
    const c = battle(); c.player.hull = c.player.maxHull = 1e6; const rooms = new Set<number>();
    for (let shot = 0; shot < 40; shot++) {
      untilAimed(c); const room = c.incoming!; rooms.add(room);
      while (c.incoming !== null) { expect(c.incoming).toBe(room); step(c, .1); }
      expect(c.effects.filter(e => e.fromEnemy).at(-1)!.room).toBe(room); expect(c.enemy.charge).toBeLessThan(.02);
    }
    expect(rooms.size).toBe(6);
  });

  it('is unchanged by pausing, by reading it repeatedly, and by a pause of any length', () => {
    const c = battle(); untilAimed(c);
    const twin = battle(); untilAimed(twin);
    c.paused = true; const before = JSON.stringify(c), ui = createCommandUI();
    for (let i = 0; i < 300; i++) { step(c, .1); incomingBroadside(c); playerThreats(c); commandPrompt(c, ui); }
    expect(JSON.stringify(c)).toBe(before);
    c.paused = false;
    // The untouched twin lands the same shot with the same outcome.
    expect(land(c)).toBe(land(twin)); expect(JSON.stringify(c.player)).toBe(JSON.stringify(twin.player));
  });

  it('a reloaded battle rebuilds the same marks from its seed, and a copied state keeps its mark', () => {
    const marks = (c: Combat) => { const out: number[] = []; for (let i = 0; i < 5; i++) { untilAimed(c); out.push(c.incoming!); land(c); } return out; };
    expect(marks(battle(seeded(99)))).toEqual(marks(battle(seeded(99))));
    const c = battle(); untilAimed(c);
    const copy: Combat = { ...structuredClone({ ...c, rng: null }), rng: () => .99 };
    expect(land(copy)).toBe(c.incoming);
  });

  it('tolerates a combat state without the field', () => {
    const c = battle(); delete (c as Partial<Combat>).incoming;
    expect(incomingBroadside(c)).toBeNull(); until(c, () => incomingBroadside(c) !== null); expect(land(c)).toBeLessThan(6);
  });

  it('captured or unpowered enemy Cannons hold the warning with the stalled charge', () => {
    const c = battle(); untilAimed(c); const room = c.incoming, charge = c.enemy.charge;
    c.enemy.power.cannons = 0; for (let i = 0; i < 300; i++) step(c, .1);
    expect(c.incoming).toBe(room); expect(c.enemy.charge).toBe(charge);
    expect(incomingBroadside(c)).toMatchObject({ held: true, seconds: Infinity });
    expect(threatText(playerThreats(c)[0])).toMatch(/on hold: enemy Cannons are unpowered/);
    // Now a real capture: Rook alone in the enemy Cannons.
    c.enemy.power.cannons = 2; c.enemy.crew = [];
    Object.assign(c.player.crew[0], { shipId: 'enemy', room: 0, destination: 0 });
    until(c, () => c.boarding.capture.enemy[0].captured); const stalled = c.enemy.charge;
    for (let i = 0; i < 300; i++) step(c, .1);
    expect(c.incoming).toBe(room); expect(c.enemy.charge).toBe(stalled); expect(threatBadge(playerThreats(c)[0])).toBe('AIM HELD');
    expect(threatText(playerThreats(c)[0])).toMatch(/enemy Cannons are captured/);
    // Released, the same shot finishes loading and lands where it was aimed.
    Object.assign(c.player.crew[0], { shipId: 'player' }); expect(land(c)).toBe(room);
  });

  it('never chooses a room while the guns are stalled below the threshold', () => {
    const c = battle(); c.enemy.charge = aimThreshold(c) - .05; c.enemy.power.cannons = 0;
    for (let i = 0; i < 300; i++) step(c, .1); expect(c.incoming).toBeNull();
  });

  it.each(['win', 'lose'] as const)('clears when the battle ends (%s)', result => {
    const c = battle(); untilAimed(c); (result === 'win' ? c.enemy : c.player).hull = 0; step(c, .1);
    expect(c.result).toBe(result); expect(c.incoming).toBeNull(); expect(playerThreats(c)).toEqual([]);
  });
});

describe('answers to the warning (#43)', () => {
  it('only a conscious, stationary, unengaged home pirate braces', () => {
    const c = battle(), nell = c.player.crew[1];
    expect(bracingPirate(c, 3)).toBe(nell); expect(bracingPirate(c, 5)).toBeNull();
    moveCrewById(c, 'nell', 'player', 5); expect(bracingPirate(c, 3)).toBeNull(); expect(bracingPirate(c, 5)).toBeNull();
    cancelBoard(c, 'nell'); expect(bracingPirate(c, 3)).toBe(nell);
    Object.assign(c.enemy.crew[0], { shipId: 'player', room: 3, destination: 3 }); expect(bracingPirate(c, 3)).toBeNull();
    c.enemy.crew[0].health = 0; expect(bracingPirate(c, 3)).toBe(nell);
    nell.health = 0; expect(bracingPirate(c, 3)).toBeNull();
  });

  it('halves fire and breach odds from a fixed seed, on the same rolls', () => {
    const trial = (braced: boolean) => {
      const c = battle(seeded(43)); c.player.power.sails = 0; post(c, 'nell', braced ? 4 : 5);
      const fires: number[] = [], breaches: number[] = [];
      for (let i = 0; i < 4000; i++) {
        Object.assign(c.player.rooms[4], { fire: 0, breach: 0 }); c.player.ward = 0; c.player.hull = 180;
        impact(c, c.player, 4, 10, true);
        if (c.player.rooms[4].fire) fires.push(i); if (c.player.rooms[4].breach) breaches.push(i);
      }
      return { fires, breaches };
    };
    const open = trial(false), braced = trial(true);
    for (const kind of ['fires', 'breaches'] as const) {
      expect(open[kind].length / 4000).toBeCloseTo(BROADSIDE.hazardChance, 1); expect(Math.abs(open[kind].length / 4000 - .3)).toBeLessThan(.025);
      expect(Math.abs(braced[kind].length / 4000 - .15)).toBeLessThan(.02);
      // Matched rolls: bracing only ever removes hazards.
      expect(braced[kind].every(i => open[kind].includes(i))).toBe(true);
    }
  });

  it('bracing changes no damage, and never helps the enemy ship', () => {
    const c = battle(() => .2); c.player.ward = 0; c.player.power.sails = 0; impact(c, c.player, 3, 10, true);
    expect(c.player.hull).toBe(170); expect(c.player.rooms[3]).toMatchObject({ health: 80, fire: 0, breach: 0 });
    expect(c.events.at(-1)).toBe('Our bilge pumps hit! Nell braced it.');
    c.enemy.ward = 0; c.enemy.power.sails = 0; impact(c, c.enemy, 0, 10, false); expect(c.enemy.rooms[0].fire).toBeGreaterThan(0);
  });

  it('rolls dodge with the Sails power at impact, not at the warning', () => {
    const shot = (sailsAtWarning: number, sailsAtImpact: number) => {
      const c = battle(() => .12); c.player.power.sails = sailsAtWarning; c.player.power.pumps = 0;
      untilAimed(c); while (c.player.power.sails !== sailsAtImpact) expect(allocate(c.player, 'sails', Math.sign(sailsAtImpact - c.player.power.sails))).toBe(true);
      land(c); return c.effects.filter(e => e.fromEnemy).at(-1)!.kind;
    };
    // A roll of .12 beats 5% or 10% dodge and fails against 15%.
    expect(shot(0, 3)).toBe('dodge'); expect(shot(3, 0)).toBe('ward'); expect(shot(3, 3)).toBe('dodge'); expect(shot(0, 2)).toBe('ward');
  });

  it('gives any healthy pirate time to reach any room before the shot', () => {
    for (let from = 0; from < 6; from++) for (let to = 0; to < 6; to++) {
      const c = battle(); post(c, 'nell', from); post(c, 'rook', from); post(c, 'vesper', from);
      untilAimed(c); c.incoming = to; moveCrewById(c, 'nell', 'player', to);
      for (let i = 0; i < 60 && incomingBroadside(c)!.seconds > .15; i++) step(c, .1);
      expect(incomingBroadside(c)?.bracer).not.toBeNull();
    }
  });
});

describe('the warning on the command line (#43)', () => {
  const aimed = (room: number) => { const c = battle(); untilAimed(c); c.incoming = room; c.paused = true; return c; };

  it('names the room, the time and both answers, then who is coming and who is bracing', () => {
    const c = aimed(5), ui = createCommandUI();
    expect(commandPrompt(c, ui).primary).toEqual({ text: '⚠ Broadside at your Quarters in 4s. Send crew there to brace, or power Sails to dodge.', tone: 'danger' });
    moveCrewById(c, 'nell', 'player', 5); expect(commandPrompt(c, ui).primary.text).toMatch(/Nell is on the way to brace/);
    post(c, 'nell', 5); expect(commandPrompt(c, ui).primary.text).toMatch(/Nell is bracing: half the fire and breach risk/);
    expect(roomInfo(c, 'player', 5)).toContain('broadside aimed here'); expect(roomLabel(c, ui, 'player', 5)).toMatch(/broadside aimed here$/);
    expect(roomLabel(c, ui, 'player', 4)).not.toMatch(/broadside/); expect(roomLabel(c, ui, 'enemy', 5)).not.toMatch(/broadside/);
  });

  it('ranks below every boarding threat, in the same room or another', () => {
    const c = aimed(0), ui = createCommandUI(), raider = c.enemy.crew[0];
    const top = () => playerThreats(c).map(t => t.kind);
    Object.assign(raider, { room: 4, destination: 4 }); queueBoard(c, raider.id, 0);
    raider.transit!.phase = 'attachment'; raider.transit!.remaining = 2; expect(top()).toEqual(['hook', 'aimed']);
    expect(commandPrompt(c, ui).primary.text).toMatch(/Enemy hook on your Cannons/); expect(commandPrompt(c, ui).secondary).toMatch(/Broadside at your Cannons/);
    expect(firstVisibleHook(c)?.kind).toBe('hook');
    raider.transit!.phase = 'crossing'; expect(top()).toEqual(['crossing', 'aimed']);
    Object.assign(raider, { transit: null, shipId: 'player', room: 5, destination: 5 }); expect(top()).toEqual(['boarder', 'aimed']);
    c.boarding.capture.player[5].progress = 1; expect(top()).toEqual(['capturing', 'aimed']);
    c.boarding.capture.player[5].captured = true; expect(top()).toEqual(['captured', 'aimed']);
    expect(commandPrompt(c, ui).primary.text).toMatch(/^⚠ Quarters captured/); expect(c.incoming).toBe(0);
  });

  it('a broadside alone never counts as a hook for the teaching tip', () => { expect(firstVisibleHook(aimed(2))).toBeNull(); });

  it('pausing keeps the warning readable, and a deliberate question is still answered', () => {
    const c = aimed(2), ui = createCommandUI(); c.paused = false;
    expect(tapRoom(c, ui, 'player', 2, {}).kind).toBe('paused'); expect(commandPrompt(c, ui).primary.text).toMatch(/^⚠ Broadside at your Sails/);
    selectSystem(c, ui, 'sails'); expect(commandPrompt(c, ui).primary.text).toMatch(/^Sails: 5% dodge/); expect(commandPrompt(c, ui).secondary).toMatch(/Broadside/);
  });

  it('a held shot yields the main line to the selected pirate', () => {
    const c = aimed(2), ui = createCommandUI(); c.enemy.power.cannons = 0;
    expect(commandPrompt(c, ui).primary).toMatchObject({ tone: 'info', text: expect.stringMatching(/on hold/) });
    ui.selectedId = 'nell'; ui.mode = 'move'; expect(commandPrompt(c, ui).primary.text).toMatch(/^Nell in Bilge pumps/);
  });
});

it('bracing beats fixed stations against the boss on matched seeds', () => {
  const boss = (id: string) => seedRange(1, 12).map(seed => runVoyage(seed, POLICIES.find(p => p.id === id)!).fights.find(f => f.stage === 'boss')!);
  const sum = (fights: ReturnType<typeof boss>, key: 'hullLoss' | 'hazards') => fights.reduce((n, f) => n + f[key], 0);
  const fixed = boss('original-stations'), braced = boss('brace-broadside');
  expect(sum(braced, 'hullLoss')).toBeLessThan(sum(fixed, 'hullLoss') * .9);
  expect(sum(braced, 'hazards')).toBeLessThan(sum(fixed, 'hazards') * .7);
  // 24 boss voyages: room-by-room walking (#46) made each tick slower, and this ran past the 5 s default on a busy CI runner.
}, 20000);
