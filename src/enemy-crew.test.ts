import { describe, expect, it, vi } from 'vitest';
import { moveCrewById, queueBoard, stepBoarding } from './boarding';
import { createCombat, impact, makeShip, postOf, ROOM_NAMES, seeded, step, type Combat, type Pirate } from './combat';
import { commandPrompt, createCommandUI, roomInfo, roomLabel } from './commands';
import { DUTY_WEIGHTS, enemyJobs, jobOf, jobText, openPosts, UPKEEP, type Duty, type Job } from './enemy-crew';
import { JOB_SYMBOL } from './identity';
import { drawBattle } from './render';
import { createRun } from './run';
import { snapshotRun } from './save';

const [CANNONS, WARD, SAILS, PUMPS, CARGO, QUARTERS] = [0, 1, 2, 3, 4, 5];
/** Brine (Cargo hold) and Keel (Cannons), or with Wraith (Ward-witch) on the boss. No gunfire and no raids. */
function quiet(boss = false) {
  const c = createCombat(makeShip(), boss, () => .99); c.paused = false;
  c.player.power.cannons = c.enemy.power.cannons = 0; c.boarding.hooks.enemy.cooldown = 1e6;
  const [brine, keel, wraith] = c.enemy.crew;
  return { c, brine, keel, wraith, rooms: c.enemy.rooms };
}
/** Only Keel left aboard. */
function lone() { const x = quiet(); x.brine.health = 0; return x; }
const put = (p: Pirate, room: number, ship = p.shipId) => { p.shipId = ship; p.room = p.destination = room; p.travel = 0; delete p.route; };
const ticks = (c: Combat, n: number) => { for (let i = 0; i < n; i++) step(c, .1); };
const decide = (c: Combat, weights = DUTY_WEIGHTS) => { const jobs = enemyJobs(c, weights); return (p: Pirate) => jobs.get(p); };
const trouble: Record<Exclude<Duty, 'post'>, (c: Combat, room: number) => void> = {
  repel: (c, room) => put(c.player.crew[0], room, 'enemy'),
  fire: (c, room) => { c.enemy.rooms[room].fire = .5; },
  breach: (c, room) => { c.enemy.rooms[room].breach = .5; },
  repair: (c, room) => { c.enemy.rooms[room].health = 30; },
};

describe('a defender leaves their post for trouble and comes back (#47)', () => {
  it('the fire a cannonball starts draws one defender, room by room, who goes home when it is out', () => {
    const { c, brine, keel, rooms } = quiet(); c.enemy.ward = 0;
    c.rng = () => .1; impact(c, c.enemy, SAILS, 1, false); c.rng = () => .99; expect(rooms[SAILS].fire).toBeCloseTo(.35);
    ticks(c, 19); expect(keel.destination).toBe(CANNONS); expect(brine.destination).toBe(CARGO); // Nothing before the decision.
    ticks(c, 1); expect(brine.job).toEqual({ kind: 'fire', room: SAILS }); expect(keel.job).toEqual({ kind: 'post', room: CANNONS });
    const seen = [brine.room]; let out = 0;
    for (let i = 0; i < 100; i++) { ticks(c, 1); if (seen.at(-1) !== brine.room) seen.push(brine.room); if (!out && rooms[SAILS].fire === 0) out = i; expect(keel.room).toBe(CANNONS); }
    expect(seen).toEqual([CARGO, QUARTERS, SAILS, WARD, CARGO]); expect(out).toBeGreaterThan(0); // Along the deck, then the ladder, each way.
    expect(brine).toMatchObject({ room: CARGO, travel: 0, job: { kind: 'post', room: CARGO } });
  });
  it.each(['fire', 'breach', 'repair'] as const)('%s in a system room is dealt with, and only then left', kind => {
    const { c, keel, rooms } = lone(); trouble[kind](c, SAILS); ticks(c, 20); expect(keel.job).toEqual({ kind, room: SAILS });
    const done = () => kind === 'fire' ? rooms[SAILS].fire === 0 : kind === 'breach' ? rooms[SAILS].breach === 0 : rooms[SAILS].health >= UPKEEP.mended;
    while (!done()) { ticks(c, 1); expect(keel.destination).toBe(SAILS); expect(c.elapsed).toBeLessThan(60); }
    ticks(c, 60); expect(keel).toMatchObject({ room: CANNONS, travel: 0, job: { kind: 'post', room: CANNONS } });
  });
  it('embers, drips and scratches draw nobody; nor do wrecked rooms without a system', () => {
    const { c, brine, keel, rooms } = quiet();
    Object.assign(rooms[SAILS], { fire: .18, breach: .1, health: 60 }); rooms[QUARTERS].health = 5;
    ticks(c, 40); expect([brine, keel].map(p => p.job?.kind)).toEqual(['post', 'post']);
  });
  it('someone who has been fighting elsewhere goes back to their own post too', () => {
    const { c, keel } = lone(), rook = c.player.crew[0]; trouble.repel(c, WARD); ticks(c, 20); expect(keel.destination).toBe(WARD);
    put(rook, CANNONS, 'player'); ticks(c, 40); expect(keel.room).toBe(CANNONS);
  });
});

