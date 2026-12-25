import { describe, expect, it } from 'vitest';
import { createCombat, type Pirate, type Trait } from './combat';
import { generateChart, passages, type EncounterId } from './chart';
import type { RunState } from './contracts';
import { checkMutiny, recordOf, remember, resolveMutiny, tiesOf } from './crew-memory';
import { encounterAnswers, encounters, unlockFor, type Choice, type Requirement } from './encounters';
import { createPortStock, purchase } from './port';
import { commitJump, completeVisit, createRun, initializePort } from './run';
import { hydrateRun, parseSave, SAVE_LIMITS, snapshotRun } from './save';

const BELL: EncounterId = 'drowned-bell', WIDOW: EncounterId = 'widows-passage';
const indexOf = (id: EncounterId, test: (r: Requirement) => boolean) => encounters[id].choices.findIndex(c => c.requires && test(c.requires));
const WITCH = indexOf(BELL, r => r.kind === 'trait' && r.trait === 'Witch-touched'), GUNNER = indexOf(BELL, r => r.kind === 'trait' && r.trait === 'Gunner');
const BOND = indexOf(BELL, r => r.kind === 'bond'), MENDER = indexOf(WIDOW, r => r.kind === 'trait' && r.trait === 'Mender'), KNOT = indexOf(WIDOW, r => r.kind === 'item');

/** Sails a fresh voyage to a first stop with the wanted encounter. */
function facing(id: EncounterId, prepare: (run: RunState) => void = () => {}, skip = 0): RunState {
  for (let seed = 0; ; seed++) {
    const run = createRun(seed), to = passages(run.chart, run.currentNode).find(e => run.chart.nodes.find(n => n.id === e.to)!.encounterId === id)?.to;
    if (!to || skip-- > 0) continue;
    prepare(run); expect(commitJump(run, to).ok).toBe(true); return run;
  }
}
/** Drops an existing voyage at a node, as if it had just arrived. */
function moor(run: RunState, nodeId: string) {
  const node = run.chart.nodes.find(n => n.id === nodeId)!;
  run.arrival = node.depth; run.currentNode = nodeId; run.screen = 'encounter';
  run.activeVisit = { id: `${run.seed}:${run.arrival}:${nodeId}`, nodeId };
}
const keep = (...ids: string[]) => (run: RunState) => { run.player.crew = run.player.crew.filter(p => ids.includes(p.id)); };
const bond = (run: RunState, a: string, b: string) => { remember(run, a, 'side-by-side', b); remember(run, b, 'side-by-side', a); };
const special = (run: RunState) => encounterAnswers(run).find(a => a.unlock);
const answer = (run: RunState, choice: number) => completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice });
const reload = (run: RunState) => {
  const result = parseSave(JSON.stringify(snapshotRun(run)));
  if (result.status !== 'ok') throw new Error(JSON.stringify(result));
  return hydrateRun(result.data);
};
const pirate = (run: RunState, id: string) => run.player.crew.find(p => p.id === id)!;
const recruit = (seed: number, trait: 'Gunner' | 'Mender') => ({ ...createPortStock(seed, 'sea-3-1').items.find(i => i.recruit?.trait === trait)!.recruit! });
/** The rules must refuse this choice and leave the voyage untouched. */
function refused(run: RunState, choice: number) {
  const before = structuredClone(run);
  expect(answer(run, choice)).toBe(false); expect(run).toEqual(before);
}

