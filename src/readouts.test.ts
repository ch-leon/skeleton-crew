import { describe, expect, it } from 'vitest';
import { allocate, createCombat, impact, makeShip, seeded, step, SYSTEM_ROOM, SYSTEMS, systemOutput, type Combat, type Pirate, type System } from './combat';
import { moveCrewById, queueBoard } from './boarding';
import { commandPrompt, createCommandUI, selectCrew, selectSystem } from './commands';
import { systemInfo, systemLabel, systemReadout } from './readouts';

/** Everyone in Quarters, 2 power in the system under test, a drained ward and an idle enemy. */
function battle(system: System) {
  const c = createCombat(makeShip(), false, () => .999); c.boarding.aiEnabled = false; c.enemy.power.cannons = 0; c.paused = false;
  c.player.power = { cannons: 0, ward: 0, sails: 0, pumps: 0, [system]: 2 }; c.player.ward = 0;
  for (const p of c.player.crew) p.room = p.destination = 5;
  return c;
}
const post = (c: Combat, id: string, room: number) => Object.assign(c.player.crew.find(p => p.id === id)!, { room, destination: room, travel: 0 }) as Pirate;
const board = (c: Combat, room: number) => { Object.assign(c.enemy.crew[0], { shipId: 'player', room, destination: room }); c.boarding.capture.player[room] = { captured: true, progress: 3 }; };
const TICK = 1e-4;
/** What the rules really do, measured from their effects and never from `systemOutput`. */
function measure(c: Combat, system: System): number {
  if (system === 'sails') {
    // The dodge chance is the roll at which a broadside starts to hit.
    let low = 0, high = 1;
    for (let i = 0; i < 40; i++) {
      const roll = (low + high) / 2, copy: Combat = { ...structuredClone({ ...c, rng: null }), rng: () => roll };
      impact(copy, copy.player, 5, 1, true);
      if (copy.effects.at(-1)!.kind === 'dodge') low = roll; else high = roll;
    }
    return low;
  }
  const copy: Combat = { ...structuredClone({ ...c, rng: null }), rng: c.rng };
  copy.player.rooms[4].water = .5; // A flooded room without a breach, to watch the pumps work on.
  const before = { charge: copy.player.charge, ward: copy.player.ward };
  step(copy, TICK);
  return (system === 'cannons' ? copy.player.charge - before.charge : system === 'ward' ? copy.player.ward - before.ward : .5 - copy.player.rooms[4].water) / TICK;
}
/** The number a captain reads on the rail, back in the simulation's units. */
function displayed(c: Combat, system: System): { amount: number; precision: number } {
  const { value } = systemReadout(c, system), n = parseFloat(value.replace('+', ''));
  if (value === 'OFF') return { amount: 0, precision: 1e-9 };
  if (system === 'cannons') return { amount: 1 / n, precision: .051 / (n * n) };
  return system === 'ward' ? { amount: n, precision: .00501 } : { amount: n / 100, precision: .000501 };
}

const STATES: { name: string; set: (c: Combat, room: number, system: System) => void; cause: string | null; factor: number }[] = [
  { name: 'healthy', set: () => {}, cause: null, factor: 1 },
  { name: 'damaged', set: (c, room) => { c.player.rooms[room].health = 60; }, cause: 'damaged', factor: .6 },
  { name: 'nearly destroyed (30% floor)', set: (c, room) => { c.player.rooms[room].health = 20; }, cause: 'damaged', factor: .3 },
  { name: 'flooded', set: (c, room) => { c.player.rooms[room].water = .6; }, cause: 'flooded', factor: .61 },
  { name: 'damaged and flooded', set: (c, room) => { Object.assign(c.player.rooms[room], { health: 80, water: .6 }); }, cause: 'flooded', factor: .488 },
  { name: 'captured', set: (c, room) => board(c, room), cause: 'captured', factor: 0 },
  { name: 'unpowered', set: (c, _, system) => { c.player.power[system] = 0; }, cause: 'unpowered', factor: 0 },
];
const BASE: Record<System, number> = { cannons: 1 / 16, ward: .36, sails: .1, pumps: .07 };
const EXPERT: Partial<Record<System, [string, number]>> = { cannons: ['rook', 1.25], ward: ['vesper', 1.5] };
const TABLE = SYSTEMS.flatMap(system => STATES.flatMap(state => [true, false].map(manned => ({ system, manned, ...state }))));