describe('which job comes first (#47)', () => {
  const order = ['repel', 'fire', 'breach', 'repair', 'post'] as const;
  it('is boarders, fires, breaches, broken systems, own post', () => {
    expect(Object.entries(DUTY_WEIGHTS).sort((a, b) => b[1] - a[1]).map(([duty]) => duty)).toEqual(order);
  });
  const pairs = order.slice(0, 3).flatMap((first, i) => order.slice(i + 1, 4).map(second => [first, second] as [Exclude<Duty, 'post'>, Exclude<Duty, 'post'>]));
  it.each(pairs)('%s before %s, even when it is further away', (first, second) => {
    const { c, keel } = lone(); trouble[first](c, SAILS); trouble[second](c, WARD);
    expect(decide(c)(keel)).toEqual({ kind: first, room: SAILS });
  });
  it.each(pairs)('%s pulls a defender off %s, but never the other way round', (first, second) => {
    const { c, keel } = lone(); trouble[second](c, WARD); ticks(c, 20); expect(keel.job?.kind).toBe(second);
    trouble[first](c, SAILS); expect(decide(c)(keel)).toEqual({ kind: first, room: SAILS });
    const other = lone(); trouble[first](other.c, WARD); ticks(other.c, 20); trouble[second](other.c, CANNONS);
    expect(decide(other.c)(other.keel)).toEqual({ kind: first, room: WARD });
  });
  it('a room asks for one pirate, for its heaviest need; a boarder in it comes before any repair', () => {
    const { c, brine, keel } = quiet(); for (const kind of ['fire', 'breach', 'repair'] as const) trouble[kind](c, WARD);
    let job = decide(c); expect([job(brine), job(keel)]).toEqual([{ kind: 'fire', room: WARD }, { kind: 'post', room: CANNONS }]);
    trouble.repel(c, WARD); job = decide(c); expect([job(brine), job(keel)]).toEqual([{ kind: 'repel', room: WARD }, { kind: 'post', room: CANNONS }]);
  });
  it('is data: another enemy can put repairs first, or never leave the guns', () => {
    const { c, keel } = lone(); trouble.fire(c, WARD); trouble.repair(c, SAILS);
    expect(decide(c, { ...DUTY_WEIGHTS, repair: 9 })(keel)).toEqual({ kind: 'repair', room: SAILS });
    expect(decide(c, { ...DUTY_WEIGHTS, post: 9 })(keel)).toEqual({ kind: 'post', room: CANNONS });
    // Equal weights: whatever they are already doing, including standing at their post.
    expect(decide(c, { ...DUTY_WEIGHTS, fire: 1, repair: 1 })(keel)).toEqual({ kind: 'post', room: CANNONS });
    keel.job = { kind: 'repair', room: SAILS }; expect(decide(c, { ...DUTY_WEIGHTS, repair: 4 })(keel)).toEqual({ kind: 'repair', room: SAILS });
  });
});