describe('encounter catalog (#48)', () => {
  const entries = Object.entries(encounters) as [EncounterId, (typeof encounters)[EncounterId]][];
  it('lists two ordinary choices first, one of them free, then special answers for every trait, an item and a bond', () => {
    for (const [, e] of entries) {
      expect(e.choices.findIndex(c => c.requires)).toBe(2);
      expect(e.choices.slice(2).every(c => c.requires)).toBe(true);
      expect(e.choices.slice(0, 2).some(c => c.gold >= 0)).toBe(true);
    }
    const needs = entries.flatMap(([, e]) => e.choices.flatMap(c => c.requires ? [c.requires.kind === 'trait' ? c.requires.trait : c.requires.kind] : []));
    expect(needs.sort()).toEqual(['Gunner', 'Mender', 'Witch-touched', 'bond', 'item']);
  });
  it('special answers trade differently: none matches or beats an ordinary choice on every count, nor loses on every count', () => {
    const counts = (c: Choice) => [c.gold, c.hull, c.morale, -(c.toll ?? 0)];
    const covers = (a: Choice, b: Choice) => counts(a).every((n, i) => n >= counts(b)[i]);
    for (const [, e] of entries) for (const s of e.choices.slice(2)) for (const o of e.choices.slice(0, 2)) {
      expect(covers(s, o), `${s.title} beats ${o.title}`).toBe(false);
      expect(covers(o, s), `${o.title} beats ${s.title}`).toBe(false);
    }
  });
  it('every special answer has a real price', () => {
    for (const [, e] of entries) for (const s of e.choices.slice(2)) expect(s.hull < 0 || s.morale < 0 || s.gold < 0 || !!s.toll).toBe(true);
  });
});

describe('requirements', () => {
  it.each([
    ['Witch-touched', BELL, 'vesper', WITCH, '◇ Vesper can help'],
    ['Gunner', BELL, 'rook', GUNNER, '✹ Rook can help'],
    ['Mender', WIDOW, 'nell', MENDER, '✚ Nell can help'],
  ] as const)('trait %s: offered with the pirate named when aboard, hidden and refused when not', (_, id, who, index, reason) => {
    const met = facing(id, keep(who));
    expect(encounterAnswers(met).map(a => a.index)).toEqual([0, 1, index]);
    expect(special(met)!.unlock!.reason).toBe(reason);
    expect(answer(met, index)).toBe(true);
    const unmet = facing(id, run => keep(...['rook', 'nell', 'vesper'].filter(x => x !== who))(run));
    expect(encounterAnswers(unmet).map(a => a.index)).not.toContain(index);
    refused(unmet, index);
  });
  it('a hired pirate counts, and the first fit one in the roster is the one who helps', () => {
    const run = facing(WIDOW, r => { keep('rook', 'vesper')(r); r.player.crew.push(recruit(7, 'Mender')); });
    const mara = run.player.crew.at(-1)!;
    expect(special(run)!.unlock!.reason).toBe(`✚ ${mara.name} can help`);
    const both = facing(WIDOW, r => { r.player.crew.push(recruit(7, 'Mender')); });
    expect(special(both)!.unlock!.who).toBe('Nell');
    pirate(both, 'nell').health = 20; // too hurt to pay the toll
    expect(special(both)!.unlock!.who).toBe(mara.name);
    pirate(both, mara.id).health = 30;
    expect(special(both)).toBeUndefined(); refused(both, MENDER);
  });
  it('item: offered only with the charm aboard', () => {
    const unmet = facing(WIDOW, keep('rook', 'vesper'));
    expect(encounterAnswers(unmet)).toHaveLength(2); refused(unmet, KNOT);
    unmet.equipment.charms = ['witchglass']; expect(encounterAnswers(unmet)).toHaveLength(2); refused(unmet, KNOT);
    unmet.equipment.charms = ['witchglass', 'shipwrights-knot'];
    expect(special(unmet)).toMatchObject({ index: KNOT, unlock: { helpers: [], reason: '⚒ Shipwright’s Knot aboard' } });
    expect(answer(unmet, KNOT)).toBe(true); expect(unmet.equipment.charms).toEqual(['witchglass', 'shipwrights-knot']);
  });
  it('a requirement can name a weapon too', () => {
    const run = createRun(1), choice = { requires: { kind: 'item', item: 'chainshot' } as const };
    expect(unlockFor(run, choice)).toBeNull();
    run.equipment.weapon = 'chainshot'; expect(unlockFor(run, choice)!.who).toBe('Chainshot');
  });
  it('bond: offered only while two bonded pirates are both aboard and fit', () => {
    const unmet = facing(BELL); expect(special(unmet)!.index).not.toBe(BOND); refused(unmet, BOND);
    const met = facing(BELL, run => bond(run, 'rook', 'nell'));
    expect(special(met)).toMatchObject({ index: BOND, title: 'Send Rook and Nell down together', unlock: { reason: '∞ Rook and Nell, bonded' } });
    const alone = structuredClone(met); alone.player.crew = alone.player.crew.filter(p => p.id !== 'nell');
    expect(special(alone)?.index).not.toBe(BOND); refused(alone, BOND);
    const hurt = structuredClone(met); pirate(hurt, 'rook').health = 20;
    expect(special(hurt)!.index).not.toBe(BOND); refused(hurt, BOND);
    expect(answer(met, BOND)).toBe(true);
  });
  it('a bond remembered by one side counts, unless the other now holds a grudge', () => {
    const run = facing(BELL, r => { remember(r, 'nell', 'side-by-side', 'rook'); });
    expect(special(run)!.index).toBe(BOND);
    remember(run, 'rook', 'slighted', 'nell'); expect(tiesOf(run, 'rook')[0].kind).toBe('grudge');
    expect(special(run)!.index).not.toBe(BOND); refused(run, BOND);
  });
  it('shows at most one: something earned first, otherwise traits take turns', () => {
    const run = facing(BELL), shown = [1, 3, 5].map(depth => { moor(run, `sea-${depth}-0`); run.chart.nodes.find(n => n.id === `sea-${depth}-0`)!.encounterId = BELL; return special(run)!.index; });
    expect(new Set(shown)).toEqual(new Set([WITCH, GUNNER])); expect(shown[0]).not.toBe(shown[1]); expect(shown[2]).toBe(shown[0]);
    // Qualifying is not enough: only the answer on screen is accepted.
    refused(run, shown[1]);
    bond(run, 'nell', 'vesper'); expect(special(run)!.index).toBe(BOND);
  });
  it('refuses indexes outside the catalog', () => {
    const run = facing(BELL);
    for (const bad of [-1, 5, 99, 1.5, NaN]) refused(run, bad);
  });
});