describe('displayed output equals simulated output (#44)', () => {
  it.each(TABLE)('$system, $name, specialist on station: $manned', ({ system, set, cause, factor, manned }) => {
    const c = battle(system), room = SYSTEM_ROOM[system], expert = EXPERT[system];
    // Sails and pumps have no specialist: manning them with Rook must change nothing.
    if (manned) post(c, expert?.[0] ?? 'rook', room);
    set(c, room, system);
    const expected = BASE[system] * factor * (manned && expert ? expert[1] : 1);
    const simulated = measure(c, system), shown = displayed(c, system);
    expect(simulated).toBeCloseTo(expected, 4);
    expect(systemOutput(c, c.player, system).amount).toBeCloseTo(simulated, 4);
    expect(Math.abs(shown.amount - simulated)).toBeLessThanOrEqual(shown.precision + 1e-4);
    // Every loss in the table is larger than an empty post (20% at Cannons, 33% at the ward), so it is named first.
    const kind = systemReadout(c, system).cause?.kind ?? null;
    expect(kind).toBe(cause ?? (expert && !manned ? 'specialist-away' : null));
  });

  it('the probe from the issue: three power at 20% health is 4.5%, and 0% once captured', () => {
    const c = battle('sails'); c.player.power.sails = 3; c.player.rooms[2].health = 20;
    expect(systemReadout(c, 'sails').value).toBe('4.5%'); expect(measure(c, 'sails')).toBeCloseTo(.045, 6);
    board(c, 2); expect(systemReadout(c, 'sails').value).toBe('OFF'); expect(measure(c, 'sails')).toBeCloseTo(0, 6);
    expect(systemInfo(c, 'sails')).toMatch(/^Sails: 0% dodge · captured by Brine/);
  });

  it('shows equipment in the reload, and the wait before the ward recharges', () => {
    const c = createCombat(makeShip(), false, () => .999, { weapon: { damage: 10, reload: 20, roomMultiplier: 2 }, damageControlMultiplier: 1, wardCapacity: 16 });
    expect(systemReadout(c, 'cannons').value).toBe('16s');
    c.player.ward = 3; c.player.hitAgo = 2.5; expect(systemReadout(c, 'ward').value).toBe('in 3s'); expect(measure({ ...c, paused: false }, 'ward')).toBe(0);
    expect(systemInfo(c, 'ward')).toMatch(/^Ward-witch 3\/16: \+0\.54\/s in 3s/);
    c.player.hitAgo = 5; expect(systemReadout(c, 'ward').value).toBe('+0.54/s'); expect(measure({ ...c, paused: false }, 'ward')).toBeCloseTo(.54, 6);
  });

  it('a specialist who is fighting, walking or down gives no boost, in the rules and on the rail', () => {
    for (const set of [(c: Combat) => { Object.assign(c.enemy.crew[0], { shipId: 'player', room: 0, destination: 0 }); }, (c: Combat) => { moveCrewById(c, 'rook', 'player', 1); }, (c: Combat) => { c.player.crew[0].health = 0; }]) {
      const c = battle('cannons'); post(c, 'rook', 0); expect(measure(c, 'cannons')).toBeCloseTo(1 / 12.8, 6);
      set(c); expect(measure(c, 'cannons')).toBeCloseTo(1 / 16, 6); expect(systemReadout(c, 'cannons').value).toBe('16s');
    }
  });

  it('reading never changes the battle', () => {
    const c = createCombat(makeShip(), true, seeded(3)); c.paused = false; for (let i = 0; i < 900; i++) step(c, .1);
    const before = JSON.stringify(c); for (const s of SYSTEMS) { systemReadout(c, s); systemInfo(c, s); systemLabel(c, s); }
    expect(JSON.stringify(c)).toBe(before);
  });
});