describe('ties, and sharing the work out (#47)', () => {
  it('two fires get one defender each; one fire gets the nearest, then the lowest ID', () => {
    const { c, brine, keel, rooms } = quiet(); trouble.fire(c, PUMPS); trouble.fire(c, SAILS);
    let job = decide(c); expect([job(brine), job(keel)]).toEqual([{ kind: 'fire', room: PUMPS }, { kind: 'fire', room: SAILS }]);
    rooms[PUMPS].fire = rooms[SAILS].fire = 0; trouble.fire(c, WARD); // One step from both.
    c.enemy.crew.reverse(); job = decide(c); expect([job(brine)?.kind, job(keel)?.kind]).toEqual(['fire', 'post']);
  });
  it('one defender between two equal fires takes the nearer, then the lower room', () => {
    const { c, keel, rooms } = lone(); trouble.fire(c, SAILS); trouble.fire(c, PUMPS); expect(decide(c)(keel)?.room).toBe(PUMPS);
    rooms[SAILS].fire = 0; trouble.fire(c, WARD); expect(decide(c)(keel)?.room).toBe(WARD);
  });
  it('nobody switches between equally important jobs, however bad or near the other one gets', () => {
    const { c, keel, rooms } = lone(); trouble.fire(c, QUARTERS); ticks(c, 20); expect(keel.job).toEqual({ kind: 'fire', room: QUARTERS });
    trouble.fire(c, WARD); rooms[WARD].fire = 1; trouble.fire(c, CANNONS);
    while (rooms[QUARTERS].fire > 0) { ticks(c, 1); expect(keel.destination).toBe(QUARTERS); expect(c.elapsed).toBeLessThan(30); }
    ticks(c, 20); expect(keel.job).toEqual({ kind: 'fire', room: WARD }); // Free again, so the nearer of the two left.
  });
  it('a repair near the limit is finished, not started and dropped', () => {
    const { c, keel, rooms } = lone(); rooms[WARD].health = UPKEEP.broken - 1; ticks(c, 20); let orders = 0, last = keel.destination;
    for (let i = 0; i < 300; i++) { ticks(c, 1); if (keel.destination !== last) { orders++; last = keel.destination; } }
    expect(orders).toBe(1); expect(keel.room).toBe(CANNONS); expect(rooms[WARD].health).toBeGreaterThanOrEqual(UPKEEP.mended);
  });
  it('in any state: a pure answer, one pirate per room to deal with, and the same answer when asked again', () => {
    const rng = seeded(47), pick = (n: number) => Math.floor(rng() * n), kinds = ['fire', 'breach', 'repair', 'repel', 'post', 'rest'] as const;
    for (let i = 0; i < 2000; i++) {
      const { c } = quiet(true);
      for (const r of c.enemy.rooms) Object.assign(r, { fire: rng() < .4 ? rng() : 0, breach: rng() < .3 ? rng() : 0, water: rng() < .3 ? rng() : 0, health: 100 * rng() });
      for (const p of c.enemy.crew) { put(p, pick(6)); p.health = rng() < .3 ? 30 * rng() : 100; if (rng() < .5) p.job = { kind: kinds[pick(6)], room: pick(6) }; }
      for (const p of c.player.crew) if (rng() < .2) put(p, pick(6), 'enemy');
      const before = JSON.stringify(c), jobs = enemyJobs(c); expect(JSON.stringify(c)).toBe(before);
      expect([...jobs.keys()].sort((a, b) => a.id < b.id ? -1 : 1)).toEqual(c.enemy.crew.filter(p => p.health > 0));
      const busy = [...jobs.values()].filter(j => j.kind !== 'post' && j.kind !== 'rest').map(j => j.room); expect(new Set(busy).size).toBe(busy.length);
      for (const [p, job] of jobs) { if (job.kind === 'post') expect(job.room).toBe(postOf(p)); p.job = job; }
      expect([...enemyJobs(c)].map(([p, job]) => [p.id, job]).sort()).toEqual([...jobs].map(([p, job]) => [p.id, job]).sort());
    }
  });
});

