import { describe, expect, it } from 'vitest';
import { allocate, createCombat, homeStation, makeShip, seeded, step, type Combat } from './combat';
import { BOSS, nodeAt, passages } from './chart';
import { commitJump, completeVisit, createRun, encounters, initializePort } from './run';
import { routeRoomOrder, type FeatureAdapters, type RunState } from './contracts';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import { createPortStock, purchase, quotePurchase } from './port';
import { deriveModifiers } from './equipment';
import { POLICIES, runFight } from './benchmark';

// Real adapters and the real enemy AI: no fixture finalizers, no forced results.
const features: FeatureAdapters = {
  boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) },
  port: { createPortStock, quotePurchase, purchase, mount: () => ({ dispose() {} }) },
};
const stations = POLICIES.find(p => p.id === 'original-stations')!;
const noOrders = POLICIES.find(p => p.id === 'no-orders')!;
const STATIONS = { rook: 0, nell: 3, vesper: 1 } as const;

function battle(run: RunState, rng: () => number): Combat {
  return createCombat(run.player, nodeAt(run.chart, run.currentNode)!.kind === 'boss', rng, deriveModifiers(run.equipment));
}
/** Asserts the canonical battle opening: home stations, paused, no leftover orders. */
function expectOpening(c: Combat) {
  expect(c.paused).toBe(true); expect(c.elapsed).toBe(0); expect(c.target).toBe(0); expect(c.result).toBeNull();
  for (const p of c.player.crew) {
    expect(p).toMatchObject({ shipId: 'player', faction: 'player', transit: null, travel: 0 });
    expect(p.room).toBe(p.id in STATIONS ? STATIONS[p.id as keyof typeof STATIONS] : 5); expect(p.destination).toBe(p.room);
  }
  for (const hook of Object.values(c.boarding.hooks)) expect(hook).toEqual({ active: null, cooldown: 0, queue: [] });
  for (const rooms of Object.values(c.boarding.capture)) expect(rooms.every(r => r.progress === 0 && !r.captured)).toBe(true);
}
/** Greedy-gold encounter choice so the five-pirate roster is bought with earned gold, not a fixture wallet. */
function resolveEncounter(run: RunState) {
  const choices = encounters[nodeAt(run.chart, run.currentNode)!.encounterId!].choices;
  const best = choices.filter(c => !c.requires).map((c, i) => [c.gold, i]).sort((a, b) => b[0] - a[0])[0][1];
  expect(completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: best }, features)).toBe(true);
}
function winFight(run: RunState, rng: () => number) {
  const c = battle(run, rng); expectOpening(c);
  const metrics = runFight(c, stations, run.seed, 'opening', features);
  expect(metrics.result).toBe('win');
  const gold = run.gold, visit = run.activeVisit!.id;
  expect(completeVisit(run, visit, { kind: 'battle', combat: c }, features)).toBe(true);
  expect(completeVisit(run, visit, { kind: 'battle', combat: c }, features)).toBe(false);
  expect(run.gold).toBe(gold + (nodeAt(run.chart, visit.split(':')[2]!)!.kind === 'boss' ? 65 : 35));
  return c;
}
function sail(run: RunState, to: string) { expect(commitJump(run, to).ok).toBe(true); expect(run.terminalOutcome).toBeNull(); }

