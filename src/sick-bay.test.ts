import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOARDING, cancelBoard, finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding, type ShipId } from './boarding';
import { formatSickBay, POLICIES, runFight, runSickBay, SICK_BAY_POLICIES } from './benchmark';
import { createCombat, healingRate, makeShip, REST_RATE, seeded, SICK_BAY, sickBayStop, step, type Combat, type Pirate } from './combat';
import { commandPrompt, createCommandUI, pirateStatus, roomInfo, roomLabel, selectCrew, tapRoom } from './commands';
import type { FeatureAdapters } from './contracts';
import { commitJump, createRun } from './run';
import { passages } from './chart';
import { HEAL_SYMBOL, JOB_SYMBOL } from './identity';
import { healingText, sickBayAdvice } from './readouts';
import { drawBattle, roomTab } from './render';
import { hydrateRun, parseSave, snapshotRun } from './save';
import { playerThreats, threatBadge, threatText } from './threats';

const [CANNONS, WARD, SAILS, PUMPS, CARGO, QUARTERS] = [0, 1, 2, 3, 4, 5];
const features: FeatureAdapters = { boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) } };
const put = (p: Pirate, room: number, ship: ShipId = p.shipId) => { p.shipId = ship; p.room = p.destination = room; p.travel = 0; delete p.route; };
const ticks = (c: Combat, n: number) => { for (let i = 0; i < n; i++) step(c, .1); };
/** A quiet battle with Rook at 40 health in Quarters: no gunfire, pumps or enemy decisions, everyone else at their post. */
function resting(health = 40) {
  const c = createCombat(makeShip(), false, () => .99); c.boarding.aiEnabled = false; c.paused = false; c.elapsed = 1;
  c.player.power = { cannons: 0, ward: 0, sails: 0, pumps: 0 }; c.enemy.power.cannons = 0;
  const [rook, nell, vesper] = c.player.crew, [brine, keel] = c.enemy.crew; put(rook, QUARTERS); rook.health = health;
  return { c, rook, nell, vesper, brine, keel, quarters: c.player.rooms[QUARTERS] };
}
/** Health gained over one second. */
const gain = (c: Combat, p: Pirate) => { const before = p.health; ticks(c, 10); return p.health - before; };

