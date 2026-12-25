import { describe, expect, it } from 'vitest';
import { cancelBoard, finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding, type ShipId } from './boarding';
import { createCombat, makeShip, moveCrew, seeded, step, systemOutput, type Combat, type Pirate, type Room } from './combat';
import { allHands, awayFromPost, commandPrompt, createCommandUI, selectCrew, syncCommands, tapRoom } from './commands';
import type { FeatureAdapters } from './contracts';
import { createLedger, observeBattle, recordBattle } from './crew-memory';
import { arrivalSeconds, planRoute, roomDistance, walking } from './movement';
import { passages } from './chart';
import { commitJump, createRun } from './run';
import { hydrateRun, parseSave, snapshotRun } from './save';
import { isNewAlert, playerThreats, threatKey, threatText } from './threats';

const features: FeatureAdapters = { boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) } };
const [CANNONS, WARD, SAILS, PUMPS, CARGO, QUARTERS] = [0, 1, 2, 3, 4, 5];
const ROOMS = [0, 1, 2, 3, 4, 5], PAIRS = ROOMS.flatMap(a => ROOMS.filter(b => b !== a).map(b => [a, b] as const));
/** One quiet battle: no gunfire, no enemy decisions, and nobody aboard except the pirate under test. */
function alone(ship: ShipId = 'player', room = CANNONS) {
  const c = createCombat(makeShip(), false, () => .99); c.boarding.aiEnabled = false; c.paused = false;
  c.player.power.cannons = c.enemy.power.cannons = 0;
  c.player.crew.length = 1; c.enemy.crew = [];
  const p = c.player.crew[0]; put(p, room, ship);
  return { c, p, rooms: c[ship].rooms };
}
const put = (p: Pirate, room: number, ship: ShipId = p.shipId) => { p.shipId = ship; p.room = p.destination = room; p.travel = 0; delete p.route; };
const ticks = (c: Combat, n: number) => { for (let i = 0; i < n; i++) step(c, .1); };
const dry = (): Room[] => ROOMS.map(() => ({ health: 100, fire: 0, water: 0, breach: 0 }));
const adjacent = (from: number, route: number[]) => route.every((room, i) => roomDistance(i ? route[i - 1] : from, room) === 1);
const standing = (p: Pirate) => { expect(ROOMS).toContain(p.room); expect(p.destination).toBe(p.room); expect(p.travel).toBe(0); expect(p.route).toBeUndefined(); };

describe('choosing a route (#46)', () => {
  it('is always a shortest walk through adjacent rooms, whatever is burning', () => {
    const rng = seeded(4);
    for (let i = 0; i < 200; i++) {
      const rooms = dry(); for (const r of rooms) { r.fire = rng() < .4 ? rng() : 0; r.water = rng() < .4 ? rng() : 0; }
      for (const [from, to] of PAIRS) {
        const route = planRoute(rooms, from, to);
        expect(route).toHaveLength(roomDistance(from, to)); expect(route.at(-1)).toBe(to); expect(adjacent(from, route)).toBe(true);
      }
    }
  });
  it('breaks a tie in a fixed order: along the deck, then the ladder', () => {
    expect(planRoute(dry(), CANNONS, QUARTERS)).toEqual([WARD, SAILS, QUARTERS]);
    expect(planRoute(dry(), QUARTERS, CANNONS)).toEqual([CARGO, PUMPS, CANNONS]);
    expect(planRoute(dry(), WARD, PUMPS)).toEqual([CANNONS, PUMPS]);
    expect(planRoute(dry(), CARGO, CARGO)).toEqual([]);
  });
  it.each(['fire', 'water'] as const)('goes round a room with %s when another way is as short, and through it when none is', hazard => {
    const rooms = dry(); rooms[SAILS][hazard] = .8;
    expect(planRoute(rooms, CANNONS, QUARTERS)).toEqual([WARD, CARGO, QUARTERS]);
    rooms[WARD][hazard] = .8; expect(planRoute(rooms, CANNONS, QUARTERS)).toEqual([PUMPS, CARGO, QUARTERS]);
    // Never a longer walk: the only two-step way to Sails is through the burning or flooded Ward.
    expect(planRoute(rooms, CANNONS, SAILS)).toEqual([WARD, SAILS]);
    // Nowhere is safe: the lesser hazard.
    rooms[PUMPS][hazard] = .5; rooms[SAILS][hazard] = 0; expect(planRoute(rooms, CANNONS, QUARTERS)).toEqual([PUMPS, CARGO, QUARTERS]);
  });
  it('ignores embers, puddles, and the state of the first and last room', () => {
    const rooms = dry(); rooms[SAILS].fire = .04; rooms[WARD].water = .3; rooms[CANNONS].fire = rooms[QUARTERS].fire = 1;
    expect(planRoute(rooms, CANNONS, QUARTERS)).toEqual([WARD, SAILS, QUARTERS]);
  });
  it('is kept for the whole walk; ordering again plans afresh', () => {
    const { c, p, rooms } = alone(); moveCrewById(c, p.id, 'player', QUARTERS); ticks(c, 2);
    rooms[SAILS].fire = .8; ticks(c, 1); expect(p.route).toEqual([WARD, SAILS, QUARTERS]);
    moveCrewById(c, p.id, 'player', QUARTERS); expect(p.route).toEqual([WARD, CARGO, QUARTERS]); expect(p.travel).toBeCloseTo(3.3);
  });
});

