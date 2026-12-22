import { describe, expect, it } from 'vitest';
import { createCombat, step, type Combat } from './combat';
import { nodeAt, passages } from './chart';
import { commitJump, completeVisit, createRun, encounters, previewJump } from './run';
import type { RunState } from './contracts';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding } from './boarding';
import {
  bribeCost, CAPTAIN, checkMutiny, createLedger, crewRisk, LOYALTY, LOYALTY_DELTA, MEMORY_LIMIT, MUTINY, mutinyOptions, mutinyRoll,
  observeBattle, pirateRisk, quellOdds, rallyOdds, recordBattle, recordOf, remember, resolveMutiny, riskWarning, tiesOf, type MutinyChoiceId,
} from './crew-memory';

const features = { boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) } };
/** A run parked on the chart after its first arrival, ready for memories and mutinies. */
function onChart(seed = 7): RunState {
  const run = createRun(seed);
  expect(commitJump(run, passages(run.chart, run.currentNode)[0].to).ok).toBe(true);
  expect(completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 1 })).toBe(true);
  return run;
}
function miserable(run: RunState, ids = run.player.crew.map(p => p.id)) {
  for (const id of ids) { recordOf(run, id)!.loyalty = 15; run.player.crew.find(p => p.id === id)!.morale = 20; }
}
const ids = (run: RunState) => run.player.crew.map(p => p.id);

describe('crew memories and loyalty', () => {
  it('starts every pirate with a record, default loyalty and a distinct mark', () => {
    const run = createRun(1);
    expect(run.memory.crew.map(r => [r.id, r.loyalty, r.mark])).toEqual([['rook', LOYALTY.original, 'triangle'], ['nell', LOYALTY.original, 'circle'], ['vesper', LOYALTY.original, 'diamond']]);
    expect(crewRisk(run).level).toBe('steady'); expect(riskWarning(run)).toBeNull();
  });

  it('records a memory once per arrival and shifts loyalty by the documented amount, within 0–100', () => {
    const run = createRun(1);
    expect(remember(run, 'rook', 'burned')).toBe(true);
    expect(remember(run, 'rook', 'burned')).toBe(false);
    expect(recordOf(run, 'rook')!.loyalty).toBe(LOYALTY.original + LOYALTY_DELTA.burned);
    remember(run, 'nell', 'paid'); expect(recordOf(run, 'nell')!.loyalty).toBe(LOYALTY.original + LOYALTY_DELTA.paid);
    for (let a = 1; a <= 20; a++) { run.arrival = a; remember(run, 'vesper', 'downed'); }
    expect(recordOf(run, 'vesper')!.loyalty).toBe(0);
    expect(recordOf(run, 'vesper')!.memories).toHaveLength(MEMORY_LIMIT);
    expect(remember(run, 'nobody', 'victory')).toBe(false);
  });

  it('encounters: cursed gold is remembered as unpaid, a harsh passage as harsh, respect as heartening', () => {
    const run = createRun(7); const to = passages(run.chart, run.currentNode)[0].to; commitJump(run, to);
    const enc = encounters[nodeAt(run.chart, to)!.encounterId!];
    const cursed = enc.choices.findIndex(c => c.morale < 0);
    completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: cursed });
    const kind = enc.choices[cursed].gold > 0 ? 'unpaid' : 'harsh';
    for (const r of run.memory.crew) expect(r.memories.map(m => m.kind)).toContain(kind);
    const kind2 = createRun(7); commitJump(kind2, to);
    const kind2Choice = enc.choices.findIndex(c => c.morale > 0);
    completeVisit(kind2, kind2.activeVisit!.id, { kind: 'encounter', choice: kind2Choice });
    for (const r of kind2.memory.crew) expect(r.memories.map(m => m.kind)).toContain(enc.choices[kind2Choice].hull < 0 ? 'harsh' : 'heartened');
  });

  it('a ghost armada contact is a harsh memory for every pirate', () => {
    const run = createRun(7); run.fogFront = 0;
    const to = passages(run.chart, run.currentNode)[0].to;
    expect(previewJump(run, to)).toMatchObject({ ok: true, damage: 30, fatal: false });
    commitJump(run, to);
    for (const r of run.memory.crew) expect(r.memories.map(m => m.kind)).toEqual(['harsh']);
  });

  it('battle ledger: burning, downed, boarding and side-by-side fighting become memories and a bond', () => {
    const run = onChart(); const c = createCombat(run.player, false, () => .99);
    const ledger = createLedger(c);
    const [rook, nell, vesper] = c.player.crew;
    // Rook and Nell hold Cargo hold together against a boarder for 3s while Quarters burns around Vesper.
    rook.room = nell.room = 4; vesper.room = 5; c.player.rooms[5].fire = .8;
    const boarder = c.enemy.crew[0]; boarder.shipId = 'player'; boarder.room = 4;
    for (let i = 0; i < 30; i++) observeBattle(ledger, c, .1);
    vesper.health = 0; observeBattle(ledger, c, .1);
    expect(ledger.burn.get('vesper')).toBeGreaterThanOrEqual(3);
    expect(ledger.together.get('nell|rook')).toBeGreaterThanOrEqual(2);
    expect(ledger.downed.has('vesper')).toBe(true);
    c.player.hull = c.player.maxHull * .5; ledger.startHull = c.player.maxHull;
    recordBattle(run, c, ledger);
    const kinds = (id: string) => recordOf(run, id)!.memories.map(m => m.kind);
    expect(kinds('vesper')).toEqual(expect.arrayContaining(['burned', 'downed', 'beaten', 'victory', 'rescued']));
    expect(kinds('rook')).toEqual(expect.arrayContaining(['victory', 'beaten', 'side-by-side']));
    expect(tiesOf(run, 'rook')).toEqual([expect.objectContaining({ kind: 'bond', with: 'nell', label: 'Bond: Nell' })]);
    expect(tiesOf(run, 'nell')).toEqual([expect.objectContaining({ kind: 'bond', with: 'rook' })]);
  });

  it('a won battle through completeVisit records victory before the recovery heals the crew', () => {
    const run = createRun(7);
    commitJump(run, passages(run.chart, run.currentNode)[0].to); completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 });
    commitJump(run, passages(run.chart, run.currentNode)[0].to); expect(run.screen).toBe('battle');
    const c = createCombat(run.player); run.player.crew[2].health = 30; c.result = 'win';
    expect(completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }, features)).toBe(true);
    expect(recordOf(run, 'vesper')!.memories.map(m => m.kind)).toEqual(expect.arrayContaining(['victory', 'healed']));
    expect(run.player.crew[2].health).toBe(100);
  });

  it('three recent hardships form a readable grudge against the captain', () => {
    const run = createRun(1);
    for (const [a, kind] of [[1, 'burned'], [2, 'downed']] as const) { run.arrival = a; remember(run, 'rook', kind); }
    expect(tiesOf(run, 'rook')).toEqual([]);
    run.arrival = 3; remember(run, 'rook', 'harsh');
    expect(tiesOf(run, 'rook')).toEqual([expect.objectContaining({ kind: 'grudge', with: CAPTAIN, icon: '⚔', label: 'Grudge: Captain', reason: 'suffered a harsh passage' })]);
  });
});