describe('healing in Quarters (#50)', () => {
  it('heals a hurt pirate at rest 3 a second, less than one attacker deals, and stops at full health', () => {
    const { c, rook } = resting(); expect(gain(c, rook)).toBeCloseTo(3);
    expect(SICK_BAY.rate).toBeLessThan(BOARDING.melee); expect(BOARDING.melee * .6).toBeGreaterThanOrEqual(SICK_BAY.rate); // Even a demoralised attacker.
    rook.health = 99.9; ticks(c, 5); expect(rook.health).toBe(100); expect(healingRate(c, rook)).toBe(0);
  });
  it('works nowhere else: other rooms keep the old slow recovery', () => {
    for (const room of [CANNONS, WARD, SAILS, PUMPS, CARGO]) { const { c, rook } = resting(); put(rook, room); expect(gain(c, rook)).toBeCloseTo(REST_RATE); }
  });
  it('fire stops it, down to the last ember; the pirate puts the fire out, then heals', () => {
    const { c, rook, quarters } = resting(); quarters.fire = .4; expect(sickBayStop(c)).toBe('fire');
    const before = rook.health; ticks(c, 10); expect(rook.health).toBeLessThan(before);
    quarters.fire = .03; expect(healingRate(c, rook)).toBe(0);
    ticks(c, 10); expect(quarters.fire).toBe(0); expect(sickBayStop(c)).toBeNull(); expect(gain(c, rook)).toBeCloseTo(3);
  });
  it('deep water stops it and puddles do not', () => {
    const { c, rook, quarters } = resting(); quarters.water = .4; expect(gain(c, rook)).toBeCloseTo(3);
    quarters.water = .41; expect(sickBayStop(c)).toBe('flooded'); expect(gain(c, rook)).toBeCloseTo(REST_RATE);
    quarters.water = .8; expect(gain(c, rook)).toBeCloseTo(-.3);
  });
  it('capture stops it until the room is won back', () => {
    const { c, rook, brine } = resting(); put(rook, SAILS); put(brine, QUARTERS, 'player'); ticks(c, 31);
    expect(c.boarding.capture.player[QUARTERS].captured).toBe(true); expect(sickBayStop(c)).toBe('captured');
    // The flag alone is enough, even with no boarder in the way.
    const flagged = resting(); flagged.c.boarding.capture.player[QUARTERS].captured = true; expect(healingRate(flagged.c, flagged.rook)).toBe(0);
    brine.health = 0; put(rook, QUARTERS); ticks(c, 1); expect(sickBayStop(c)).toBeNull(); expect(gain(c, rook)).toBeCloseTo(3);
  });
  it('a boarder stops it for everyone in the room, and the tick that kills them heals nobody', () => {
    const { c, rook, nell, brine } = resting(); put(nell, QUARTERS); nell.health = 50; put(brine, QUARTERS, 'player');
    ticks(c, 10); expect(rook.health + nell.health).toBeCloseTo(85); // One attacker, 5 a second, nothing healed.
    brine.health = .1; const sum = rook.health + nell.health; ticks(c, 1); expect(brine.health).toBe(0); expect(rook.health + nell.health).toBeCloseTo(sum - .5);
    expect(gain(c, rook)).toBeCloseTo(3);
  });
  it('a boarder only walking through stops it while they are there', () => {
    const { c, rook, keel } = resting(); put(keel, QUARTERS, 'player'); moveCrewById(c, keel.id, 'player', CARGO); expect(healingRate(c, rook)).toBe(0);
    ticks(c, 13); expect(keel.room).toBe(CARGO); expect(healingRate(c, rook)).toBe(3);
  });
  it('walkers do not heal; someone waiting there for the hook does', () => {
    const { c, rook } = resting(); moveCrewById(c, rook.id, 'player', SAILS); expect(healingRate(c, rook)).toBe(0); expect(gain(c, rook)).toBeCloseTo(REST_RATE);
    cancelBoard(c, rook.id); put(rook, QUARTERS); queueBoard(c, rook.id, CANNONS); c.boarding.hooks.player.cooldown = 5; expect(rook.transit?.phase).toBe('queued');
    expect(gain(c, rook)).toBeCloseTo(3);
  });
  it('freezes on pause', () => {
    const { c } = resting(); c.paused = true; const before = JSON.stringify(c); ticks(c, 100); expect(JSON.stringify(c)).toBe(before);
  });
  it('never revives an incapacitated pirate', () => {
    const { c, rook } = resting(0); expect(healingRate(c, rook)).toBe(0); ticks(c, 100); expect(rook.health).toBe(0);
  });
  it('low morale slows it to 60%, like all their work', () => {
    const { c, rook } = resting(); rook.morale = 34; expect(gain(c, rook)).toBeCloseTo(1.8); rook.morale = 35; expect(gain(c, rook)).toBeCloseTo(3);
  });
  it('a full room of five all heal at the full rate', () => {
    const { c } = resting(); c.player.crew.push(...['ash', 'wren'].map((id): Pirate => ({ ...structuredClone(c.player.crew[1]), id, name: id, trait: 'None' })));
    for (const p of c.player.crew) { put(p, QUARTERS); p.health = 20; }
    ticks(c, 10); for (const p of c.player.crew) expect(p.health).toBeCloseTo(23);
  });
  it('helps only the captain’s crew aboard their own ship', () => {
    const { c, rook, brine, keel } = resting(); c.enemy.crew = [brine, keel]; put(brine, QUARTERS); brine.health = 40; expect(gain(c, brine)).toBeCloseTo(REST_RATE);
    put(brine, CARGO); put(rook, QUARTERS, 'enemy'); expect(healingRate(c, rook)).toBe(0); expect(gain(c, rook)).toBeCloseTo(REST_RATE);
  });
  it('is the same battle for the same seed and orders', () => {
    const play = () => { const c = createCombat(makeShip(), true, seeded(5)); c.paused = false; ticks(c, 300); moveCrewById(c, 'rook', 'player', QUARTERS); ticks(c, 900); return JSON.stringify(c); };
    expect(play()).toBe(play());
  });
});