describe('badly hurt defenders (#47)', () => {
  it('leave a fire to somebody fitter, further off, or to burn', () => {
    const { c, brine, keel } = quiet(); trouble.fire(c, QUARTERS); brine.health = 29; // Next door.
    let job = decide(c); expect(job(brine)).toEqual({ kind: 'post', room: CARGO }); expect(job(keel)).toEqual({ kind: 'fire', room: QUARTERS });
    keel.health = 0; job = decide(c); expect(job(brine)?.kind).toBe('post'); brine.health = 31; expect(decide(c)(brine)?.kind).toBe('fire');
  });
  it('still mend a room that is safe to stand in, and put out a fire they are already standing in', () => {
    const { c, keel, rooms } = lone(); keel.health = 10; trouble.repair(c, WARD); expect(decide(c)(keel)?.kind).toBe('repair');
    rooms[WARD].water = .9; expect(decide(c)(keel)?.kind).toBe('post'); trouble.fire(c, CANNONS); expect(decide(c)(keel)).toEqual({ kind: 'fire', room: CANNONS });
  });
  it('wait nearby while their own post burns, and go back once it is safe', () => {
    const { c, keel, rooms } = lone(); keel.health = 10; put(keel, WARD); trouble.fire(c, CANNONS); expect(decide(c)(keel)).toEqual({ kind: 'rest', room: WARD });
    rooms[WARD].water = .9; expect(decide(c)(keel)).toEqual({ kind: 'rest', room: SAILS });
    for (const r of rooms) r.water = .9; expect(decide(c)(keel)).toEqual({ kind: 'rest', room: WARD });
    for (const r of rooms) r.water = 0; ticks(c, 20); expect(keel.room).toBe(WARD); rooms[CANNONS].fire = 0; ticks(c, 40); expect(keel.room).toBe(CANNONS);
  });
  it('meet a boarder only when nobody fitter is free', () => {
    const { c, brine, keel } = quiet(); brine.health = 10; trouble.repel(c, CARGO); let job = decide(c);
    expect(job(keel)).toEqual({ kind: 'repel', room: CARGO }); expect(job(brine)?.kind).toBe('post');
    keel.health = 0; job = decide(c); expect(job(brine)?.kind).toBe('repel');
  });
});

describe('boarding keeps its limits (#47)', () => {
  /** Raids allowed again. */
  const raiding = (boss = false) => { const x = quiet(boss); x.c.boarding.hooks.enemy.cooldown = 0; return x; };
  it('the final defender never leaves the ship, but still works aboard it', () => {
    const { c, brine, keel } = raiding(); brine.health = 0; trouble.fire(c, SAILS);
    let away = false; for (let i = 0; i < 300; i++) { ticks(c, 1); expect(keel.shipId).toBe('enemy'); expect(keel.transit).toBeNull(); away ||= keel.room === SAILS; }
    expect(away).toBe(true); expect(keel.room).toBe(CANNONS);
  });
  it('with a raider abroad, the one left at home does the work', () => {
    const { c, brine, keel } = raiding(); ticks(c, 75); expect(brine.shipId).toBe('player'); expect(brine.job).toBeUndefined();
    trouble.fire(c, WARD); ticks(c, 20); expect(keel.job).toEqual({ kind: 'fire', room: WARD });
  });
  it('a raid waits while the raider has work to do, and nobody else is sent instead', () => {
    const { c, brine, keel, rooms } = raiding(); trouble.fire(c, QUARTERS); ticks(c, 20); expect(brine.job?.kind).toBe('fire');
    while (rooms[QUARTERS].fire > 0) { ticks(c, 1); expect([brine.transit, keel.transit]).toEqual([null, null]); }
    ticks(c, 20); expect(brine.transit).not.toBeNull(); expect(keel.transit).toBeNull();
  });
  it('one hook and one boarder at a time through whole battles, always leaving somebody aboard', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const c = createCombat(makeShip(), seed % 2 === 0, seeded(seed)); c.paused = false; c.target = seed % 6;
      while (!c.result && c.elapsed < 400) {
        const pending = new Set(c.enemy.crew.filter(p => p.transit)); step(c, .1);
        const out = c.enemy.crew.filter(p => p.health > 0 && (p.shipId === 'player' || p.transit && !p.transit.retreat)); expect(out.length).toBeLessThanOrEqual(1);
        for (const p of out) if (p.shipId === 'enemy' && !pending.has(p)) expect(c.enemy.crew.some(q => q !== p && q.health > 0 && q.shipId === 'enemy')).toBe(true);
      }
    }
  });
  it('a boarder about to leave turns back for an intruder if they are nearest, and frees the hook', () => {
    const { c, brine, keel } = quiet(); c.boarding.hooks.enemy.cooldown = 0; queueBoard(c, brine.id, CANNONS); ticks(c, 5); expect(c.boarding.hooks.enemy.active).toBe(brine.id);
    trouble.fire(c, QUARTERS); expect(enemyJobs(c).has(brine)).toBe(false); // Work does not call off a raid.
    trouble.repel(c, QUARTERS); ticks(c, 15); expect(brine).toMatchObject({ transit: null, destination: QUARTERS, job: { kind: 'repel' } }); expect(c.boarding.hooks.enemy.active).toBeNull(); expect(keel.job?.kind).toBe('post');
  });
});