describe.each(['player', 'enemy'] as const)('walking aboard the %s ship (#46)', ship => {
  it.each([[75, 12], [20, 20]])('takes the same total time as before, room by room (morale %i)', (morale, perStep) => {
    for (const [from, to] of PAIRS) {
      const { c, p, rooms } = alone(ship, from); p.morale = morale;
      expect(moveCrewById(c, p.id, ship, to).ok).toBe(true);
      const route = planRoute(rooms, from, to), seen: number[] = [];
      expect(p.travel).toBe(route.length * 1.2); expect(arrivalSeconds(rooms, p)).toBeCloseTo(route.length * perStep / 10);
      for (let i = 1; i <= route.length * perStep; i++) {
        expect(p.travel).toBeGreaterThan(0); step(c, .1);
        expect(p.room).toBe(i < perStep ? from : route[Math.floor(i / perStep) - 1]);
        if (seen.at(-1) !== p.room) seen.push(p.room);
      }
      expect(seen).toEqual([from, ...route]); standing(p);
    }
  });

  it('a fire on the way burns the walker once per tick, only while they are in that room', () => {
    const { c, p, rooms } = alone(ship); rooms[WARD].fire = .6;
    moveCrewById(c, p.id, ship, SAILS); // Ward is the only short way.
    let burning = 0;
    for (let i = 0; i < 24; i++) {
      const health = p.health, fire = rooms.map(r => r.fire); step(c, .1);
      const hurt = fire[p.room] > .05; burning += Number(hurt);
      expect(p.health - health).toBeCloseTo(hurt ? -fire[p.room] * .25 : Math.min(.015, 100 - health), 9);
    }
    expect(p.room).toBe(SAILS); expect(burning).toBe(12); expect(p.health).toBeLessThan(98.5);
    expect(rooms[WARD].fire).toBeGreaterThan(.6); // Passing through puts nothing out.
  });

  it('flood water slows only the steps taken through it, and the shown arrival allows for that', () => {
    const { c, p, rooms } = alone(ship); c[ship].power.pumps = 0; rooms[WARD].water = .6;
    moveCrewById(c, p.id, ship, SAILS);
    const eta = arrivalSeconds(rooms, p); expect(eta).toBeCloseTo(1.2 + 1.2 / .67);
    let n = 0; while (p.travel > 0) { step(c, .1); n++; }
    expect(n / 10).toBeGreaterThanOrEqual(eta - .1); expect(n / 10).toBeLessThanOrEqual(eta + .11);
  });

  it('pausing mid-route freezes the walk, which then finishes as if never paused', () => {
    const a = alone(ship), b = alone(ship);
    for (const { c, p } of [a, b]) { moveCrewById(c, p.id, ship, QUARTERS); ticks(c, 17); }
    a.c.paused = true; const before = JSON.stringify(a.c); ticks(a.c, 100); stepBoarding(a.c, 5); expect(JSON.stringify(a.c)).toBe(before);
    a.c.paused = false; for (const { c } of [a, b]) ticks(c, 30);
    expect(JSON.stringify(a.c)).toBe(JSON.stringify(b.c));
  });
});