describe('saves (#50)', () => {
  it('add nothing to the format: an older checkpoint with a hurt pirate posted to Quarters loads, opens there and heals', () => {
    const run = createRun(3); commitJump(run, passages(run.chart, run.currentNode)[0].to); const data = JSON.parse(JSON.stringify(snapshotRun(run)));
    expect(JSON.stringify(data)).not.toMatch(/heal(ing|Rate)/); data.ship.crew[0].health = 30; data.ship.crew[0].post = QUARTERS; delete data.memory; delete data.mutiny;
    const loaded = parseSave(JSON.stringify(data)); expect(loaded.status).toBe('ok'); if (loaded.status !== 'ok') return;
    const c = createCombat(hydrateRun(loaded.data).player, false, () => .99); c.boarding.aiEnabled = false; c.paused = false; const rook = c.player.crew[0];
    expect(rook).toMatchObject({ room: QUARTERS, health: 30 }); expect(gain(c, rook)).toBeCloseTo(3);
  });
});

describe('what the captain reads (#50)', () => {
  const paused = (health?: number) => { const x = resting(health), ui = createCommandUI(); x.c.paused = true; return { ...x, ui, prompt: () => commandPrompt(x.c, ui) }; };
  it('explains the room, what stops it, and that the enemy has no such thing', () => {
    const { c, quarters } = paused();
    expect(roomInfo(c, 'player', QUARTERS)).toBe('Your Quarters: 100% condition · Rook. Hurt crew standing here heal +3/s. Fighting, fire, deep water or capture stops it.');
    expect(roomInfo(c, 'enemy', QUARTERS)).toBe('Enemy Quarters: 100% condition. Enemy crew do not heal here.');
    quarters.fire = .3; expect(roomInfo(c, 'player', QUARTERS)).toContain('Nobody heals here while it is on fire.');
    expect(roomInfo(c, 'player', CARGO)).not.toMatch(/heal/);
  });
  it('says that capturing it stops healing', () => {
    const { c, brine, rook } = paused(); put(rook, CANNONS); put(brine, QUARTERS, 'player'); c.paused = false; ticks(c, 31);
    const threat = playerThreats(c)[0]; expect(threatText(threat)).toContain('Quarters captured: your crew cannot heal there.'); expect(threatBadge(threat)).toBe('CAPTURED · HEALING OFF');
  });
  it('shows the rate the simulation applies, or why there is none', () => {
    const { c, rook, brine, quarters, ui } = paused(43); selectCrew(c, ui, 'rook');
    expect(commandPrompt(c, ui).primary.text).toBe('Rook in Quarters, healing +3/s, full in 19s → tap a room to move them.');
    expect(tapRoom(c, ui, 'player', QUARTERS, features).message).toBe('Rook is already in Quarters, healing +3/s, full in 19s.');
    expect(roomLabel(c, ui, 'player', QUARTERS)).toBe('Your Quarters (Rook is here) · Rook healing');
    rook.morale = 20; expect(healingText(c, rook)).toBe('healing +1.8/s, full in 32s'); quarters.water = .5; expect(healingText(c, rook)).toBe('not healing: the room is flooded');
    quarters.water = 0; put(brine, QUARTERS, 'player'); expect(healingText(c, rook)).toBe('not healing while fighting'); rook.health = 100; expect(healingText(c, rook)).toBeNull();
  });
  it('suggests Quarters for a badly hurt pirate when they are selected, and never sends them', () => {
    const { c, rook, ui, prompt } = paused(29); put(rook, CANNONS); selectCrew(c, ui, 'rook');
    expect(prompt().primary).toEqual({ text: 'Rook is badly hurt (29 health) → tap Quarters to heal them, +3/s.', tone: 'info' });
    expect(roomLabel(c, ui, 'player', QUARTERS)).toBe('Move Rook to Quarters · hurt crew heal here');
    c.paused = false; ticks(c, 50); expect(rook).toMatchObject({ room: CANNONS, destination: CANNONS, travel: 0 }); c.paused = true;
    expect(tapRoom(c, ui, 'player', QUARTERS, features).kind).toBe('ordered'); expect(rook.destination).toBe(QUARTERS); expect(prompt().primary.text).toMatch(/^Rook moving to Quarters/);
  });
  it('suggests nothing at 30 health, down, abroad, on the way or with a boarding order', () => {
    const { c, rook } = paused(30); put(rook, CANNONS); expect(sickBayAdvice(c, rook)).toBeNull(); rook.health = 29; expect(sickBayAdvice(c, rook)?.able).toBe(true);
    moveCrewById(c, 'rook', 'player', SAILS); expect(sickBayAdvice(c, rook)).toBeNull(); put(rook, CANNONS, 'enemy'); expect(sickBayAdvice(c, rook)).toBeNull();
    put(rook, CANNONS, 'player'); queueBoard(c, 'rook', 0); expect(sickBayAdvice(c, rook)).toBeNull(); cancelBoard(c, 'rook'); rook.health = 0; expect(sickBayAdvice(c, rook)).toBeNull();
  });
  it('leads over the boarder who hurt them while paused, warns what leaving costs, and gives way on Resume', () => {
    const { c, rook, vesper, brine, ui, prompt } = paused(20); put(rook, CANNONS); put(brine, CANNONS, 'player'); selectCrew(c, ui, 'rook');
    expect(prompt().primary.text).toBe('Rook is badly hurt (20 health) → tap Quarters to heal them, +3/s. That leaves Cannons undefended.'); expect(prompt().secondary).toMatch(/^⚠ Brine is fighting/);
    put(vesper, CANNONS); expect(prompt().primary.text).not.toMatch(/undefended/); c.paused = false; expect(prompt().primary.text).toMatch(/^⚠ Brine is fighting/);
    // An answer to a tap, and choosing a room to board, are not talked over.
    c.paused = true; tapRoom(c, ui, 'enemy', CANNONS, features); expect(prompt().primary.text).toMatch(/^⚠ Brine/); ui.feedback = null; ui.mode = 'board'; expect(prompt().primary.text).toMatch(/^⚠ Brine/);
  });
  it('does not send them to a room that cannot heal, and leaves the alert in front', () => {
    const { c, rook, quarters, brine, ui, prompt } = paused(20); put(rook, CANNONS); quarters.fire = .5; ui.selectedId = 'rook'; ui.mode = 'move';
    expect(prompt().primary.text).toBe('Rook is badly hurt (20 health) in Cannons, but Quarters cannot heal them while it is on fire.'); expect(pirateStatus(c, rook, 'move')).toBe(prompt().primary.text);
    put(brine, WARD, 'player'); expect(prompt().primary.text).toMatch(/^⚠ Brine/); expect(roomLabel(c, ui, 'player', QUARTERS)).toBe('Move Rook to Quarters');
  });
});

