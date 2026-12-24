import { describe, expect, it } from 'vitest';
import { passages } from './chart';
import { commitJump, completeVisit, createRun, previewJump } from './run';
import type { RunState } from './contracts';
import { checkMutiny, crewMarks, LOYALTY, recordOf, remember, resolveMutiny, tiesOf } from './crew-memory';
import { hydrateRun, parseSave, SAVE_KEY, SAVE_VERSION, snapshotRun, validateSave, VoyageStore, type SaveData, type StorageLike } from './save';
import { createPortStock } from './port';

class MemoryStorage implements StorageLike { data = new Map<string, string>(); getItem(k: string) { return this.data.get(k) ?? null; } setItem(k: string, v: string) { this.data.set(k, v); } removeItem(k: string) { this.data.delete(k); } }
const roundTrip = (run: RunState) => {
  const result = parseSave(JSON.stringify(snapshotRun(run)));
  if (result.status !== 'ok') throw new Error(`unexpected ${JSON.stringify(result)}`);
  return hydrateRun(result.data);
};
/** A chart-side run with memories, ties and a recruit. */
function seasoned(): RunState {
  const run = createRun(7);
  commitJump(run, passages(run.chart, run.currentNode)[0].to);
  completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: 0 });
  remember(run, 'rook', 'side-by-side', 'nell'); remember(run, 'nell', 'side-by-side', 'rook');
  remember(run, 'vesper', 'burned'); remember(run, 'vesper', 'downed');
  const recruit = createPortStock(7, 'sea-3-1').items[1].recruit!;
  run.player.crew.push({ ...recruit });
  return run;
}
/** What a version-1 checkpoint looked like before crew memory existed. */
function legacy(data: SaveData) { const old = structuredClone(data) as Partial<SaveData>; delete old.memory; delete old.mutiny; return old; }