describe('causes and fixes (#44)', () => {
  it('every cause is a distinct word, short enough for the 58px phone label', () => {
    const words = TABLE.flatMap(({ system, set, manned }) => { const c = battle(system); if (manned) post(c, EXPERT[system]?.[0] ?? 'rook', SYSTEM_ROOM[system]); set(c, SYSTEM_ROOM[system], system); const r = systemReadout(c, system); expect(r.value.length).toBeLessThanOrEqual(8); return r.cause ? [r.cause.word] : []; });
    const c = battle('cannons'); c.player.crew[0].health = 0; words.push(systemReadout(c, 'cannons').cause!.word);
    expect([...new Set(words)].sort()).toEqual(['CAPTURED', 'DAMAGED', 'FLOODED', 'GUNNER DOWN', 'NO GUNNER', 'NO POWER', 'NO WITCH']);
    expect(Math.max(...words.map(w => w.length))).toBeLessThanOrEqual(11);
  });

  it('names the largest problem first and suggests its fix', () => {
    const c = battle('cannons'); Object.assign(c.player.rooms[0], { health: 90, water: .8 }); c.player.power.pumps = 1;
    expect(systemOutput(c, c.player, 'cannons').problems.map(p => p.kind)).toEqual(['flooded', 'specialist-away', 'damaged']);
    expect(systemInfo(c, 'cannons')).toMatch(/· room 80% flooded → pumps are draining it, 3\.5%\/s\. Also: Rook not at this post, room damaged to 90%\. Tap an enemy room to aim/);
    c.player.power.cannons = 0; expect(systemInfo(c, 'cannons')).toMatch(/^Cannons: not loading · no power → tap \+ to power it/);
    c.player.power = { cannons: 0, ward: 3, sails: 2, pumps: 1 }; expect(systemInfo(c, 'cannons')).toMatch(/no power → tap − on another system, then \+ here/);
    board(c, 0); expect(systemInfo(c, 'cannons')).toMatch(/^Cannons: not loading · captured by Brine → send Rook to win it back/);
  });

  it('a fix is something the crew can do now', () => {
    const c = battle('sails'), sails = c.player.rooms[2]; sails.health = 50; post(c, 'rook', 0); post(c, 'vesper', 1);
    // Nell is free; Rook and Vesper are manning their stations.
    expect(systemInfo(c, 'sails')).toMatch(/→ send Nell to repair it/);
    sails.fire = .3; expect(systemInfo(c, 'sails')).toMatch(/→ send Nell to put out the fire/);
    moveCrewById(c, 'nell', 'player', 2); expect(systemInfo(c, 'sails')).toMatch(/→ Nell is on the way/);
    post(c, 'nell', 2); expect(systemInfo(c, 'sails')).toMatch(/→ Nell is fighting the fire/);
    sails.fire = 0; expect(systemInfo(c, 'sails')).toMatch(/→ Nell is repairing it/);
    c.player.crew[1].health = 0; expect(systemInfo(c, 'sails')).toMatch(/→ send (Rook|Vesper) to repair it/);
    c.player.crew[2].health = 0; Object.assign(c.player.crew[0], { shipId: 'enemy' }); expect(systemInfo(c, 'sails')).toMatch(/→ retreat Rook in Crew orders/);
    // Nobody left: the problem is still named, without an order that cannot be given.
    c.player.crew[0].health = 0; expect(systemInfo(c, 'sails')).toBe('Sails: 5% dodge · room damaged to 50%.');
  });

  it('skips past a problem with no fix, and ranks a downed specialist last', () => {
    const c = battle('ward'); c.player.crew[2].health = 0; c.player.rooms[1].health = 90;
    expect(systemOutput(c, c.player, 'ward').problems.map(p => p.kind)).toEqual(['damaged', 'specialist-down']);
    expect(systemInfo(c, 'ward')).toMatch(/room damaged to 90% → send Nell to repair it\. Also: Vesper is down\./);
  });

  it('a stopped pump is named as the cure for flooding', () => {
    const c = battle('sails'); c.player.rooms[2].water = .5;
    expect(systemInfo(c, 'sails')).toMatch(/50% flooded → power the Bilge pumps/);
    board(c, 3); expect(systemInfo(c, 'sails')).toMatch(/50% flooded → win back the Bilge pumps/);
  });

  it('ignores losses too small to see', () => {
    const c = battle('sails'); c.player.rooms[2].health = 99.8; c.player.rooms[2].water = .002;
    expect(systemReadout(c, 'sails')).toMatchObject({ value: '10%', cause: null });
  });

  it('a tapped system is answered first while paused, even with boarders aboard; Cannons still aim', () => {
    const c = battle('sails'), ui = createCommandUI(); board(c, 0); c.player.rooms[2].health = 40;
    selectSystem(c, ui, 'sails'); expect(c.paused).toBe(true);
    expect(commandPrompt(c, ui)).toMatchObject({ primary: { text: expect.stringMatching(/^Sails: 4% dodge · room damaged to 40% → send/) }, secondary: expect.stringMatching(/^⚠ Cannons captured/) });
    selectSystem(c, ui, 'cannons'); expect(ui.mode).toBe('aim'); expect(commandPrompt(c, ui).primary.text).toMatch(/^Cannons: not loading · captured by Brine/);
    selectSystem(c, ui, 'cannons'); expect(ui.mode).toBe('inspect'); expect(commandPrompt(c, ui).primary.text).toMatch(/^⚠ Cannons captured/);
    // Running again, or giving another order, hands the line back to the danger.
    selectSystem(c, ui, 'sails'); c.paused = false; expect(commandPrompt(c, ui).primary.tone).toBe('danger');
    selectCrew(c, ui, 'nell'); expect(commandPrompt(c, ui).primary.tone).toBe('danger');
  });

  it('the rail button’s accessible name carries the value and the cause', () => {
    const c = battle('pumps'); c.player.power.pumps = 0;
    expect(systemLabel(c, 'pumps')).toBe('Bilge pumps: not draining, no power. Explain');
    expect(systemLabel(battle('sails'), 'sails')).toBe('Sails: 10% dodge. Explain');
  });
});