describe('what the captain sees (#50)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  /** Heal symbols and words drawn, at their place on the canvas. */
  function picture(c: Combat, w: number, h: number, selected: string | null = null) {
    const drawn: { x: number; y: number; size: number }[] = [], labels: { text: string; y: number }[] = [], noop = () => {}; let at = { x: 0, y: 0, k: 1 }; const saved: typeof at[] = [];
    vi.stubGlobal('Path2D', class { constructor(readonly d: string) {} }); vi.stubGlobal('window', { devicePixelRatio: 2 });
    const ctx: Record<string, unknown> = {
      save: () => saved.push({ ...at }), restore: () => { at = saved.pop()!; }, translate: (x: number, y: number) => { at = { ...at, x: at.x + x * at.k, y: at.y + y * at.k }; }, scale: (k: number) => { at = { ...at, k: at.k * k }; },
      measureText: (t: string) => ({ width: t.length * 6 }), createLinearGradient: () => ({ addColorStop: noop }), fillText: (text: string, _: number, y: number) => labels.push({ text, y }),
      fill: (path?: { d: string }) => { if (path?.d === HEAL_SYMBOL.fill) drawn.push({ x: at.x, y: at.y, size: 24 * at.k }); },
    };
    const proxy = new Proxy(ctx, { get: (o, k) => Reflect.get(o, k) ?? noop });
    const boxes = drawBattle({ getBoundingClientRect: () => ({ width: w, height: h }), getContext: () => proxy } as unknown as HTMLCanvasElement, c, selected, false, c.elapsed, { reducedMotion: true, marks: new Map([['rook', 'triangle']]) });
    return { drawn, labels, room: boxes[QUARTERS], h };
  }
  // Battlefield sizes measured in the browser for 844x390, 667x375 and 667x320 viewports.
  const SIZES = [[844, 160], [667, 145], [667, 117]] as const;
  it.each(SIZES)('a cross on the pirate and a labelled tab under the room, inside the battlefield, at %ix%i', (w, h) => {
    const { c, nell } = resting(), { drawn, labels, room } = picture(c, w, h), tab = roomTab(room, 60);
    expect(labels.filter(l => l.text.startsWith('HEALING')).map(l => l.text)).toEqual(['HEALING']); expect(drawn).toHaveLength(2); expect(tab.y + tab.h).toBeLessThanOrEqual(h);
    const inside = drawn.filter(d => d.y < room.y + room.h); expect(inside).toHaveLength(1); expect(inside[0].size).toBeGreaterThanOrEqual(10); expect(inside[0].y).toBeGreaterThan(room.y + 11);
    put(nell, QUARTERS); nell.health = 60; expect(picture(c, w, h).labels.map(l => l.text)).toContain('HEALING ×2');
  });
  it.each(SIZES)('leaves the tab to an aimed broadside and still marks the room, at %ix%i', (w, h) => {
    const { c, vesper } = resting(); c.incoming = QUARTERS; c.enemy.power.cannons = 2; c.enemy.charge = .9; const { drawn, labels, room } = picture(c, w, h);
    expect(labels.some(l => /^BRACED/.test(l.text))).toBe(true); expect(labels.some(l => /^HEALING/.test(l.text))).toBe(false); expect(drawn).toHaveLength(2); for (const d of drawn) expect(d.y + d.size).toBeLessThan(room.y + room.h);
    moveCrewById(c, vesper.id, 'player', QUARTERS); expect(picture(c, w, h, 'vesper').drawn).toHaveLength(1); // Vesper's arrival time has the space; Rook still shows it.
  });
  it('shows nothing once healing stops, for any reason', () => {
    const none = (change: (x: ReturnType<typeof resting>) => void) => { const x = resting(); change(x); const { drawn, labels } = picture(x.c, 667, 117); expect(drawn).toEqual([]); expect(labels.some(l => /HEALING ?×?\d?$/.test(l.text))).toBe(false); };
    none(x => { x.quarters.fire = .3; }); none(x => { x.quarters.water = .6; }); none(x => { put(x.brine, QUARTERS, 'player'); }); none(x => { x.rook.health = 100; }); none(x => { x.rook.health = 0; }); none(x => { put(x.rook, CARGO); });
  });
  it('is a shape of its own', () => { expect(Object.values(JOB_SYMBOL).flatMap(s => [s.fill, s.stroke])).not.toContain(HEAL_SYMBOL.fill); });
});