describe('changing an order on the way (#46)', () => {
  it('the probe from the issue: Rook, 3.4 s into the walk to Quarters, is next door and carries on from there', () => {
    const { c, p } = alone(); moveCrewById(c, p.id, 'player', QUARTERS); ticks(c, 34);
    expect(p.room).toBe(SAILS); expect(p.travel).toBeCloseTo(.2);
    moveCrewById(c, p.id, 'player', CARGO); // It used to restart from Cannons.
    expect(p.route).toEqual([QUARTERS, CARGO]); expect(p.travel).toBeCloseTo(1.4);
    ticks(c, 14); expect(p.room).toBe(CARGO); standing(p);
  });
  it('turning off the current step starts that step again from the current room', () => {
    const { c, p } = alone(); moveCrewById(c, p.id, 'player', SAILS); ticks(c, 18); expect(p.room).toBe(WARD);
    moveCrewById(c, p.id, 'player', CARGO); expect(p.route).toEqual([CARGO]); expect(p.travel).toBe(1.2);
  });
  it('ordering a walker to the room they are in stops them there', () => {
    const { c, p } = alone(); moveCrewById(c, p.id, 'player', SAILS); ticks(c, 18);
    moveCrewById(c, p.id, 'player', WARD); standing(p); expect(p.room).toBe(WARD);
  });
  it('repeating an order, paused or not, changes nothing', () => {
    const { c, p } = alone(); moveCrewById(c, p.id, 'player', QUARTERS); ticks(c, 15); const before = structuredClone(p);
    for (let i = 0; i < 5; i++) moveCrewById(c, p.id, 'player', QUARTERS); expect(p).toEqual(before);
  });
  it('several orders in one pause leave only the last, with nothing gained', () => {
    const many = alone(), one = alone();
    for (const { c, p } of [many, one]) { moveCrewById(c, p.id, 'player', SAILS); ticks(c, 5); c.paused = true; }
    for (const room of [PUMPS, QUARTERS, CARGO]) moveCrewById(many.c, many.p.id, 'player', room);
    moveCrewById(one.c, one.p.id, 'player', CARGO);
    expect(many.p.travel).toBeGreaterThanOrEqual(one.p.travel); expect(many.p.travel).toBeCloseTo(2.4);
  });
  it('no string of redirects beats walking there directly', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { c, p } = alone(), rng = seeded(seed), every = 1 + seed % 6; let entered = 0, room = p.room;
      const first = new Map([[room, 0]]);
      for (let i = 1; i <= 300; i++) {
        if (i % every === 0) moveCrewById(c, p.id, 'player', Math.floor(rng() * 6));
        step(c, .1);
        if (p.room === room) continue;
        expect(roomDistance(room, p.room)).toBe(1); expect(i - entered).toBeGreaterThanOrEqual(12);
        entered = i; room = p.room; if (!first.has(room)) first.set(room, i);
      }
      for (const [to, at] of first) expect(at).toBeGreaterThanOrEqual(12 * roomDistance(CANNONS, to));
    }
  });
  it('the crew-only fallback order uses the same walk', () => {
    const a = alone(), b = alone(); moveCrew(a.c.player, 0, QUARTERS); moveCrewById(b.c, 'rook', 'player', QUARTERS); expect(a.p).toEqual(b.p);
  });
});