describe('mutiny risk', () => {
  it('risk rises with low loyalty and low morale, a captain grudge adds and a bond tempers', () => {
    const run = createRun(1), rook = run.player.crew[0];
    const base = pirateRisk(run, rook);
    rook.morale = 20; const low = pirateRisk(run, rook); expect(low).toBeGreaterThan(base);
    recordOf(run, 'rook')!.loyalty = 20; expect(pirateRisk(run, rook)).toBeGreaterThan(low);
    const before = pirateRisk(run, rook);
    for (const kind of ['burned', 'downed', 'beaten'] as const) { run.arrival++; remember(run, 'rook', kind); }
    recordOf(run, 'rook')!.loyalty = 20;
    expect(pirateRisk(run, rook)).toBe(Math.min(100, before + 12));
    run.arrival++; remember(run, 'rook', 'side-by-side', 'nell'); recordOf(run, 'rook')!.loyalty = 20;
    expect(pirateRisk(run, rook)).toBe(Math.min(100, before + 12 - 5));
  });

  it('warns visibly before a mutiny: uneasy first, then mutinous', () => {
    const run = createRun(1), rook = run.player.crew[0];
    rook.morale = 35; recordOf(run, 'rook')!.loyalty = 40;
    expect(riskWarning(run)).toEqual({ level: 'uneasy', text: '! Crew uneasy: Rook muttering' });
    rook.morale = 15;
    expect(riskWarning(run)).toEqual({ level: 'mutinous', text: '⚠ Mutiny risk: Rook near revolt' });
  });
});