describe('crew stations at the start of each battle (#13)', () => {
  it('gives every pirate a stable home: original crew by ID, recruits in Quarters', () => {
    expect(homeStation({ id: 'rook' })).toBe(0); expect(homeStation({ id: 'nell' })).toBe(3); expect(homeStation({ id: 'vesper' })).toBe(1);
    expect(homeStation({ id: 'recruit:7:sea-3-2:Gunner' })).toBe(5);
  });

  it.each([
    { roster: 3, optional: true }, { roster: 3, optional: false },
    { roster: 5, optional: true }, { roster: 5, optional: false },
  ])('after a real first win, the next fight and the boss open at stations (roster $roster, optional battle $optional)', ({ roster, optional }) => {
    // Seed 7: Drowned Bell at depth 1, the port links to the depth-4 Black Fin.
    const run = createRun(7), rng = seeded(7);
    sail(run, passages(run.chart, run.currentNode)[0].to); resolveEncounter(run);
    sail(run, passages(run.chart, run.currentNode)[0].to); expect(run.screen).toBe('battle');
    winFight(run, rng);
    // The rescue moved everyone to Cargo hold and recovered them exactly once.
    expect(run.player.crew.every(p => p.room === 4 && p.health === 100)).toBe(true);
    const port = run.chart.nodes.find(n => n.kind === 'port')!; sail(run, port.id);
    expect(initializePort(run, features)).toBe(true);
    if (roster === 5) {
      expect(run.gold).toBeGreaterThanOrEqual(80);
      for (const id of ['recruit-gunner', 'recruit-mender']) expect(purchase(run, run.activeVisit!.stock, id).ok).toBe(true);
    }
    expect(run.player.crew).toHaveLength(roster);
    expect(completeVisit(run, run.activeVisit!.id, { kind: 'port' }, features)).toBe(true);
    const next = passages(run.chart, run.currentNode).find(e => (nodeAt(run.chart, e.to)!.kind === 'battle') === optional)!;
    sail(run, next.to);
    if (optional) {
      expect(run.screen).toBe('battle');
      // Deliberately change power between fights: the legal allocation carries forward.
      allocate(run.player, 'sails', -1); allocate(run.player, 'cannons', 1);
      run.player.hull -= 11; run.player.crew[0].morale = 64;
      const carried = { hull: run.player.hull, power: { ...run.player.power }, morale: run.player.crew.map(p => p.morale), equipment: structuredClone(run.equipment), ids: run.player.crew.map(p => p.id) };
      const c = battle(run, rng); expectOpening(c);
      expect(c.player.hull).toBe(carried.hull); expect(c.player.power).toEqual(carried.power);
      expect(c.player.crew.map(p => p.morale)).toEqual(carried.morale); expect(c.player.crew.map(p => p.id)).toEqual(carried.ids);
      expect(run.equipment).toEqual(carried.equipment);
      // Resume without orders: Rook is already at Cannons, so it is not captured at ten seconds.
      c.paused = false; for (let i = 0; i < 300; i++) step(c, .1);
      expect(c.boarding.capture.player[0].captured).toBe(false);
      for (let i = 0; i < 12000 && !c.result; i++) step(c, .1);
      expect(c.result).toBe('win');
      expect(completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }, features)).toBe(true);
    } else resolveEncounter(run);
    sail(run, passages(run.chart, run.currentNode)[0].to); resolveEncounter(run);
    sail(run, BOSS); expect(run.screen).toBe('battle');
    const boss = battle(run, rng); expectOpening(boss); expect(boss.ghost).toBe(true);
    expect(boss.player.crew).toHaveLength(roster);
  });

  it('a no-orders second fight keeps Cannons manned (regression for the ten-second capture)', () => {
    const run = createRun(7), rng = seeded(7);
    sail(run, passages(run.chart, run.currentNode)[0].to); resolveEncounter(run);
    sail(run, passages(run.chart, run.currentNode)[0].to); winFight(run, rng);
    sail(run, passages(run.chart, run.currentNode)[0].to);
    while (run.screen !== 'battle') {
      if (run.screen === 'encounter') resolveEncounter(run); else completeVisit(run, run.activeVisit!.id, { kind: 'port' }, features);
      sail(run, passages(run.chart, run.currentNode)[0].to);
    }
    const c = battle(run, rng); expectOpening(c);
    const metrics = runFight(c, noOrders, 7, 'second', features);
    expect(metrics.captures).toBe(0); expect(metrics.result).toBe('win');
  });

  it('pauses never reset deliberate orders, and an undefended room can still be lost', () => {
    const c = createCombat(makeShip(), false, seeded(3));
    // Leave Cannons empty on purpose.
    expect(routeRoomOrder(c, 'move', 'rook', 'player', 5, features).ok).toBe(true);
    const before = JSON.stringify(c.player.crew);
    for (let i = 0; i < 50; i++) step(c, .1);
    expect(JSON.stringify(c.player.crew)).toBe(before);
    c.paused = false;
    for (let i = 0; i < 200 && !c.boarding.capture.player[0].captured; i++) {
      step(c, .1);
      if (i % 20 === 0) { c.paused = true; step(c, .1); c.paused = false; }
    }
    expect(c.player.crew[0].room).toBe(5);
    expect(c.boarding.capture.player[0].captured).toBe(true);
  });

  it('recovers and rewards exactly once when a pirate is abroad at victory, then restores stations', () => {
    const run = createRun(7), rng = seeded(7);
    sail(run, passages(run.chart, run.currentNode)[0].to); resolveEncounter(run);
    sail(run, passages(run.chart, run.currentNode)[0].to);
    const c = battle(run, rng);
    for (const [id, room] of Object.entries(STATIONS)) routeRoomOrder(c, 'move', id, 'player', room, features);
    c.paused = false;
    let boarded = false, abroadAtVictory = false;
    for (let i = 0; i < 12000 && !c.result; i++) {
      const v = c.player.crew.find(p => p.id === 'vesper')!; abroadAtVictory = v.shipId === 'enemy' || !!v.transit;
      if (!boarded && c.enemy.hull < 60 && c.boarding.hooks.player.cooldown === 0) {
        c.paused = true; boarded = routeRoomOrder(c, 'board', 'vesper', 'enemy', 2, features).ok; c.paused = false;
      }
      step(c, .1);
      if (c.result) break;
    }
    expect(c.result).toBe('win'); expect(boarded).toBe(true); expect(abroadAtVictory).toBe(true);
    // Finalisation (the rescue) already ran inside settle().
    const vesper = run.player.crew.find(p => p.id === 'vesper')!;
    expect(vesper).toMatchObject({ shipId: 'player', room: 4, transit: null });
    const gold = run.gold, visit = run.activeVisit!.id, journal = run.journal.length;
    expect(completeVisit(run, visit, { kind: 'battle', combat: c }, features)).toBe(true);
    expect(completeVisit(run, visit, { kind: 'battle', combat: c }, features)).toBe(false);
    expect(run.gold).toBe(gold + 35); expect(run.journal).toHaveLength(journal + 1);
    expect(run.player.crew.every(p => p.health === 100)).toBe(true);
    sail(run, passages(run.chart, run.currentNode)[0].to);
    while (run.screen !== 'battle') {
      if (run.screen === 'encounter') resolveEncounter(run); else completeVisit(run, run.activeVisit!.id, { kind: 'port' }, features);
      sail(run, passages(run.chart, run.currentNode)[0].to);
    }
    expectOpening(battle(run, rng));
  });

  it('a boarder abroad at the moment of victory is rescued, recovered once and stationed next fight', () => {
    const run = createRun(7);
    sail(run, passages(run.chart, run.currentNode)[0].to); resolveEncounter(run);
    sail(run, passages(run.chart, run.currentNode)[0].to);
    const c = battle(run, seeded(7)); c.paused = false;
    // Land Nell aboard using the real hook, then finish the fight on the real simulation.
    c.paused = true; expect(routeRoomOrder(c, 'board', 'nell', 'enemy', 5, features).ok).toBe(true); c.paused = false;
    for (let i = 0; i < 80; i++) step(c, .1);
    const nell = c.player.crew.find(p => p.id === 'nell')!;
    expect(nell.shipId).toBe('enemy');
    c.enemy.hull = 1; // Isolated setup: hasten the result while Nell is abroad.
    for (let i = 0; i < 12000 && !c.result; i++) step(c, .1);
    expect(c.result).toBe('win');
    const gold = run.gold;
    expect(completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }, features)).toBe(true);
    expect(nell).toMatchObject({ shipId: 'player', room: 4, health: 100, transit: null });
    expect(run.gold).toBe(gold + 35);
    const next = createCombat(run.player, false, seeded(1));
    expect(next.player.crew.find(p => p.id === 'nell')!.room).toBe(3);
  });

  it('replaces an illegal carried power allocation with the default one', () => {
    const ship = makeShip(); ship.power = { cannons: 3, ward: 3, sails: 3, pumps: 3 };
    expect(createCombat(ship).player.power).toEqual({ cannons: 2, ward: 2, sails: 1, pumps: 1 });
    ship.power = { cannons: 3, ward: 3, sails: 0, pumps: 0 };
    expect(createCombat(ship).player.power).toEqual({ cannons: 3, ward: 3, sails: 0, pumps: 0 });
  });
});