describe('what a walker does to the rooms they cross (#46)', () => {
  it.each([['player', 'rook'], ['enemy', 'enemy-0']] as const)('is struck in passing on the %s ship, does not strike back and is not stopped', (ship, foe) => {
    const c = createCombat(makeShip(), false, () => .99); c.boarding.aiEnabled = false; c.paused = false; c.player.power.cannons = c.enemy.power.cannons = 0;
    const walker = ship === 'player' ? c.enemy.crew[0] : c.player.crew[1], guard = [...c.player.crew, ...c.enemy.crew].find(p => p.id === foe)!;
    for (const p of [...c.player.crew, ...c.enemy.crew]) if (p !== walker && p !== guard) p.health = 0;
    put(walker, CANNONS, ship); put(guard, WARD, ship);
    moveCrewById(c, walker.id, ship, SAILS); ticks(c, 24);
    expect(walker.room).toBe(SAILS); expect(walker.health).toBeCloseTo(100 - 12 * .5 + .015, 5); // Twelve blows, then a breath in Sails. expect(guard.health).toBe(100);
  });
  it('starts no capture, repairs nothing and mans nothing in passing; standing there does', () => {
    const boarder = alone('enemy'); moveCrewById(boarder.c, 'rook', 'enemy', SAILS);
    for (let i = 0; i < 23; i++) { step(boarder.c, .1); expect(boarder.c.boarding.capture.enemy.every(x => x.progress === 0 && !x.captured)).toBe(true); }
    ticks(boarder.c, 31); expect(boarder.c.boarding.capture.enemy[SAILS].captured).toBe(true);
    const { c, p, rooms } = alone('player', WARD); rooms[CANNONS].health = 50; moveCrewById(c, p.id, 'player', PUMPS); ticks(c, 18);
    expect(p.room).toBe(CANNONS); expect(rooms[CANNONS].health).toBe(50); expect(systemOutput(c, c.player, 'cannons').specialist).toBeNull();
  });
  it('a defender running through contests the room, like anyone else in it', () => {
    const c = createCombat(makeShip(), false, () => .99); c.boarding.aiEnabled = false; c.paused = false; const [rook, nell, vesper] = c.player.crew, raider = c.enemy.crew[0];
    put(vesper, QUARTERS); put(rook, CANNONS); put(nell, PUMPS); put(raider, WARD, 'player'); ticks(c, 20); expect(c.boarding.capture.player[WARD].progress).toBeCloseTo(2);
    moveCrewById(c, 'rook', 'player', SAILS); ticks(c, 12); expect(rook.room).toBe(WARD); expect(c.boarding.capture.player[WARD].progress).toBe(0);
  });
});

describe('orders that end a walk early leave one valid room (#46)', () => {
  /** Everyone at home, Rook walking Cannons → Quarters and now in Ward-witch. */
  function midway(ship: ShipId = 'player') { const x = alone(ship); moveCrewById(x.c, x.p.id, ship, QUARTERS); ticks(x.c, 15); expect(x.p.room).toBe(WARD); return x; }

  it('staging for a boarding sets off from the current room', () => {
    const { c, p } = midway(); expect(queueBoard(c, p.id, SAILS).ok).toBe(true); standing(p); expect(p.room).toBe(WARD);
    ticks(c, 1); expect(p.transit!.phase).toBe('staging'); expect(p.route).toEqual([CARGO]);
    ticks(c, 11); expect(p.room).toBe(CARGO); expect(p.transit!.phase).toBe('staging'); ticks(c, 1); expect(p.transit!.phase).toBe('attachment');
    ticks(c, 50); expect(p).toMatchObject({ shipId: 'enemy', room: SAILS, transit: null }); standing(p);
  });
  it('cancelling while staging stops them in the room they had reached', () => {
    const { c, p } = alone(); queueBoard(c, p.id, SAILS); ticks(c, 15); expect(p.room).toBe(WARD); expect(p.transit!.phase).toBe('staging');
    expect(cancelBoard(c, p.id).ok).toBe(true); standing(p); expect(p.room).toBe(WARD); expect(c.boarding.hooks.player.active).toBeNull();
  });
  it('retreating sets off from the current room', () => {
    const { c, p } = midway('enemy'); expect(queueRetreat(c, p.id).ok).toBe(true); standing(p); expect(p.room).toBe(WARD);
    ticks(c, 13); expect(p.room).toBe(CARGO); ticks(c, 31); expect(p).toMatchObject({ shipId: 'player', room: CARGO }); standing(p);
  });
  it.each(['player', 'enemy'] as const)('falling to a fire on the %s ship', ship => {
    const { c, p, rooms } = midway(ship); rooms[WARD].fire = 1; p.health = .3; ticks(c, 2);
    expect(p.health).toBe(0); expect(p.room).toBe(WARD); standing(p); ticks(c, 40); expect(p.room).toBe(WARD);
  });
  it.each([false, true])('falling to a blade in passing (retreating: %s)', retreating => {
    const c = createCombat(makeShip(), false, () => .99); c.boarding.aiEnabled = false; c.paused = false; const p = c.player.crew[0], foe = c.enemy.crew[0];
    put(p, CANNONS, 'enemy'); put(foe, WARD); put(c.enemy.crew[1], QUARTERS); p.health = 2;
    if (retreating) queueRetreat(c, p.id); else moveCrewById(c, p.id, 'enemy', SAILS);
    ticks(c, 20); expect(p.health).toBe(0); expect(p.room).toBe(WARD); standing(p); expect(p.transit).toBeNull(); expect(c.boarding.hooks.player.active).toBeNull();
  });
  it('winning mid-walk brings everyone to Cargo hold, and the next battle opens at the posts', () => {
    const { c, p } = midway(); c.enemy.hull = 0; step(c, .1); expect(c.result).toBe('win'); expect(p.room).toBe(CARGO); standing(p);
    moveCrew(c.player, 0, CANNONS); const next = createCombat(c.player); expect(next.player.crew[0].room).toBe(CANNONS); standing(next.player.crew[0]);
  });
});