describe('what an opening is worth (#47)', () => {
  /** Nell raids the Cannons with only Keel aboard, once for each tenth of a second of the decision clock. */
  function raids(keelIn: number) {
    let taken = 0;
    for (let phase = 0; phase < 20; phase++) {
      const { c, keel } = lone(), nell = c.player.crew[1]; put(nell, CARGO); put(keel, keelIn); if (keelIn !== CANNONS) keel.job = { kind: 'repair', room: keelIn };
      c.boarding.aiClock = phase / 10; queueBoard(c, nell.id, CANNONS);
      for (let i = 0; i < 120; i++) { c.enemy.rooms[SAILS].health = 55; ticks(c, 1); if (c.boarding.capture.enemy[CANNONS].captured) { taken++; break; } }
    }
    return taken;
  }
  it('a lone raider takes the guns from a defender drawn two rooms away, and never from one at their post', () => {
    expect(raids(CANNONS)).toBe(0); expect(raids(SAILS)).toBeGreaterThan(10);
  });
});

describe('determinism, pause and older states (#47)', () => {
  function play(target: number, pauses: boolean) {
    const c = createCombat(makeShip(), true, seeded(9)); c.paused = false; c.target = target;
    for (let i = 0; i < 1500; i++) {
      if (pauses && i % 10 === 5) { c.paused = true; const before = JSON.stringify(c); ticks(c, 50); stepBoarding(c, 5); expect(JSON.stringify(c)).toBe(before); c.paused = false; }
      step(c, .1);
    }
    return c;
  }
  it('the same seed and orders give the same battle, paused or not', () => {
    const a = play(PUMPS, false); expect(JSON.stringify(play(PUMPS, true))).toBe(JSON.stringify(a)); expect(JSON.stringify(play(QUARTERS, false))).not.toBe(JSON.stringify(a));
  });
  it('a battle state from before jobs existed carries on: absent means on duty, wherever they stand', () => {
    const { c, brine, keel } = quiet(); put(keel, SAILS); moveCrewById(c, brine.id, 'enemy', PUMPS); ticks(c, 5);
    expect([brine, keel].some(p => 'job' in p)).toBe(false); expect(jobOf(keel)).toEqual({ kind: 'post', room: CANNONS });
    ticks(c, 60); expect([brine.room, keel.room]).toEqual([CARGO, CANNONS]);
  });
  it('checkpoints hold no jobs, so their format is unchanged', () => {
    const run = createRun(7); (run.player.crew[0] as Pirate).job = { kind: 'fire', room: 1 }; expect(JSON.stringify(snapshotRun(run))).not.toContain('"job"');
  });
});