describe('desertion', () => {
  /** A real failed rally: the ringleader leaves for good. */
  function deserted(ringleader: string): RunState {
    for (let skip = 0; skip < 200; skip++) {
      const run = facing(BELL, r => bond(r, 'rook', 'vesper'), skip);
      expect(answer(run, 0)).toBe(true);
      const p = pirate(run, ringleader); recordOf(run, ringleader)!.loyalty = 0; p.morale = 0;
      for (const kind of ['burned', 'downed', 'beaten'] as const) remember(run, ringleader, kind);
      const event = checkMutiny(run)!; expect(event).toMatchObject({ kind: 'showdown', ringleader });
      const result = resolveMutiny(run, event.id, 'rally');
      if (result.ok && result.deserted) return run;
    }
    throw new Error('no desertion found');
  }
  it('a deserter no longer unlocks a trait or bond answer, and the rules refuse both', () => {
    const run = deserted('vesper');
    moor(run, run.chart.nodes.find(n => n.depth === 3 && n.encounterId === BELL)!.id);
    expect(special(run)!.unlock!.who).toBe('Rook'); // the bond and the Witch-touched answer left with Vesper
    refused(run, WITCH); refused(run, BOND);
    keep('nell')(run);
    expect(encounterAnswers(run).map(a => a.index)).toEqual([0, 1]);
    refused(run, WITCH); refused(run, GUNNER); refused(run, BOND);
  });
  it('a trait someone else aboard still has keeps its answer', () => {
    const run = deserted('rook'); run.player.crew.push(recruit(7, 'Gunner')); keep('nell', run.player.crew.at(-1)!.id)(run);
    moor(run, run.chart.nodes.find(n => n.depth === 3 && n.encounterId === BELL)!.id);
    expect(special(run)).toMatchObject({ index: GUNNER, unlock: { who: run.player.crew.at(-1)!.name } });
  });
});