describe('crew memory of fires crossed (#46)', () => {
  it('counts the seconds spent in each burning room, and no others', () => {
    const { c, p, rooms } = alone(); rooms[WARD].fire = .6; const ledger = createLedger(c);
    moveCrewById(c, p.id, 'player', SAILS);
    for (let i = 0; i < 40; i++) { step(c, .1); observeBattle(ledger, c, .1); }
    expect(ledger.burn.get('rook')).toBeCloseTo(1.2);
  });
  it('a dash through one fire is not "left burning"; one that takes them through fire after fire is', () => {
    for (const [burning, expected] of [[[WARD], false], [[CANNONS, WARD, PUMPS, CARGO, SAILS], true]] as const) {
      const run = createRun(7); run.player.crew.length = 1; const c = createCombat(run.player, false, () => .99); c.boarding.aiEnabled = false; c.paused = false; c.enemy.crew = [];
      for (const room of burning) c.player.rooms[room].fire = .4;
      const ledger = createLedger(c); moveCrewById(c, 'rook', 'player', burning.length > 1 ? QUARTERS : SAILS);
      for (let i = 0; i < 40; i++) { step(c, .1); observeBattle(ledger, c, .1); }
      recordBattle(run, c, ledger);
      expect(run.memory.crew.find(r => r.id === 'rook')!.memories.some(m => m.kind === 'burned')).toBe(expected);
    }
  });
});

describe('the same seed and orders give the same battle (#46)', () => {
  function play(seed: number, boss: boolean) {
    const c = createCombat(makeShip(), boss, seeded(seed)), orders = seeded(seed + 500); c.paused = false;
    for (let i = 0; i < 1500 && !c.result; i++) {
      if (i % 7 === 0) { const p = c.player.crew[Math.floor(orders() * 3)], room = Math.floor(orders() * 6); if (orders() < .8) moveCrewById(c, p.id, p.shipId, room); else if (p.shipId === 'player') queueBoard(c, p.id, room); else queueRetreat(c, p.id); }
      step(c, .1);
      for (const p of [...c.player.crew, ...c.enemy.crew]) { expect(ROOMS).toContain(p.room); if (walking(p)) expect(adjacent(p.room, p.route!)).toBe(true); else if (p.travel === 0) expect(p.route).toBeUndefined(); }
    }
    return JSON.stringify(c);
  }
  it.each([[1, false], [2, false], [3, true], [4, true]] as const)('seed %i, boss %s', (seed, boss) => { expect(play(seed, boss)).toBe(play(seed, boss)); });
});

describe('states saved before routes existed (#46)', () => {
  it('a walker with only an origin, destination and time left is put where that much walking leads', () => {
    const { c, p } = alone(); Object.assign(p, { destination: QUARTERS, travel: 1.5 }); // 2.1 s into the old 3.6 s trip.
    expect(arrivalSeconds(c.player.rooms, p)).toBeCloseTo(1.5);
    ticks(c, 1); expect(p.room).toBe(WARD); expect(p.route).toEqual([SAILS, QUARTERS]);
    ticks(c, 14); expect(p.room).toBe(QUARTERS); standing(p);
  });
  it('and can be redirected at once from there', () => {
    const { c, p } = alone(); Object.assign(p, { destination: QUARTERS, travel: .2 });
    moveCrewById(c, p.id, 'player', CARGO); expect(p.room).toBe(SAILS); expect(p.travel).toBeCloseTo(1.4);
  });
  it('a route that does not fit the state is replaced', () => {
    const { c, p } = alone(); Object.assign(p, { destination: SAILS, travel: 2.4, route: [CARGO, SAILS] });
    ticks(c, 1); expect(p.route).toEqual([WARD, SAILS]); ticks(c, 23); expect(p.room).toBe(SAILS);
  });
  it('a battle checkpoint loads with everyone at their post, with or without old trip fields, and never writes a route', () => {
    const run = createRun(7); commitJump(run, passages(run.chart, run.currentNode)[0].to);
    moveCrew(run.player, 0, QUARTERS); const data = snapshotRun(run)!; expect(JSON.stringify(data)).not.toMatch(/route|travel/);
    Object.assign(data.ship.crew[0], { room: WARD, destination: QUARTERS, travel: 1.1 });
    const loaded = parseSave(JSON.stringify(data)); if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    const rook = hydrateRun(loaded.data).player.crew[0]; expect(rook.room).toBe(WARD); standing(rook);
    expect(createCombat(hydrateRun(loaded.data).player).player.crew.map(p => p.room)).toEqual([CANNONS, PUMPS, WARD]);
  });
});