describe('checkpoint: crew memory and mutiny', () => {
  it('round-trips memories, loyalty, marks, ties and mutiny counters exactly', () => {
    const run = seasoned();
    const restored = roundTrip(run);
    expect(restored.memory).toEqual(snapshotRun(run)!.memory);
    expect(snapshotRun(restored)).toEqual(snapshotRun(run));
    expect(tiesOf(restored, 'rook')).toEqual(tiesOf(run, 'rook'));
    expect(crewMarks(restored)).toEqual(crewMarks(run));
    expect(recordOf(restored, 'vesper')!.loyalty).toBe(recordOf(run, 'vesper')!.loyalty);
  });

  it('round-trips a pending mutiny: still blocking, same id, answered exactly once after reload', () => {
    const run = seasoned();
    for (const r of run.memory.crew) r.loyalty = 10; for (const p of run.player.crew) p.morale = 10;
    const event = checkMutiny(run)!; expect(event).not.toBeNull();
    const storage = new MemoryStorage(), store = new VoyageStore(() => storage);
    expect(store.checkpoint(run)).toBe(true);
    const loaded = store.load(); expect(loaded.status).toBe('ok');
    const restored = hydrateRun((loaded as { data: SaveData }).data);
    expect(restored.mutiny.pending).toEqual(event);
    expect(previewJump(restored, passages(restored.chart, restored.currentNode)[0].to).ok).toBe(false);
    expect(checkMutiny(restored)).toBeNull(); // no second event for the same arrival
    restored.gold = 200;
    expect(resolveMutiny(restored, event.id, 'bribe')).toMatchObject({ ok: true });
    expect(resolveMutiny(restored, event.id, 'bribe')).toEqual({ ok: false, reason: 'No mutiny to answer' });
    store.checkpoint(restored);
    const again = hydrateRun((store.load() as { data: SaveData }).data);
    expect(again.mutiny.pending).toBeNull(); expect(again.mutiny.count).toBe(1); expect(again.gold).toBe(restored.gold);
  });

  it('loads an older version-1 checkpoint with no memory fields, defaulting cleanly', () => {
    const run = seasoned(), data = legacy(snapshotRun(run)!);
    expect(data.version).toBe(SAVE_VERSION);
    const validated = validateSave(JSON.parse(JSON.stringify(data)));
    expect(typeof validated).toBe('object');
    const restored = hydrateRun(validated as SaveData);
    expect(restored.memory.crew.map(r => r.id)).toEqual(restored.player.crew.map(p => p.id));
    expect(restored.memory.crew.every(r => r.memories.length === 0)).toBe(true);
    expect(restored.memory.crew.find(r => r.id === 'rook')!.loyalty).toBe(LOYALTY.original);
    expect(restored.memory.crew.at(-1)!.loyalty).toBe(LOYALTY.recruit);
    expect(restored.mutiny).toEqual({ pending: null, lastArrival: 0, quietUntil: 0, count: 0 });
    expect(new Set(restored.memory.crew.map(r => r.mark)).size).toBe(restored.player.crew.length);
    // Continuing from it writes the new fields; the next load sees the same voyage.
    expect(roundTrip(restored).memory).toEqual(restored.memory);
  });

  it('a raw legacy save in storage still offers Continue', () => {
    const storage = new MemoryStorage(), run = seasoned();
    storage.setItem(SAVE_KEY, JSON.stringify(legacy(snapshotRun(run)!)));
    expect(new VoyageStore(() => storage).load().status).toBe('ok');
  });

  describe('rejects tampered memory or mutiny data', () => {
    const base = () => { const run = seasoned(); for (const r of run.memory.crew) r.loyalty = 10; for (const p of run.player.crew) p.morale = 10; checkMutiny(run); return snapshotRun(run)!; };
    const cases: [string, (d: SaveData) => void][] = [
      ['loyalty out of range', d => { d.memory!.crew[0].loyalty = 101; }],
      ['record for a stranger', d => { d.memory!.crew[0].id = 'stowaway'; }],
      ['duplicate record', d => { d.memory!.crew.push(structuredClone(d.memory!.crew[0])); }],
      ['unknown mark', d => { (d.memory!.crew[0] as { mark: string }).mark = 'skull'; }],
      ['duplicate mark', d => { d.memory!.crew[1].mark = d.memory!.crew[0].mark; }],
      ['unknown memory', d => { (d.memory!.crew[0].memories as unknown[]).push({ kind: 'teleported', arrival: 1 }); }],
      ['memory from the future', d => { d.memory!.crew[0].memories.push({ kind: 'victory', arrival: 99 }); }],
      ['memory partner as markup', d => { d.memory!.crew[0].memories.push({ kind: 'side-by-side', arrival: 1, with: '<img>' }); }],
      ['too many memories', d => { d.memory!.crew[0].memories = Array.from({ length: 9 }, () => ({ kind: 'victory' as const, arrival: 1 })); }],
      ['memory not an object', d => { (d as { memory: unknown }).memory = 'lots'; }],
      ['mutiny event for another arrival', d => { d.mutiny!.pending!.id = `${d.seed}:0:mutiny`; }],
      ['ringleader not aboard', d => { d.mutiny!.pending!.ringleader = 'ghost'; }],
      ['ringleader not among mutineers', d => { d.mutiny!.pending!.mutineers = d.mutiny!.pending!.mutineers.filter(id => id !== d.mutiny!.pending!.ringleader); }],
      ['unknown mutiny kind', d => { (d.mutiny!.pending as { kind: string }).kind = 'parley'; }],
      ['mutiny counters out of range', d => { d.mutiny!.lastArrival = 40; }],
      ['pending mutiny off the chart', d => { d.screen = 'encounter'; }],
    ];
    it.each(cases)('rejects %s', (_, mutate) => {
      const d = structuredClone(base()); mutate(d);
      expect(typeof validateSave(JSON.parse(JSON.stringify(d)))).toBe('string');
    });
    it('accepts the untouched save', () => { expect(typeof validateSave(base())).toBe('object'); });
  });
});
