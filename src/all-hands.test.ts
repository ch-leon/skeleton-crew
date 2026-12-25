import { describe, expect, it } from 'vitest';
import { createCombat, homeStation, makeShip, postOf, step, systemOutput, type Combat, type Pirate } from './combat';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import { passages } from './chart';
import { allHands, awayFromPost, commandPrompt, createCommandUI, makePost, postOffer, selectCrew, selectSystem, syncCommands, tapRoom, type CommandUI } from './commands';
import type { FeatureAdapters, RunState } from './contracts';
import { createPortStock } from './port';
import { commitJump, completeVisit, createRun } from './run';
import { hydrateRun, parseSave, SAVE_KEY, SAVE_VERSION, snapshotRun, validateSave, VoyageStore, type SaveData, type StorageLike } from './save';

const features: FeatureAdapters = { boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) } };
const recruits = () => createPortStock(7, 'sea-3-2').items.flatMap(i => i.recruit ? [{ ...i.recruit }] : []);
/** Five crew (Rook, Nell, Vesper, a Gunner and a Mender), no enemy AI and no gunfire. */
function five() {
  const ship = makeShip(); ship.crew.push(...recruits());
  const c = createCombat(ship, false, () => .99); c.boarding.aiEnabled = false; c.player.power.cannons = c.enemy.power.cannons = 0;
  return c;
}
const crew = (c: Combat) => c.player.crew as [Pirate, Pirate, Pirate, Pirate, Pirate];
const put = (p: Pirate, room: number) => { p.room = p.destination = room; p.travel = 0; };
const run = (c: Combat, seconds: number) => { c.paused = false; for (let i = 0; i < Math.round(seconds * 10); i++) step(c, .1); c.paused = true; };
/** Puts a living boarder in one of the player's rooms. */
const boarder = (c: Combat, room: number) => { const e = c.enemy.crew[0]; e.shipId = 'player'; put(e, room); return e; };
const order = (c: Combat, ui: CommandUI = createCommandUI()) => allHands(c, ui, features);