describe('combat results change only on purpose (#44)', () => {
  const hash = (text: string) => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16); };
  /** A scripted battle with walks, boarding, power changes, fire, flooding and damage on both ships. */
  function fingerprint(seed: number, boss: boolean) {
    const c = createCombat(makeShip(), boss, seeded(seed)), order = seeded(seed + 1000); c.paused = false;
    for (let i = 0; i < 3000 && !c.result; i++) {
      if (i % 40 === 0) {
        const pirate = c.player.crew[Math.floor(order() * 3)], room = Math.floor(order() * 6), system = SYSTEMS[Math.floor(order() * 4)], kind = Math.floor(order() * 5);
        if (kind === 0) moveCrewById(c, pirate.id, pirate.shipId, room);
        else if (kind === 1) queueBoard(c, pirate.id, room);
        else if (kind === 2) allocate(c.player, system, order() < .5 ? -1 : 1);
        else if (kind === 3) Object.assign(c.player.rooms[room], { fire: .5, breach: .4 });
        else c.enemy.rooms[room].health = 35;
      }
      step(c, .1);
    }
    const { player, enemy, boarding, elapsed, result, incoming } = c;
    return `${result} ${elapsed.toFixed(1)} ${hash(JSON.stringify({ player, enemy, boarding, elapsed, result, incoming }))}`;
  }
  // The hash covers every bit of the final state. An intended balance change should re-record these; a
  // display change never should. Recorded on main before #44 (each rule computed its own output), and again
  // for #46: crew now walk room by room, so they meet the hazards and fights on the way, keep completed steps
  // when redirected, and stop where they are when they fall. Again for #47:
  // enemy pirates leave their posts for fires, breaches and broken systems, then go back, and carry a `job`. This
  // script wrecks enemy rooms on purpose, so they mend a lot: seed 3 now wins at 216.1 s instead of 203.5 s; the
  // others still run the full 300 s. Policy-level effect: docs/BENCHMARK.md. Again for #50, seed 6 only: it is the one
  // script that leaves a hurt pirate standing in Quarters. Rook heals there, so instead of falling aboard the enemy
  // they beat Keel and take the guns, and the Wayward ends on 43.8 hull, not 1.9. The other seven are unchanged.
  it.each([
    [1, false, 'null 300.0 2516e53a'],
    [2, false, 'null 300.0 740e2383'],
    [3, false, 'win 216.1 68e12a73'],
    [4, false, 'null 300.0 fd4b07d'],
    [5, true, 'null 300.0 4ca44b28'],
    [6, true, 'null 300.0 1a9b8821'],
    [7, true, 'null 300.0 88974cf'],
    [8, true, 'null 300.0 9c91e821'],
  ] as [number, boolean, string][])('seed %i, boss %s', (seed, boss, expected) => { expect(fingerprint(seed, boss)).toBe(expected); });
});