describe('mutiny events', () => {
  it('a lone discontented pirate refuses; the event blocks sailing until answered and fires once per arrival', () => {
    const run = onChart(); miserable(run, ['rook']);
    const event = checkMutiny(run)!;
    expect(event).toMatchObject({ kind: 'refusal', ringleader: 'rook', mutineers: ['rook'], id: `${run.seed}:${run.arrival}:mutiny` });
    expect(checkMutiny(run)).toBeNull();
    const to = passages(run.chart, run.currentNode)[0].to;
    expect(previewJump(run, to)).toEqual({ ok: false, reason: 'Answer the crew first: a mutiny is brewing.' });
    expect(mutinyOptions(run).map(o => o.id)).toEqual(['pay', 'rest', 'stand-firm']);
    expect(resolveMutiny(run, 'stale-id', 'pay')).toEqual({ ok: false, reason: 'No mutiny to answer' });
    expect(resolveMutiny(run, event.id, 'bribe')).toEqual({ ok: false, reason: 'Not an answer to this mutiny' });
    const gold = run.gold;
    expect(resolveMutiny(run, event.id, 'pay')).toMatchObject({ ok: true, success: true });
    expect(run.gold).toBe(gold - MUTINY.payShare);
    expect(recordOf(run, 'rook')!.memories.at(-1)!.kind).toBe('paid');
    expect(previewJump(run, to).ok).toBe(true);
    expect(checkMutiny(run)).toBeNull(); // same arrival, and a quiet spell follows
  });

  it('paying needs the gold; resting costs a fog step; standing firm hardens the ringleader', () => {
    const run = onChart(); miserable(run, ['rook']); run.gold = 3;
    const event = checkMutiny(run)!;
    expect(mutinyOptions(run).find(o => o.id === 'pay')).toMatchObject({ available: false, reason: `Need ${MUTINY.payShare - 3} more gold` });
    expect(resolveMutiny(run, event.id, 'pay')).toEqual({ ok: false, reason: `Need ${MUTINY.payShare - 3} more gold` });
    const fog = run.fogFront, morale = run.player.crew.map(p => p.morale);
    expect(resolveMutiny(run, event.id, 'rest')).toMatchObject({ ok: true });
    expect(run.fogFront).toBe(fog + 1);
    run.player.crew.forEach((p, i) => expect(p.morale).toBe(Math.min(100, morale[i] + MUTINY.restMorale)));

    const late = onChart(); miserable(late, ['rook']); late.fogFront = MUTINY.restFogLimit; const e3 = checkMutiny(late)!;
    expect(resolveMutiny(late, e3.id, 'rest')).toEqual({ ok: false, reason: 'The ghost armada is too close to rest' });

    const firm = onChart(); miserable(firm, ['rook']); const e2 = checkMutiny(firm)!, before = firm.player.crew[0].morale;
    expect(resolveMutiny(firm, e2.id, 'stand-firm')).toMatchObject({ ok: true, success: false });
    expect(firm.player.crew[0].morale).toBe(before - MUTINY.firmMorale);
    expect(recordOf(firm, 'rook')!.memories.at(-1)).toMatchObject({ kind: 'harsh', with: CAPTAIN });
  });

  it('several mutineers make a showdown: bribe, rally or quell, each with consequences', () => {
    const run = onChart(); miserable(run, ['rook', 'nell']);
    const event = checkMutiny(run)!;
    expect(event.kind).toBe('showdown'); expect(event.mutineers.sort()).toEqual(['nell', 'rook']);
    expect(mutinyOptions(run).map(o => o.id)).toEqual(['bribe', 'rally', 'quell']);
    run.gold = 100;
    expect(resolveMutiny(run, event.id, 'bribe')).toMatchObject({ ok: true, success: true });
    expect(run.gold).toBe(100 - bribeCost(event));
    // The loyal pirate resents the reward: a readable grudge against the ringleader.
    expect(tiesOf(run, 'vesper')).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'grudge', with: event.ringleader })]));
  });

  it('rally and quell outcomes come from a seed fixed to the event, so a reload cannot re-roll them', () => {
    for (const choice of ['rally', 'quell'] as MutinyChoiceId[]) {
      const outcomes = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        const a = onChart(seed); miserable(a, ['rook', 'nell']); const e = checkMutiny(a)!;
        const b = structuredClone(a);
        const ra = resolveMutiny(a, e.id, choice), rb = resolveMutiny(b, e.id, choice);
        expect(ra).toEqual(rb); expect(a.player.crew).toEqual(b.player.crew); expect(a.gold).toBe(b.gold);
        if (ra.ok) outcomes.add(String(ra.success));
        expect(mutinyRoll(a, e, choice)).toBe(mutinyRoll(b, e, choice));
      }
      expect(outcomes).toEqual(new Set(['true', 'false'])); // both outcomes are reachable
    }
  });

  it('a failed rally or brawl costs the ringleader (desertion with a share of gold); a won quell leaves irons and a grudge', () => {
    let failed: RunState | null = null, won: RunState | null = null;
    for (let seed = 1; seed <= 60 && (!failed || !won); seed++) {
      const run = onChart(seed); miserable(run, ['rook', 'nell']); run.gold = 50; const e = checkMutiny(run)!;
      const result = resolveMutiny(run, e.id, 'quell');
      if (result.ok && !result.success && !failed) { failed = run; expect(result.deserted).toMatch(/deserted/); expect(run.player.crew.map(p => p.id)).not.toContain(e.ringleader); expect(run.gold).toBe(50 - Math.floor(50 * MUTINY.desertShare)); expect(run.memory.crew.map(r => r.id)).not.toContain(e.ringleader); }
      if (result.ok && result.success && !won) { won = run; for (const id of e.mutineers) { expect(tiesOf(run, id)).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'grudge', with: CAPTAIN })])); expect(run.player.crew.find(p => p.id === id)!.health).toBe(100 - MUTINY.quellHealth); } }
    }
    expect(failed).not.toBeNull(); expect(won).not.toBeNull();
  });

  it('odds are bounded, quell needs loyal hands, and a lone pirate never deserts the last berth', () => {
    const run = onChart(); miserable(run);
    const e = checkMutiny(run)!; expect(e.kind).toBe('showdown');
    expect(quellOdds(run, e)).toBe(0);
    expect(mutinyOptions(run).find(o => o.id === 'quell')).toMatchObject({ available: false, reason: 'No loyal hands to stand with you' });
    const r = rallyOdds(run, e); expect(r).toBeGreaterThanOrEqual(.1); expect(r).toBeLessThanOrEqual(.9);
    const solo = onChart(3); solo.player.crew = [solo.player.crew[0]]; miserable(solo);
    for (let i = 0; i < 6; i++) remember(solo, 'rook', (['burned', 'downed', 'beaten'] as const)[i % 3]);
    const se = checkMutiny(solo)!;
    const result = resolveMutiny(solo, se.id, 'rally');
    expect(result.ok && result.deserted).toBeFalsy(); expect(solo.player.crew).toHaveLength(1);
  });

  it('never fires off the chart, mid-visit or after the voyage ends', () => {
    const run = createRun(7); miserable(run); run.arrival = 1;
    commitJump(run, passages(run.chart, run.currentNode)[0].to); miserable(run);
    expect(run.screen).toBe('encounter'); expect(checkMutiny(run)).toBeNull();
    const ended = onChart(); miserable(ended); ended.terminalOutcome = 'lose'; expect(checkMutiny(ended)).toBeNull();
  });

  it('rules-only play (as in the balance benchmark) never raises a mutiny on its own', () => {
    const run = createRun(11); miserable(run);
    for (let i = 0; i < 3; i++) {
      commitJump(run, passages(run.chart, run.currentNode)[0].to);
      if (run.screen === 'encounter') completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 });
      else if (run.screen === 'battle') { const c: Combat = createCombat(run.player); c.result = 'win'; completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }, features); }
      else completeVisit(run, run.activeVisit!.id, { kind: 'port' });
      expect(run.mutiny.pending).toBeNull();
    }
    expect(ids(run)).toEqual(['rook', 'nell', 'vesper']);
  });

  it('mutiny risk stays steady through an ordinary simulated battle', () => {
    const run = onChart(); const c = createCombat(run.player, false, () => .5); const ledger = createLedger(c);
    c.paused = false; for (let i = 0; i < 300 && !c.result; i++) { step(c, .1); observeBattle(ledger, c, .1); }
    expect(crewRisk(run).level).toBe('steady');
  });
});