describe('All hands (#45)', () => {
  it('sends all five crew back with one tap: it pauses a running battle, and nobody moves until Resume', () => {
    const c = five(), ui = createCommandUI(), rooms = [5, 4, 3, 0, 1];
    crew(c).forEach((p, i) => put(p, rooms[i])); c.paused = false;
    expect(order(c, ui)).toMatchObject({ ok: true, kind: 'ordered' });
    expect(c.paused).toBe(true);
    expect(crew(c).map(p => p.destination)).toEqual([0, 3, 1, 5, 5]);
    for (let i = 0; i < 50; i++) step(c, .1);
    expect(crew(c).map(p => p.room)).toEqual(rooms); expect(crew(c).every(p => p.travel > 0)).toBe(true);
    const names = crew(c).map(p => p.name);
    expect(ui.feedback!.text).toBe(`All hands: ${names.slice(0, 4).join(', ')} and ${names[4]} to their posts on Resume.`);
    run(c, 6);
    expect(crew(c).map(p => p.room)).toEqual([0, 3, 1, 5, 5]);
    expect(systemOutput(c, c.player, 'ward').specialist?.name).toBe('Vesper');
  });

  it('gives the same orders as tapping each room by hand', () => {
    const byHand = five(), byTap = five(), ui = createCommandUI();
    for (const c of [byHand, byTap]) { put(crew(c)[0], 4); put(crew(c)[1], 2); }
    order(byTap);
    for (const [id, room] of [['rook', 0], ['nell', 3]] as const) { selectCrew(byHand, ui, id); tapRoom(byHand, ui, 'player', room, features); }
    expect(byTap.player.crew).toEqual(byHand.player.crew);
    run(byHand, 5); run(byTap, 5); expect(byTap.player).toEqual(byHand.player);
  });

  it('clears the selection and any aim or board mode, so the next room tap is not a surprise order', () => {
    const c = five(), ui = createCommandUI(); put(crew(c)[0], 4);
    selectCrew(c, ui, 'nell'); order(c, ui); expect(ui).toMatchObject({ selectedId: null, mode: 'inspect' });
    selectSystem(c, ui, 'cannons'); expect(ui.mode).toBe('aim'); order(c, ui); expect(ui.mode).toBe('inspect');
  });

  describe('who stays, and why', () => {
    it('never pulls a pirate away from a boarder, and names them', () => {
      const c = five(), ui = createCommandUI(), [rook, nell] = crew(c);
      put(rook, 4); put(nell, 4); put(crew(c)[2], 5); boarder(c, 4);
      const before = structuredClone([rook, nell]);
      expect(order(c, ui).message).toBe('All hands: Vesper to their post on Resume. Staying: Rook is fighting in Cargo hold, Nell is fighting in Cargo hold.');
      expect([rook, nell]).toEqual(before);
      run(c, 1); expect([rook.room, nell.room]).toEqual([4, 4]);
      // Phones show one line: the answer leads the boarding alert while paused, and Resume gives the line back.
      expect(commandPrompt(c, ui).primary.text).toMatch(/Rook is fighting/); expect(commandPrompt(c, ui).secondary).toMatch(/^⚠/);
      c.paused = false; expect(commandPrompt(c, ui).primary.tone).toBe('danger');
    });
    it('names a pirate fighting at their own post, and leaves them there', () => {
      const c = five(); put(crew(c)[1], 4); boarder(c, 0);
      expect(order(c).message).toBe('All hands: Nell to their post on Resume. Staying: Rook is fighting in Cannons.');
      expect(crew(c)[0]).toMatchObject({ room: 0, destination: 0, travel: 0 });
    });
    it('a downed boarder holds nobody back', () => {
      const c = five(); put(crew(c)[0], 4); boarder(c, 4).health = 0;
      expect(order(c).message).toBe('All hands: Rook to their post on Resume.');
    });

    it.each([
      ['queued', 0], ['staging', .1], ['attachment', 2],
    ] as const)('keeps a boarding order that is %s', (phase, seconds) => {
      const c = five(), [rook, , vesper] = crew(c); put(vesper, 5); put(rook, 4);
      expect(queueBoard(c, 'vesper', 2).ok).toBe(true); if (seconds) run(c, seconds);
      expect(vesper.transit!.phase).toBe(phase);
      const pirate = structuredClone(vesper), hook = structuredClone(c.boarding.hooks.player);
      expect(order(c).message).toBe('All hands: Rook to their post on Resume. Staying: Vesper has boarding orders.');
      expect(vesper).toEqual(pirate); expect(c.boarding.hooks.player).toEqual(hook);
      run(c, 10); expect(vesper).toMatchObject({ shipId: 'enemy', room: 2 });
    });
    it('leaves a pirate who is crossing, then aboard, then retreating', () => {
      const c = five(), [rook, , vesper] = crew(c); c.enemy.crew = []; put(rook, 4); put(vesper, 4);
      queueBoard(c, 'vesper', 2); run(c, 3); expect(vesper.transit!.phase).toBe('crossing');
      let before = structuredClone(vesper);
      expect(order(c).message).toMatch(/Staying: Vesper is crossing\.$/); expect(vesper).toEqual(before);
      run(c, 4); expect(vesper.shipId).toBe('enemy'); before = structuredClone(vesper);
      put(rook, 4); expect(order(c).message).toMatch(/Staying: Vesper is aboard the enemy\.$/); expect(vesper).toEqual(before);
      queueRetreat(c, 'vesper'); before = structuredClone(vesper);
      put(rook, 4); expect(order(c).message).toMatch(/Staying: Vesper is aboard the enemy\.$/); expect(vesper).toEqual(before);
      run(c, 9); expect(vesper).toMatchObject({ shipId: 'player', room: 4 });
      expect(order(c).message).toBe('All hands: Vesper to their post on Resume.');
    });
    it('leaves an incapacitated pirate', () => {
      const c = five(); put(crew(c)[0], 4); put(crew(c)[1], 4); crew(c)[1].health = 0;
      expect(order(c).message).toBe('All hands: Rook to their post on Resume. Staying: Nell is down.');
      expect(crew(c)[1]).toMatchObject({ room: 4, destination: 4, travel: 0 });
    });
    it('gives every reason at once with five crew', () => {
      const c = five(), [rook, nell, vesper, gunner, mender] = crew(c);
      vesper.shipId = 'enemy'; put(vesper, 2); put(gunner, 4); put(rook, 5); put(nell, 2); put(mender, 1);
      queueBoard(c, gunner.id, 3); boarder(c, 2); mender.health = 0;
      expect(order(c).message).toBe(`All hands: Rook to their post on Resume. Staying: Nell is fighting in Sails, Vesper is aboard the enemy, ${gunner.name} has boarding orders, ${mender.name} is down.`);
    });
    it('says so when nobody can be sent', () => {
      const c = five(); put(crew(c)[0], 4); boarder(c, 4);
      expect(order(c)).toMatchObject({ ok: false, kind: 'info', message: 'All hands: Nobody else to send. Staying: Rook is fighting in Cargo hold.' });
    });
    it('is refused once the battle is over', () => {
      const c = five(); put(crew(c)[0], 4); c.result = 'win';
      expect(awayFromPost(c)).toEqual([]); expect(order(c)).toMatchObject({ ok: false, message: 'The battle is over.' });
      expect(crew(c)[0].destination).toBe(4);
    });
  });

  it('repeat taps change nothing, before or during the walk', () => {
    const c = five(), ui = createCommandUI(); put(crew(c)[0], 5); put(crew(c)[1], 2);
    order(c, ui); const first = structuredClone(c.player.crew);
    order(c, ui); order(c, ui); expect(c.player.crew).toEqual(first);
    run(c, 1); const walking = structuredClone(c.player.crew); expect(walking[0].travel).toBeGreaterThan(0);
    expect(walking[0].travel).toBeLessThan(first[0].travel);
    order(c, ui); expect(c.player.crew).toEqual(walking);
  });
  it('redirects a pirate walking somewhere else', () => {
    const c = five(); moveCrewById(c, 'rook', 'player', 5); run(c, .5); expect(awayFromPost(c).map(p => p.id)).toEqual(['rook']);
    order(c); expect(crew(c)[0].destination).toBe(0);
  });

  describe('when the button shows', () => {
    const away = (c: Combat) => awayFromPost(c).map(p => p.name);
    it('is hidden in a calm fight and while everyone is at or walking to their post', () => {
      const c = five(); expect(away(c)).toEqual([]);
      moveCrewById(c, 'rook', 'player', 4); expect(away(c)).toEqual(['Rook']);
      order(c); expect(away(c)).toEqual([]); run(c, 4); expect(away(c)).toEqual([]);
    });
    it('stays for a fighter off their post, but not for someone abroad, boarding or down', () => {
      const c = five(), [rook, nell, vesper, gunner] = crew(c);
      put(rook, 4); boarder(c, 4); put(nell, 5); nell.health = 0; vesper.shipId = 'enemy'; put(vesper, 5); put(gunner, 2); queueBoard(c, gunner.id, 1);
      expect(away(c)).toEqual(['Rook']);
      rook.health = 0; expect(away(c)).toEqual([]);
    });
  });
});