describe('sick bay comparison (#50)', () => {
  const rows = runSickBay([1, 2]), [stations, hiding, powered, rest] = rows;
  it('stays out of the voyage policies', () => {
    expect(rows.map(r => r.policy)).toEqual(['original-stations', 'all-quarters', 'all-quarters-power', 'rest-hurt']);
    for (const id of ['all-quarters', 'all-quarters-power', 'rest-hurt']) expect(POLICIES.some(p => p.id === id)).toBe(false); expect(SICK_BAY_POLICIES[0]).toBe(POLICIES.find(p => p.id === 'original-stations'));
    expect(formatSickBay(rows)).toMatch(/^SICK BAY COMPARISON \(its own policies, not part of the tables above\)/);
  });
  it('holding everyone in Quarters loses every voyage and every fight, even with the best power', () => {
    for (const r of [hiding, powered]) { expect(r.wins).toBe(0); expect(r.losses).toBe(2); expect([r.raider.losses, r.boss.losses]).toEqual([2, 2]); }
  });
  it('resting the badly hurt wins, spares them, and costs time', () => {
    expect(rest.wins).toBe(2); expect(rest.raider.wins + rest.boss.wins).toBe(4); expect(rest.raider.healed).toBeGreaterThan(50); expect(stations.raider.healed).toBe(0);
    expect(rest.raider.lowest).toBeGreaterThan(stations.raider.lowest); expect(rest.raider.seconds).toBeGreaterThan(stations.raider.seconds);
  });
  it('turns a lost fight into a win when the gunner starts it hurt', () => {
    const fight = (policy: number, seed: number) => { const ship = makeShip(); ship.crew[0].health = 70; return runFight(createCombat(ship, true, seeded(seed)), SICK_BAY_POLICIES[policy], seed, 'boss').result; };
    for (const seed of [1, 2]) { expect(fight(0, seed)).toBe('lose'); expect(fight(3, seed)).toBe('win'); }
  });
  it('is repeatable', () => { expect(runSickBay([1], SICK_BAY_POLICIES.slice(3))).toEqual(runSickBay([1], SICK_BAY_POLICIES.slice(3))); });
});
