import { describe, expect, it } from 'vitest';
import { createCombat, makeShip, seeded, step, type Combat } from './combat';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import type { FeatureAdapters } from './contracts';
import { chooseBoard, chooseCancel, chooseRetreat, commandPrompt, createCommandUI, roomLabel, selectCrew, selectSystem, syncCommands, tapRoom, type CommandUI } from './commands';
import { firstVisibleHook, hookTipText, playerThreats, threatBadge, threatText } from './threats';

const features: FeatureAdapters = { boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) } };
const run = (c: Combat, seconds: number, ui?: CommandUI) => { c.paused = false; for (let i = 0; i < Math.round(seconds * 10); i++) { step(c, .1); if (ui) syncCommands(c, ui); } c.paused = true; };
function quiet() { const c = createCombat(makeShip(), false, () => .99); c.boarding.aiEnabled = false; c.player.power.cannons = c.enemy.power.cannons = 0; return c; }
const prompt = (c: Combat, ui: CommandUI) => { const p = commandPrompt(c, ui); return `${p.primary.text} | ${p.secondary}`; };

describe('one command path for battlefield taps (#17)', () => {
  it('uses the visible walker for inspection and keeps the empty origin unselectable', () => {
    const c = quiet(), ui = createCommandUI();
    moveCrewById(c, 'rook', 'player', 5);
    run(c, 2.3);
    expect(roomLabel(c, ui, 'player', 0, null)).toContain('information');
    expect(tapRoom(c, ui, 'player', 0, features, null).kind).toBe('info');
    expect(roomLabel(c, ui, 'player', 2, 'rook')).toContain('Select Rook');
    expect(tapRoom(c, ui, 'player', 2, features, 'rook').kind).toBe('selected');
    expect(ui.selectedId).toBe('rook');
    expect(tapRoom(c, ui, 'player', 1, features, 'vesper').kind).toBe('ordered');
    expect(c.player.crew[0].destination).toBe(1);
  });

  it('a running tap only pauses: no order, no target change, no selection', () => {
    const c = quiet(), ui = createCommandUI(); c.paused = false; c.target = 2;
    const before = JSON.stringify(c.player.crew);
    expect(tapRoom(c, ui, 'enemy', 4, features)).toMatchObject({ ok: true, kind: 'paused' });
    expect(c.paused).toBe(true); expect(c.target).toBe(2); expect(ui.selectedId).toBeNull();
    expect(JSON.stringify(c.player.crew)).toBe(before);
    selectSystem(c, ui, 'cannons'); c.paused = false;
    expect(tapRoom(c, ui, 'enemy', 4, features).kind).toBe('paused'); expect(c.target).toBe(2);
  });

  it('only an explicit aim order changes the repeated target', () => {
    const c = quiet(), ui = createCommandUI();
    for (const [ship, room] of [['enemy', 3], ['player', 1], ['enemy', 5]] as const) tapRoom(c, ui, ship, room, features);
    expect(c.target).toBe(0);
    selectCrew(c, ui, 'nell'); chooseBoard(c, ui); tapRoom(c, ui, 'enemy', 4, features);
    expect(c.target).toBe(0);
    selectSystem(c, ui, 'cannons'); expect(ui.mode).toBe('aim');
    expect(tapRoom(c, ui, 'player', 2, features).ok).toBe(false); expect(c.target).toBe(0);
    expect(tapRoom(c, ui, 'enemy', 2, features)).toMatchObject({ ok: true, kind: 'aimed' });
    expect(c.target).toBe(2); expect(ui.mode).toBe('inspect');
    expect(prompt(c, ui)).toContain('Target: enemy Sails');
  });

  it('aim, send Nell elsewhere, board, move abroad, retreat: the target and prompt stay truthful', () => {
    const c = quiet(), ui = createCommandUI(); c.enemy.crew = [];
    selectSystem(c, ui, 'cannons'); tapRoom(c, ui, 'enemy', 1, features); expect(c.target).toBe(1);
    // Select Nell by tapping her room, then send her to Quarters.
    expect(tapRoom(c, ui, 'player', 3, features).kind).toBe('selected'); expect(ui.selectedId).toBe('nell');
    expect(tapRoom(c, ui, 'player', 5, features).kind).toBe('ordered');
    expect(prompt(c, ui)).toMatch(/Nell moving to Quarters/);
    run(c, 3, ui); expect(prompt(c, ui)).toMatch(/Nell in Quarters → tap one of your rooms/);
    expect(chooseBoard(c, ui).ok).toBe(true); expect(prompt(c, ui)).toMatch(/Board with Nell: tap an enemy room\. Cannon target stays enemy Ward-witch/);
    expect(tapRoom(c, ui, 'enemy', 2, features).kind).toBe('ordered'); expect(c.target).toBe(1);
    expect(ui.mode).toBe('move'); expect(prompt(c, ui)).toMatch(/Nell: boarding enemy Sails queued/);
    run(c, .1, ui); expect(prompt(c, ui)).toMatch(/heading to Cargo hold to board enemy Sails/);
    run(c, 2.4, ui); expect(prompt(c, ui)).toMatch(/hook attaching to enemy Sails/);
    run(c, 2, ui); expect(prompt(c, ui)).toMatch(/crossing to enemy Sails · lands in/);
    expect(tapRoom(c, ui, 'enemy', 0, features)).toMatchObject({ ok: false, kind: 'rejected' });
    expect(prompt(c, ui)).toMatch(/mid-crossing/);
    run(c, 3, ui);
    // Landing clears the stale board prompt: the next action is moving abroad or retreating.
    expect(prompt(c, ui)).toMatch(/^Nell aboard the enemy in Sails → tap an enemy room to move, or Retreat/);
    expect(tapRoom(c, ui, 'player', 0, features).ok).toBe(false); expect(prompt(c, ui)).toMatch(/Use Retreat/);
    expect(tapRoom(c, ui, 'enemy', 0, features).kind).toBe('ordered'); expect(c.target).toBe(1);
    expect(prompt(c, ui)).toMatch(/moving to enemy Cannons/);
    run(c, 3, ui); expect(prompt(c, ui)).toMatch(/aboard the enemy in Cannons/);
    expect(chooseRetreat(c, ui, features).ok).toBe(true); expect(ui.mode).toBe('move');
    expect(prompt(c, ui)).toMatch(/retreat queued/);
    run(c, 9, ui);
    const nell = c.player.crew.find(p => p.id === 'nell')!;
    expect(nell).toMatchObject({ shipId: 'player', room: 4, transit: null });
    // Never "Retreat queued" once she is home.
    expect(prompt(c, ui)).toMatch(/^Nell in Cargo hold → tap one of your rooms/); expect(prompt(c, ui)).not.toMatch(/retreat/i);
    expect(chooseRetreat(c, ui, features)).toMatchObject({ ok: false, message: "Can't retreat: Nell is already home." });
    expect(c.target).toBe(1);
  });

  it('cancelling a queued board and incapacitation clear stale prompts', () => {
    const c = quiet(), ui = createCommandUI();
    selectCrew(c, ui, 'vesper'); chooseBoard(c, ui); tapRoom(c, ui, 'enemy', 5, features);
    expect(prompt(c, ui)).toMatch(/boarding enemy Quarters queued/);
    expect(chooseCancel(c, ui)).toMatchObject({ ok: true }); expect(prompt(c, ui)).toMatch(/^Order cancelled\. Vesper stays in your Ward-witch\. \| Vesper in Ward-witch/);
    expect(chooseCancel(c, ui).ok).toBe(false);
    tapRoom(c, ui, 'player', 2, features); expect(prompt(c, ui)).toMatch(/^Vesper moving to Sails/);
    c.player.crew.find(p => p.id === 'vesper')!.health = 0; syncCommands(c, ui);
    expect(ui.selectedId).toBeNull(); expect(prompt(c, ui)).toMatch(/^Vesper is incapacitated; their orders were cleared/);
    expect(selectCrew(c, ui, 'vesper')).toMatchObject({ ok: false, message: "Vesper is incapacitated and can't take orders." });
  });

  it('failed orders show a readable reason', () => {
    const c = quiet(), ui = createCommandUI(); c.boarding.hooks.player.cooldown = 7.2;
    selectCrew(c, ui, 'rook');
    expect(chooseBoard(c, ui).message).toBe("Can't board: Hook cooling down: ready in 8s.");
    expect(chooseRetreat(c, ui, features).message).toBe("Can't retreat: Rook is already home.");
    expect(tapRoom(c, ui, 'enemy', 2, features).message).toMatch(/Rook must Board first/);
    c.boarding.hooks.player.cooldown = 0; c.result = 'win';
    expect(tapRoom(c, ui, 'player', 2, features).message).toBe('The battle is over.');
  });

  it('system explanations stay until the next deliberate action or a new alert', () => {
    const c = createCombat(makeShip(), false, seeded(5)), ui = createCommandUI();
    selectSystem(c, ui, 'pumps');
    expect(prompt(c, ui)).toMatch(/^Bilge pumps: drain 3\.5%\/s in every room/);
    for (let i = 0; i < 30; i++) { syncCommands(c, ui); expect(commandPrompt(c, ui).primary.text).toMatch(/^Bilge pumps/); }
    selectCrew(c, ui, 'rook'); expect(prompt(c, ui)).not.toMatch(/Bilge/);
    selectSystem(c, ui, 'sails'); expect(prompt(c, ui)).toMatch(/^Sails: 5% dodge\. Each power adds 5%/);
    // The real AI launches a hook: the new alert displaces the explanation.
    c.paused = false;
    for (let i = 0; i < 100 && !playerThreats(c).length; i++) { step(c, .1); syncCommands(c, ui); }
    expect(playerThreats(c).length).toBeGreaterThan(0); expect(ui.feedback).toBeNull();
    expect(commandPrompt(c, ui).primary.tone).toBe('danger');
  });

  it('crowded rooms: tapping the selected pirate’s room cycles through everyone there', () => {
    const c = quiet(), ui = createCommandUI();
    for (const p of c.player.crew) p.room = p.destination = 5;
    expect(tapRoom(c, ui, 'player', 5, features).kind).toBe('selected'); expect(ui.selectedId).toBe('rook');
    expect(roomLabel(c, ui, 'player', 5)).toBe('Select next pirate in Quarters');
    tapRoom(c, ui, 'player', 5, features); expect(ui.selectedId).toBe('nell');
    tapRoom(c, ui, 'player', 5, features); expect(ui.selectedId).toBe('vesper');
    tapRoom(c, ui, 'player', 5, features); expect(ui.selectedId).toBe('rook');
  });

  it('room labels describe the available action on each ship', () => {
    const c = quiet(), ui = createCommandUI(); c.enemy.crew = [];
    expect(roomLabel(c, ui, 'player', 0)).toBe('Select Rook in Cannons');
    expect(roomLabel(c, ui, 'player', 4)).toBe('Your Cargo hold (information)');
    expect(roomLabel(c, ui, 'enemy', 0)).toBe('Enemy Cannons (information)');
    selectSystem(c, ui, 'cannons'); expect(roomLabel(c, ui, 'enemy', 3)).toBe('Aim cannons at enemy Bilge pumps');
    expect(roomLabel(c, ui, 'player', 3)).toBe('Your Bilge pumps (information)');
    selectCrew(c, ui, 'nell'); expect(roomLabel(c, ui, 'player', 0)).toBe('Move Nell to Cannons');
    expect(roomLabel(c, ui, 'enemy', 0)).toBe('Enemy Cannons (information; use Board)');
    chooseBoard(c, ui); expect(roomLabel(c, ui, 'enemy', 0)).toBe('Board enemy Cannons with Nell');
    c.paused = false; expect(roomLabel(c, ui, 'enemy', 0)).toBe('Pause battle (Enemy Cannons)');
    const nell = c.player.crew[1]; nell.shipId = 'enemy'; nell.room = nell.destination = 2; c.paused = true; syncCommands(c, ui);
    expect(roomLabel(c, ui, 'enemy', 0)).toBe('Move Nell to enemy Cannons');
    expect(roomLabel(c, ui, 'player', 0)).toBe('Your Cannons (information; use Retreat)');
  });
});