describe('custom posts (#45)', () => {
  const give = (c: Combat, id: string, room: number) => { const ui = createCommandUI(); put(c.player.crew.find(p => p.id === id)!, room); selectCrew(c, ui, id); return makePost(c, ui); };

  it('defaults to the home station; a recruit can own a room and All hands sends them there', () => {
    const c = five(), gunner = crew(c)[3];
    expect(crew(c).map(postOf)).toEqual(crew(c).map(homeStation));
    expect(give(c, gunner.id, 2)).toMatchObject({ ok: true, message: `Sails is now ${gunner.name}'s post for this voyage. All hands and new battles send them there.` });
    expect(postOf(gunner)).toBe(2); expect(awayFromPost(c)).toEqual([]);
    moveCrewById(c, gunner.id, 'player', 5); run(c, 4); order(c); run(c, 4);
    expect(gunner.room).toBe(2);
  });
  it('uses where a walking pirate is going, and issues no order itself', () => {
    const c = five(), ui = createCommandUI(); moveCrewById(c, 'nell', 'player', 5); run(c, .5);
    const before = structuredClone(crew(c)[1]); selectCrew(c, ui, 'nell');
    expect(postOffer(c, crew(c)[1])).toBe(5); makePost(c, ui);
    expect(crew(c)[1]).toEqual({ ...before, post: 5 });
  });
  it('choosing the home station again restores the default', () => {
    const c = five(); give(c, 'rook', 4); expect(crew(c)[0].post).toBe(4);
    give(c, 'rook', 0); expect('post' in crew(c)[0]).toBe(false); expect(postOf(crew(c)[0])).toBe(0);
  });
  it('two pirates may share a post', () => {
    const c = five(); give(c, 'nell', 0); expect(crew(c).filter(p => postOf(p) === 0)).toHaveLength(2);
  });
  it('is refused with a reason when there is no room to give', () => {
    const c = five(), ui = createCommandUI(), [rook, nell, vesper] = crew(c);
    expect(makePost(c, ui).message).toBe('Select a pirate first.');
    selectCrew(c, ui, 'rook'); expect(makePost(c, ui)).toMatchObject({ ok: false, message: "Cannons is already Rook's post." });
    selectCrew(c, ui, 'nell'); queueBoard(c, 'nell', 2); expect(makePost(c, ui).ok).toBe(false); expect(nell.transit).not.toBeNull();
    selectCrew(c, ui, 'vesper'); vesper.shipId = 'enemy'; put(vesper, 4); expect(makePost(c, ui).message).toMatch(/must be aboard the Wayward/);
    put(rook, 4); ui.selectedId = 'rook'; rook.health = 0; expect(makePost(c, ui).ok).toBe(false);
    expect(crew(c).some(p => 'post' in p)).toBe(false);
  });
  it('the confirmation stays on screen until the next action', () => {
    const c = five(), ui = createCommandUI(); put(crew(c)[3], 2); selectCrew(c, ui, crew(c)[3].id); makePost(c, ui); syncCommands(c, ui);
    expect(commandPrompt(c, ui).primary.text).toMatch(/^Sails is now/);
  });
  it('opens the next battle at the post, and without one the opening is exactly as before', () => {
    const c = five(); give(c, crew(c)[3].id, 2); run(c, 1);
    const next = createCombat(c.player, true, () => .99);
    expect(next.player.crew.map(p => p.room)).toEqual([0, 3, 1, 2, 5]);
    expect(createRun(9).player.crew.every(p => !('post' in p))).toBe(true); // A new voyage starts afresh.
  });
});