describe('what the captain sees (#47)', () => {
  /** Keel on the way to a fire in Ward-witch, now off the Cannons. */
  function left() { const x = lone(); trouble.fire(x.c, WARD); ticks(x.c, 33); expect(x.keel.room).toBe(WARD); x.c.paused = true; return x; }
  it('says who has left which post, and why, before the raid is ordered', () => {
    const { c, rooms, keel } = left(), ui = createCommandUI(); ui.selectedId = 'vesper'; ui.mode = 'board';
    expect(openPosts(c).map(o => [o.pirate.name, o.post])).toEqual([['Keel', CANNONS]]);
    expect(commandPrompt(c, ui).primary.text).toBe('Board with Vesper: tap an enemy room. Cannons unguarded: Keel is putting out a fire in Ward-witch.');
    expect(roomLabel(c, ui, 'enemy', CANNONS)).toBe('Board enemy Cannons with Vesper · unguarded'); expect(roomLabel(c, ui, 'enemy', SAILS)).toBe('Board enemy Sails with Vesper');
    expect(roomInfo(c, 'enemy', CANNONS)).toBe('Enemy Cannons: 100% condition · Keel has left: putting out a fire in Ward-witch.');
    expect(c.events).toContain('Enemy Keel leaves Cannons: putting out a fire in Ward-witch.');
    rooms[WARD].fire = 0; c.paused = false; ticks(c, 50); expect(keel.room).toBe(CANNONS); expect(openPosts(c)).toEqual([]);
    expect(commandPrompt(c, ui).primary.text).toBe('Board with Vesper: tap an enemy room. Cannon target stays enemy Cannons.');
  });
  it('does not call a post unguarded while somebody else stands in it', () => { const { c, brine } = left(); brine.health = 100; put(brine, CANNONS); expect(openPosts(c)).toEqual([]); });

  const KINDS = Object.keys(JOB_SYMBOL) as Job['kind'][];
  /** Paths filled or stroked by the drawing, with the place and colour of each. */
  function symbols(c: Combat, w: number, h: number) {
    const drawn: { path: string; x: number; y: number; size: number; colour: string }[] = [], noop = () => {}; let at = { x: 0, y: 0, k: 1 }; const saved: typeof at[] = [];
    vi.stubGlobal('Path2D', class { constructor(readonly d: string) {} }); vi.stubGlobal('window', { devicePixelRatio: 2 });
    const ctx: Record<string, unknown> = {
      save: () => saved.push({ ...at }), restore: () => { at = saved.pop()!; }, translate: (x: number, y: number) => { at = { ...at, x: at.x + x * at.k, y: at.y + y * at.k }; }, scale: (k: number) => { at = { ...at, k: at.k * k }; },
      measureText: (t: string) => ({ width: t.length * 6 }), createLinearGradient: () => ({ addColorStop: noop }), fillStyle: '',
    };
    const record = (path?: { d: string }) => { if (path?.d) drawn.push({ path: path.d, x: at.x, y: at.y, size: 24 * at.k, colour: String(ctx.fillStyle) }); };
    ctx.fill = record; ctx.stroke = record;
    const proxy = new Proxy(ctx, { get: (o, k) => Reflect.get(o, k) ?? noop });
    try { const boxes = drawBattle({ getBoundingClientRect: () => ({ width: w, height: h }), getContext: () => proxy } as unknown as HTMLCanvasElement, c, null, false, c.elapsed, { reducedMotion: true }); return { boxes, drawn }; }
    finally { vi.unstubAllGlobals(); }
  }
  // Battlefield sizes measured in the browser for 844x390, 667x375 and 667x320 viewports.
  it.each([[844, 160], [667, 145], [667, 117]])('draws a different shape for each job, in one colour, clear of the room name, at %ix%i', (w, h) => {
    const colours = new Set<string>(), shapes = new Set<string>();
    for (const kind of KINDS) for (const room of [CANNONS, QUARTERS]) {
      const { c, keel } = lone(); put(keel, room); keel.job = { kind, room }; const { boxes, drawn } = symbols(c, w, h), b = boxes[6 + room];
      const own = [JOB_SYMBOL[kind].fill, JOB_SYMBOL[kind].stroke].filter(Boolean), found = drawn.filter(d => own.includes(d.path)); expect(found).toHaveLength(own.length);
      for (const other of KINDS) if (other !== kind) expect(drawn.some(d => d.path === JOB_SYMBOL[other].fill || d.path === JOB_SYMBOL[other].stroke)).toBe(false);
      for (const d of found) { colours.add(d.colour); shapes.add(d.path); expect(d.size).toBeGreaterThanOrEqual(10); expect(d.x).toBeGreaterThan(b.x); expect(d.x + d.size).toBeLessThan(b.x + b.w); expect(d.y).toBeGreaterThan(b.y + 11); expect(d.y + d.size).toBeLessThan(b.y + b.h); }
    }
    expect(colours.size).toBe(1); expect(shapes.size).toBe(KINDS.flatMap(k => [JOB_SYMBOL[k].fill, JOB_SYMBOL[k].stroke].filter(Boolean)).length);
  });
  it('shows no job for anyone down, abroad or boarding', () => {
    const { c, keel } = quiet(); const shown = () => symbols(c, 844, 160).drawn.filter(d => d.path === JOB_SYMBOL.post.fill).length;
    expect(shown()).toBe(2); keel.health = 0; expect(shown()).toBe(1); Object.assign(keel, { health: 50, shipId: 'player' }); expect(shown()).toBe(1);
    put(keel, CANNONS, 'enemy'); c.boarding.hooks.enemy.cooldown = 0; queueBoard(c, keel.id, 0); expect(shown()).toBe(1);
  });
  it('has words for every job', () => { expect(new Set(KINDS.map(kind => jobText({ kind, room: 2 }))).size).toBe(KINDS.length); for (const kind of KINDS) expect(jobText({ kind, room: 2 })).toContain(ROOM_NAMES[2]); });
});