describe('what the captain is told (#46)', () => {
  it('names the rooms on the way and the time left, and counts down', () => {
    const { c } = alone(), ui = createCommandUI(); selectCrew(c, ui, 'rook'); tapRoom(c, ui, 'player', QUARTERS, features);
    const text = () => { syncCommands(c, ui); return commandPrompt(c, ui).primary.text; };
    expect(text()).toBe('Rook moving to Quarters via Ward-witch and Sails · 3.6s.');
    c.paused = false; ticks(c, 13); expect(text()).toBe('Rook moving to Quarters via Sails · 2.3s.');
    ticks(c, 12); expect(text()).toBe('Rook moving to Quarters · 1.1s.');
    c.player.crew[0].morale = 20; expect(text()).toBe('Rook moving to Quarters · 1.8s.');
  });
  it('gives the same for a pirate on the way to the hook', () => {
    const { c } = alone(), ui = createCommandUI(); selectCrew(c, ui, 'rook'); queueBoard(c, 'rook', SAILS); c.paused = false; ticks(c, 1);
    expect(commandPrompt(c, ui).primary.text).toMatch(/^Rook heading to Cargo hold to board enemy Sails via Ward-witch · 2\.\ds\.$/);
  });
  it('a boarder falling back is reported in each room, but is not a new alert each time', () => {
    const c = createCombat(makeShip(), false, () => .99); c.boarding.aiEnabled = false; c.paused = false; const raider = c.enemy.crew[0];
    for (const p of c.player.crew) p.health = 0; put(raider, CANNONS, 'player'); queueRetreat(c, raider.id); ticks(c, 2);
    const key = threatKey(playerThreats(c)); expect(threatText(playerThreats(c)[0])).toBe('⚠ Brine is passing through your Cannons.');
    ticks(c, 12); expect(playerThreats(c)[0].room).toBe(WARD); expect(isNewAlert(key, playerThreats(c))).toBe(false);
    put(raider, WARD); raider.transit = null; expect(threatText(playerThreats(c)[0])).toMatch(/is fighting in your Ward/); expect(isNewAlert(key, playerThreats(c))).toBe(true);
  });
});

describe('All hands with walkers (#45, #46)', () => {
  it('turns a walker round from the room they have reached', () => {
    const { c, p } = alone(); moveCrewById(c, p.id, 'player', QUARTERS); ticks(c, 15); expect(p.room).toBe(WARD);
    expect(awayFromPost(c)).toEqual([p]); expect(allHands(c, createCommandUI(), features).message).toBe('All hands: Rook to their post on Resume.');
    expect(p.route).toEqual([CANNONS]); expect(p.travel).toBe(1.2); c.paused = false; ticks(c, 12); expect(p.room).toBe(CANNONS); expect(awayFromPost(c)).toEqual([]);
  });
  it('sends on someone who is only walking past a boarder; whoever stands and fights still stays', () => {
    const c = createCombat(makeShip(), false, () => .99); c.boarding.aiEnabled = false; c.paused = false; const [rook, nell, vesper] = c.player.crew;
    put(vesper, QUARTERS); put(nell, WARD); put(c.enemy.crew[0], WARD, 'player'); moveCrewById(c, 'rook', 'player', SAILS); ticks(c, 14); expect(rook.room).toBe(WARD);
    expect(allHands(c, createCommandUI(), features).message).toBe('All hands: Rook and Vesper to their posts on Resume. Staying: Nell is fighting in Ward-witch.');
    expect(rook.route).toEqual([CANNONS]); standing(nell);
  });
});