describe('custom posts in the checkpoint (#45)', () => {
  class MemoryStorage implements StorageLike { data = new Map<string, string>(); getItem(k: string) { return this.data.get(k) ?? null; } setItem(k: string, v: string) { this.data.set(k, v); } removeItem(k: string) { this.data.delete(k); } }
  const load = (store: VoyageStore) => { const r = store.load(); if (r.status !== 'ok') throw new Error(JSON.stringify(r)); return hydrateRun(r.data); };
  /** A five-pirate voyage sitting in its first battle. */
  function inBattle(): RunState {
    const run = createRun(7); run.player.crew.push(...recruits());
    commitJump(run, passages(run.chart, run.currentNode)[0].to);
    completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 });
    commitJump(run, passages(run.chart, run.currentNode)[0].to); expect(run.screen).toBe('battle');
    return run;
  }

  it('a post given mid-battle survives Continue, without saving anything else about the fight', () => {
    const store = new VoyageStore(() => storage), storage = new MemoryStorage(), run = inBattle();
    store.checkpoint(run); const opening = JSON.parse(storage.getItem(SAVE_KEY)!) as SaveData;
    const c = createCombat(run.player), gunner = run.player.crew[3], ui = createCommandUI();
    put(gunner, 2); run.player.hull = 12; run.player.crew[0].health = 30; selectCrew(c, ui, gunner.id); makePost(c, ui);
    expect(store.updatePosts(run.player.crew)).toBe(true);
    const saved = JSON.parse(storage.getItem(SAVE_KEY)!) as SaveData;
    opening.ship.crew[3].post = 2; expect(saved).toEqual(opening);
    const restored = load(new VoyageStore(() => storage));
    expect(createCombat(restored.player).player.crew.map(p => p.room)).toEqual([0, 3, 1, 2, 5]);
    // Back to the default: the field leaves the save again.
    put(gunner, 5); makePost(c, ui); store.updatePosts(run.player.crew);
    expect(storage.getItem(SAVE_KEY)).not.toContain('"post"');
  });
  it('lasts through later checkpoints', () => {
    const run = inBattle(); run.player.crew[3].post = 1; run.player.crew[4].post = 0;
    const again = hydrateRun(validateSave(JSON.parse(JSON.stringify(snapshotRun(run)))) as SaveData);
    expect(again.player.crew.map(p => p.post)).toEqual([undefined, undefined, undefined, 1, 0]);
    expect(snapshotRun(again)).toEqual(snapshotRun(run));
  });
  it('has nothing to update before the first checkpoint', () => { expect(new VoyageStore(() => new MemoryStorage()).updatePosts([])).toBe(false); });

  it('older saves load with default posts, and a voyage without custom posts writes the same save as before', () => {
    const raw = JSON.stringify(snapshotRun(inBattle())); expect(raw).not.toContain('"post"');
    const old = JSON.parse(raw) as Partial<SaveData>; delete old.memory; delete old.mutiny; expect(old.version).toBe(SAVE_VERSION);
    const result = parseSave(JSON.stringify(old)); if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    const restored = hydrateRun(result.data);
    expect(restored.player.crew.map(postOf)).toEqual([0, 3, 1, 5, 5]); expect(restored.player.crew.some(p => 'post' in p)).toBe(false);
  });
  it.each([[6], [-1], [1.5], ['2'], [null]])('rejects a tampered post: %s', post => {
    const data = snapshotRun(inBattle())!; (data.ship.crew[3] as { post: unknown }).post = post;
    expect(validateSave(JSON.parse(JSON.stringify(data)))).toBe('bad pirate');
  });
});