describe('visible boarding threats with the real enemy AI (#14)', () => {
  it('reports attachment, crossing, contest, capture and recovery with the threatened room', () => {
    const c = createCombat(makeShip(), false, seeded(11)); c.player.power.cannons = 0;
    // Leave Cannons empty so the real AI's first hook can capture it.
    c.player.crew[0].room = c.player.crew[0].destination = 5;
    const seen = new Map<string, string>(); c.paused = false;
    for (let i = 0; i < 400; i++) {
      step(c, .1);
      const t = playerThreats(c)[0];
      if (t && !seen.has(t.kind)) seen.set(t.kind, threatText(t));
      if (seen.has('captured')) break;
    }
    expect([...seen.keys()]).toEqual(expect.arrayContaining(['hook', 'crossing', 'capturing', 'captured']));
    expect(seen.get('hook')).toMatch(/hook on your Cannons · boarder lands in \d\.\ds/);
    expect(seen.get('captured')).toBe('⚠ Cannons captured: cannons stop charging. Send crew to defeat Brine; control returns when no boarder remains.');
    expect(threatBadge(playerThreats(c)[0])).toBe('CAPTURED · CANNONS OFF');
    // Recovery: send Rook and Nell back; they contest, defeat the boarder and control returns.
    for (const id of ['rook', 'nell']) moveCrewById(c, id, 'player', 0);
    let contested = false;
    for (let i = 0; i < 600 && c.boarding.capture.player[0].captured; i++) {
      step(c, .1); if (playerThreats(c).some(t => t.room === 0 && t.kind === 'captured') && c.player.crew.some(p => p.room === 0 && p.travel === 0)) contested = true;
    }
    expect(contested).toBe(true);
    expect(c.boarding.capture.player[0].captured).toBe(false);
    expect(playerThreats(c).some(t => t.room === 0 && (t.kind === 'captured' || t.kind === 'capturing'))).toBe(false);
  });

  it('a cancelled first hook never becomes a visible threat (quiet opening)', () => {
    const c = createCombat(makeShip(), false, seeded(2));
    // Only one enemy at home: the AI never launches, and a manual queue for a lone defender is released.
    c.enemy.crew = c.enemy.crew.slice(0, 1); c.enemy.crew[0].room = 4;
    expect(queueBoard(c, c.enemy.crew[0].id, 0).ok).toBe(true);
    c.paused = false;
    for (let i = 0; i < 100; i++) { step(c, .1); expect(firstVisibleHook(c)).toBeNull(); }
    expect(c.enemy.crew[0].transit).toBeNull();
  });

  it('the hook tip names the room and an example response from the nearest free pirate', () => {
    const c = createCombat(makeShip(), false, seeded(11)); c.paused = false;
    let hook = null;
    for (let i = 0; i < 200 && !hook; i++) { step(c, .1); hook = firstVisibleHook(c); }
    expect(hook).not.toBeNull();
    const tip = hookTipText(c, hook!);
    expect(tip.title).toBe('Boarders! A hook is on your Cannons.');
    expect(tip.body).toMatch(/captures a room in 3s and its system stops \(cannons stop charging\)/);
    expect(tip.example).toBe('Rook is already in Cannons: keep them there.');
    c.player.crew[0].destination = 5;
    c.player.crew[0].travel = 1;
    expect(hookTipText(c, hook!).example).toBe('Try: select Rook, then tap your Cannons.');
    c.player.crew[0].travel = 0;
    c.player.crew[0].room = 5;
    expect(hookTipText(c, hook!).example).toBe('Try: select Nell, then tap your Cannons.');
  });
});