describe('preview, outcome and journal', () => {
  const cases: [string, EncounterId, number, (run: RunState) => void, string, string, string[]][] = [
    ['Witch-touched', BELL, WITCH, keep('vesper', 'nell'), '+15 gold · Vesper −25 health', 'Vesper answered the drowned bell', ['vesper']],
    ['Gunner', BELL, GUNNER, keep('rook', 'nell'), '+30 gold · −20 hull · −loyalty', 'Rook shot the drowned bell', []],
    ['bond', BELL, BOND, run => bond(run, 'rook', 'nell'), '+10 gold · +8 morale · Rook and Nell −20 health each · +loyalty', 'Rook and Nell dived', ['rook', 'nell']],
    ['Mender', WIDOW, MENDER, () => {}, '+10 hull · +5 morale · Nell −30 health · +loyalty', 'Nell closed the ferryman’s old wounds', ['nell']],
    ['item', WIDOW, KNOT, run => { run.equipment.charms.push('shipwrights-knot'); }, '+28 hull · −8 morale · −loyalty', 'with the Shipwright’s Knot', []],
  ];
  it.each(cases)('%s: the effect shown is the effect applied, once, and the journal names who or what helped', (_, id, index, prepare, effect, log, payers) => {
    const run = facing(id, r => { r.player.hull = 100; prepare(r); }), choice = encounters[id].choices[index];
    const shown = special(run)!; expect(shown.index).toBe(index); expect(shown.effect).toBe(effect);
    const before = structuredClone(run), visit = run.activeVisit!.id;
    expect(answer(run, index)).toBe(true);
    expect(run.gold).toBe(before.gold + choice.gold); expect(run.player.hull).toBe(100 + choice.hull);
    for (const p of before.player.crew) {
      const now = pirate(run, p.id);
      expect(now.morale).toBe(p.morale + choice.morale);
      expect(now.health).toBe(p.health - (payers.includes(p.id) ? choice.toll! : 0));
      const loyalty = Math.sign(recordOf(run, p.id)!.loyalty - recordOf(before, p.id)!.loyalty);
      expect(loyalty).toBe(effect.includes('+loyalty') ? 1 : effect.includes('−loyalty') ? -1 : 0);
    }
    expect(run.journal.at(-1)).toBe(shown.log); expect(shown.log).toContain(log);
    expect(shown.title + shown.log).not.toMatch(/[{}]/);
    const after = structuredClone(run);
    expect(completeVisit(run, visit, { kind: 'encounter', choice: index })).toBe(false); expect(run).toEqual(after);
  });
  it('previews a repair cut short by a full hull and a fatal hull cost', () => {
    const run = facing(WIDOW), effect = (i: number) => encounterAnswers(run).find(a => a.index === i)!.effect;
    expect(effect(MENDER)).toBe('hull already full · +5 morale · Nell −30 health · +loyalty');
    run.player.hull = 173.5; expect(effect(0)).toBe('−20 gold · +6.5 hull (then full) · +8 morale · +loyalty');
    run.player.hull = 18; expect(effect(1)).toContain('−18 hull (sinks the Wayward)');
    const wreck = facing(BELL, r => { keep('rook')(r); r.player.hull = 20; });
    expect(special(wreck)!.effect).toContain('sinks the Wayward');
    expect(answer(wreck, GUNNER)).toBe(true); expect(wreck.terminalOutcome).toBe('lose');
  });
  it('the health paid is carried into the next battle', () => {
    const run = facing(BELL, keep('vesper', 'nell')); answer(run, WITCH);
    commitJump(run, passages(run.chart, run.currentNode)[0].to); expect(run.screen).toBe('battle');
    expect(createCombat(run.player).player.crew.find(p => p.id === 'vesper')!.health).toBe(75);
  });
  it('names are used as written, and the longest still fit a saved journal line', () => {
    const run = facing(BELL, r => bond(r, 'rook', 'nell'));
    pirate(run, 'rook').name = '$&{who}'; pirate(run, 'nell').name = 'N'.repeat(SAVE_LIMITS.nameLength);
    expect(answer(run, BOND)).toBe(true);
    expect(run.journal.at(-1)).toContain(`$&{who} and ${'N'.repeat(SAVE_LIMITS.nameLength)} dived`);
    expect(reload(run).journal).toEqual(run.journal);
  });
});

describe('reloading and older saves', () => {
  const setups: [string, EncounterId, (run: RunState) => void][] = [
    ['trait', BELL, () => {}], ['bond', BELL, r => bond(r, 'rook', 'vesper')], ['item', WIDOW, r => { r.equipment.charms.push('shipwrights-knot'); }], ['nothing to offer', BELL, keep('nell')],
  ];
  it.each(setups)('%s: reopening or reloading shows the same answers and they do the same thing', (_, id, prepare) => {
    for (let skip = 0; skip < 8; skip++) {
      const run = facing(id, prepare, skip), untouched = structuredClone(run), shown = encounterAnswers(run);
      expect(encounterAnswers(run)).toEqual(shown); expect(run).toEqual(untouched); // looking changes nothing
      const restored = reload(run); expect(encounterAnswers(restored)).toEqual(shown);
      expect(encounterAnswers(reload(restored))).toEqual(shown);
      const pick = shown.at(-1)!.index; expect(answer(run, pick)).toBe(true); expect(answer(restored, pick)).toBe(true);
      expect(snapshotRun(restored)).toEqual(snapshotRun(run));
    }
  });
  it('a voyage saved mid-encounter before crew memory existed loads and offers what its crew can do', () => {
    const run = facing(BELL), data = JSON.parse(JSON.stringify(snapshotRun(run))); delete data.memory; delete data.mutiny;
    const result = parseSave(JSON.stringify(data)); expect(result.status).toBe('ok');
    const restored = hydrateRun((result as Extract<typeof result, { status: 'ok' }>).data);
    expect(encounterAnswers(restored).map(a => a.index)).toEqual(encounterAnswers(run).map(a => a.index));
    refused(restored, BOND); expect(answer(restored, 1)).toBe(true);
  });
  it('a charm bought in port opens its answer at the next Widow’s Passage', () => {
    for (let seed = 0; ; seed++) {
      const run = createRun(seed), port = run.chart.nodes.find(n => n.kind === 'port')!;
      const next = passages(run.chart, port.id).map(e => run.chart.nodes.find(n => n.id === e.to)!).find(n => n.encounterId === WIDOW);
      if (!next) continue;
      moor(run, port.id); run.screen = 'port'; run.gold = 25;
      initializePort(run, { port: { createPortStock } as never });
      expect(purchase(run, run.activeVisit!.stock, 'shipwrights-knot').ok).toBe(true);
      expect(completeVisit(run, run.activeVisit!.id, { kind: 'port' })).toBe(true);
      commitJump(run, next.id); expect(special(run)!.index).toBe(KNOT); return;
    }
  });
});

describe('the affordable-choice rule across 1,000 charts', () => {
  const extra = (id: string, trait: Trait): Pirate => ({ ...recruit(1, 'Gunner'), id, name: id, trait });
  const rosters: [string, (run: RunState) => void][] = [
    ['the original three', () => {}],
    ['nobody', keep()],
    ['one Mender', keep('nell')],
    ['a crew with no traits', r => { r.player.crew = [extra('ash', 'None'), extra('reef', 'None')]; }],
    ['a badly hurt crew', r => { r.player.crew.forEach(p => { p.health = 5; }); }],
    ['five pirates, a bond and both charms', r => { r.player.crew.push(recruit(3, 'Gunner'), recruit(3, 'Mender')); bond(r, 'nell', 'vesper'); r.equipment = { weapon: 'chainshot', charms: ['shipwrights-knot', 'witchglass'] }; }],
  ];
  it.each(rosters)('%s: always two ordinary choices, one free at zero gold, and at most one earned extra', (_, prepare) => {
    for (let seed = 0; seed < 1000; seed++) {
      const run = createRun(seed); prepare(run); run.gold = 0;
      expect(run.chart).toEqual(generateChart(seed));
      for (const node of run.chart.nodes.filter(n => n.kind === 'encounter')) {
        moor(run, node.id);
        const answers = encounterAnswers(run), ordinary = answers.filter(a => !a.choice.requires), extras = answers.slice(2);
        if (ordinary.length !== 2 || answers[0].index !== 0 || answers[1].index !== 1 || !ordinary.some(a => a.affordable) || extras.length > 1 || extras.some(a => !a.unlock || !a.effect)) throw new Error(`seed ${seed} ${node.id}: ${JSON.stringify(answers)}`);
        // The free choice really is accepted with an empty purse.
        if (seed % 50 === 0) { const trial = structuredClone(run); expect(answer(trial, ordinary.find(a => a.affordable)!.index)).toBe(true); expect(trial.gold).toBeGreaterThanOrEqual(0); }
      }
    }
  });
});
