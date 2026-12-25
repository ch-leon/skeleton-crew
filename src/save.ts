/**
 * Local voyage checkpoint (#21). One small, versioned, plain-data snapshot.
 *
 * Checkpoints are taken only after a committed transition: arrival, encounter
 * choice, purchase, port departure and a settled battle result. A battle is
 * captured at arrival, before `createCombat` mutates the ship, together with
 * the visit's stable battle seed, so a reload rebuilds the same paused opening.
 * The live combat object (functions, RNG closures, frame timers) is never saved.
 * Terminal outcomes retire the save.
 *
 * Wave 2 adds crew memories (loyalty, marks, remembered events) and mutiny
 * state as optional, additive fields within version 1: a checkpoint written
 * before they existed still loads, with every pirate at default loyalty and
 * no mutiny pending. A checkpoint that carries them must carry valid ones.
 * Custom crew posts (#45) work the same way: absent means the default station.
 */
import { generateChart, nodeAt, START, type Chart } from './chart';
import { legalPower, makeShip, SYSTEMS, type Pirate, type System, type Trait } from './combat';
import type { RunState, Screen, TutorialState } from './contracts';
import { CHARMS, WEAPONS, type CharmId, type WeaponId } from './equipment';
import { createPortStock, isPortStock, type ItemId } from './port';
import { createRun, visitSeed } from './run';
import { CAPTAIN, completeRecords, createMutinyState, ensureRecords, MEMORY_KINDS, MEMORY_LIMIT, type CrewMemory, type MemoryKind, type MutinyState } from './crew-memory';
import { MARK_SHAPES, type MarkShape } from './identity';

export const SAVE_KEY = 'skeleton-crew.voyage';
export const SAVE_VERSION = 1;
export const SAVE_LIMITS = { gold: 100000, journal: 64, journalLength: 400, nameLength: 24, idLength: 64, crew: 5, maxHull: 1000 } as const;
export type SavedScreen = Exclude<Screen, 'end'>;
export interface SavedPirate { id: string; name: string; trait: Trait; health: number; morale: number; room: number;
  /** Only written for a pirate the captain gave a post of their own (#45). */
  post?: number }
export interface SaveData {
  version: typeof SAVE_VERSION;
  seed: number; chart: Chart; currentNode: string; clearedNodeIds: string[]; arrival: number; screen: SavedScreen;
  visit: null | { id: string; nodeId: string; battleSeed?: number; sold?: ItemId[] };
  gold: number; fogFront: number; fogContacts: number; journal: string[];
  ship: { hull: number; maxHull: number; power: Record<System, number>; crew: SavedPirate[] };
  equipment: { weapon: WeaponId; charms: CharmId[] };
  tutorial: TutorialState;
  /** Optional for checkpoints written before crew memory existed; always written now. */
  memory?: CrewMemory;
  mutiny?: MutinyState;
}
export interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
export type LoadResult =
  | { status: 'empty' }
  | { status: 'ok'; data: SaveData }
  | { status: 'invalid'; reason: string }
  | { status: 'unavailable'; reason: string };

const TRAITS: Trait[] = ['Gunner', 'Mender', 'Witch-touched', 'None'];
const SOLD_ITEMS: ItemId[] = ['recruit-gunner', 'recruit-mender', 'chainshot', 'shipwrights-knot', 'witchglass'];

const savedPost = (p: { post?: number }) => (p.post === undefined ? {} : { post: p.post });

/** Plain-data snapshot of a settled run, or null while a transition is in flight or the voyage is over. */
export function snapshotRun(run: RunState): SaveData | null {
  if (run.pendingTransition || run.terminalOutcome || run.screen === 'end') return null;
  const visit = run.activeVisit;
  const stock = visit && isPortStock(visit.stock) ? visit.stock : null;
  return {
    version: SAVE_VERSION, seed: run.seed, chart: structuredClone(run.chart), currentNode: run.currentNode,
    clearedNodeIds: [...run.clearedNodeIds], arrival: run.arrival, screen: run.screen,
    visit: visit ? { id: visit.id, nodeId: visit.nodeId, ...(visit.battleSeed !== undefined ? { battleSeed: visit.battleSeed } : {}), ...(stock ? { sold: [...stock.sold] } : {}) } : null,
    gold: run.gold, fogFront: run.fogFront, fogContacts: run.fogContacts, journal: run.journal.slice(-SAVE_LIMITS.journal),
    ship: { hull: run.player.hull, maxHull: run.player.maxHull, power: { ...run.player.power }, crew: run.player.crew.map(p => ({ id: p.id, name: p.name, trait: p.trait, health: p.health, morale: p.morale, room: p.room, ...savedPost(p) })) },
    equipment: { weapon: run.equipment.weapon, charms: [...run.equipment.charms] as CharmId[] },
    tutorial: { aim: !!run.tutorial?.aim, hook: !!run.tutorial?.hook },
    memory: { crew: completeRecords(run).map(r => ({ id: r.id, loyalty: r.loyalty, mark: r.mark, memories: r.memories.slice(-MEMORY_LIMIT).map(m => ({ kind: m.kind, arrival: m.arrival, ...(m.with ? { with: m.with } : {}) })) })) },
    mutiny: { pending: run.mutiny.pending ? { ...run.mutiny.pending, mutineers: [...run.mutiny.pending.mutineers] } : null, lastArrival: run.mutiny.lastArrival, quietUntil: run.mutiny.quietUntil, count: run.mutiny.count },
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const unique = (values: unknown[]) => new Set(values).size === values.length;

/** Schema and bounds check before anything is hydrated. Returns the typed data or a reason. */
export function validateSave(value: unknown): SaveData | string {
  if (!isObject(value)) return 'not an object';
  if (value.version !== SAVE_VERSION) return `incompatible version ${String(value.version).slice(0, 12)}`;
  const v = value;
  if (!isInt(v.seed, 0, 0xffffffff)) return 'bad seed';
  const chart = generateChart(v.seed);
  if (JSON.stringify(v.chart) !== JSON.stringify(chart)) return 'chart does not match seed';
  const ids = new Set(chart.nodes.map(n => n.id));
  if (typeof v.currentNode !== 'string' || !ids.has(v.currentNode)) return 'bad current node';
  if (!Array.isArray(v.clearedNodeIds) || v.clearedNodeIds.length > chart.nodes.length || !v.clearedNodeIds.every(id => typeof id === 'string' && ids.has(id)) || !unique(v.clearedNodeIds) || v.clearedNodeIds[0] !== START) return 'bad cleared nodes';
  const cleared = v.clearedNodeIds as string[], current = nodeAt(chart, v.currentNode)!;
  if (cleared.some(id => nodeAt(chart, id)!.depth > current.depth)) return 'cleared node beyond position';
  if (!['map', 'encounter', 'battle', 'port'].includes(v.screen as string)) return 'bad screen';
  const screen = v.screen as SavedScreen;
  if (!isInt(v.arrival, 0, 7) || v.arrival !== cleared.length - 1 + (screen === 'map' ? 0 : 1)) return 'bad arrival count';
  let visit: SaveData['visit'] = null;
  if (screen === 'map') {
    if (v.visit !== null || !cleared.includes(v.currentNode)) return 'map save with an open visit';
  } else {
    if (!isObject(v.visit)) return 'missing visit';
    const x = v.visit;
    if (x.nodeId !== v.currentNode || cleared.includes(v.currentNode) || x.id !== `${v.seed}:${v.arrival}:${v.currentNode}`) return 'bad visit identity';
    const kind = current.kind;
    if (screen === 'encounter' ? kind !== 'encounter' : screen === 'port' ? kind !== 'port' : kind !== 'battle' && kind !== 'boss') return 'visit does not match screen';
    visit = { id: x.id as string, nodeId: x.nodeId as string };
    if (screen === 'battle') {
      if (x.battleSeed !== visitSeed(v.seed, visit.id)) return 'bad battle seed';
      visit.battleSeed = x.battleSeed as number;
    } else if (x.battleSeed !== undefined) return 'unexpected battle seed';
    if (x.sold !== undefined) {
      if (screen !== 'port' || !Array.isArray(x.sold) || !x.sold.every(id => SOLD_ITEMS.includes(id as ItemId)) || !unique(x.sold)) return 'bad sold list';
      visit.sold = [...x.sold] as ItemId[];
    }
  }
  if (!isInt(v.gold, 0, SAVE_LIMITS.gold)) return 'bad gold';
  if (!isInt(v.fogFront, -2, 6) || !isInt(v.fogContacts, 0, 1)) return 'bad fog';
  if (!Array.isArray(v.journal) || v.journal.length > SAVE_LIMITS.journal || !v.journal.every(line => isText(line, SAVE_LIMITS.journalLength))) return 'bad journal';
  if (!isObject(v.ship)) return 'missing ship';
  const ship = v.ship;
  if (!isInt(ship.maxHull, 1, SAVE_LIMITS.maxHull) || !isNum(ship.hull, Number.MIN_VALUE, ship.maxHull)) return 'bad hull';
  if (!isObject(ship.power) || Object.keys(ship.power).length !== SYSTEMS.length || !legalPower(ship.power)) return 'illegal power';
  if (!Array.isArray(ship.crew) || ship.crew.length > SAVE_LIMITS.crew) return 'bad crew';
  for (const p of ship.crew) {
    if (!isObject(p) || !isText(p.id, SAVE_LIMITS.idLength) || !/^[\w:.-]+$/.test(p.id) || !isText(p.name, SAVE_LIMITS.nameLength) || !TRAITS.includes(p.trait as Trait) || !isNum(p.health, 0, 100) || !isNum(p.morale, 0, 100) || !isInt(p.room, 0, 5) || (p.post !== undefined && !isInt(p.post, 0, 5))) return 'bad pirate';
  }
  if (!unique(ship.crew.map(p => (p as SavedPirate).id))) return 'duplicate pirate';
  if (!isObject(v.equipment) || !(typeof v.equipment.weapon === 'string' && Object.hasOwn(WEAPONS, v.equipment.weapon)) || !Array.isArray(v.equipment.charms) || v.equipment.charms.length > 2 || !v.equipment.charms.every(c => typeof c === 'string' && Object.hasOwn(CHARMS, c)) || !unique(v.equipment.charms)) return 'bad equipment';
  if (!isObject(v.tutorial) || typeof v.tutorial.aim !== 'boolean' || typeof v.tutorial.hook !== 'boolean') return 'bad tutorial flags';
  const crewIds = (ship.crew as SavedPirate[]).map(p => p.id);
  const memory = v.memory === undefined ? undefined : validateMemory(v.memory, crewIds, v.arrival);
  if (typeof memory === 'string') return memory;
  const mutiny = v.mutiny === undefined ? undefined : validateMutiny(v.mutiny, crewIds, v.seed, v.arrival, screen);
  if (typeof mutiny === 'string') return mutiny;
  return {
    version: SAVE_VERSION, seed: v.seed, chart, currentNode: v.currentNode, clearedNodeIds: [...cleared], arrival: v.arrival, screen, visit,
    gold: v.gold, fogFront: v.fogFront, fogContacts: v.fogContacts, journal: [...v.journal] as string[],
    ship: { hull: ship.hull, maxHull: ship.maxHull, power: { ...(ship.power as Record<System, number>) }, crew: (ship.crew as SavedPirate[]).map(p => ({ id: p.id, name: p.name, trait: p.trait, health: p.health, morale: p.morale, room: p.room, ...savedPost(p) })) },
    equipment: { weapon: v.equipment.weapon as WeaponId, charms: [...v.equipment.charms] as CharmId[] },
    tutorial: { aim: v.tutorial.aim, hook: v.tutorial.hook },
    ...(memory ? { memory } : {}), ...(mutiny ? { mutiny } : {}),
  };
}
const PIRATE_ID = /^[\w:.-]+$/;
function validateMemory(value: unknown, crewIds: string[], arrival: number): CrewMemory | string {
  if (!isObject(value) || !Array.isArray(value.crew) || value.crew.length > SAVE_LIMITS.crew) return 'bad crew memory';
  const crew: CrewMemory['crew'] = [];
  for (const r of value.crew) {
    if (!isObject(r) || typeof r.id !== 'string' || !crewIds.includes(r.id) || !isNum(r.loyalty, 0, 100) || !MARK_SHAPES.includes(r.mark as MarkShape) || !Array.isArray(r.memories) || r.memories.length > MEMORY_LIMIT) return 'bad crew memory';
    const memories: CrewMemory['crew'][number]['memories'] = [];
    for (const m of r.memories) {
      if (!isObject(m) || !MEMORY_KINDS.includes(m.kind as MemoryKind) || !isInt(m.arrival, 0, arrival)) return 'bad crew memory';
      if (m.with !== undefined && !(m.with === CAPTAIN || (isText(m.with, SAVE_LIMITS.idLength) && PIRATE_ID.test(m.with)))) return 'bad crew memory';
      memories.push({ kind: m.kind as MemoryKind, arrival: m.arrival, ...(m.with !== undefined ? { with: m.with as string } : {}) });
    }
    crew.push({ id: r.id, loyalty: r.loyalty, mark: r.mark as MarkShape, memories });
  }
  if (!unique(crew.map(r => r.id)) || !unique(crew.map(r => r.mark))) return 'bad crew memory';
  return { crew };
}
function validateMutiny(value: unknown, crewIds: string[], seed: number, arrival: number, screen: SavedScreen): MutinyState | string {
  if (!isObject(value) || !isInt(value.lastArrival, 0, arrival) || !isInt(value.quietUntil, 0, arrival + 8) || !isInt(value.count, 0, 64)) return 'bad mutiny state';
  if (value.pending === null) return { pending: null, lastArrival: value.lastArrival, quietUntil: value.quietUntil, count: value.count };
  const e = value.pending;
  if (!isObject(e) || screen !== 'map' || e.id !== `${seed}:${arrival}:mutiny` || e.arrival !== arrival || value.lastArrival !== arrival || !['refusal', 'showdown'].includes(e.kind as string)) return 'bad mutiny event';
  if (typeof e.ringleader !== 'string' || !crewIds.includes(e.ringleader) || !Array.isArray(e.mutineers) || !e.mutineers.length || !e.mutineers.every(id => typeof id === 'string' && crewIds.includes(id)) || !unique(e.mutineers) || !e.mutineers.includes(e.ringleader)) return 'bad mutiny event';
  return { pending: { id: e.id as string, arrival, kind: e.kind as 'refusal' | 'showdown', ringleader: e.ringleader, mutineers: [...e.mutineers] as string[] }, lastArrival: value.lastArrival, quietUntil: value.quietUntil, count: value.count };
}

/** Rebuilds the canonical run: one ship object, one active stock object, regenerated chart. */
export function hydrateRun(data: SaveData): RunState {
  const run = createRun(data.seed);
  run.currentNode = data.currentNode; run.clearedNodeIds = [...data.clearedNodeIds]; run.arrival = data.arrival; run.screen = data.screen;
  run.gold = data.gold; run.fogFront = data.fogFront; run.fogContacts = data.fogContacts; run.journal = [...data.journal];
  run.equipment = { weapon: data.equipment.weapon, charms: [...data.equipment.charms] };
  run.tutorial = { ...data.tutorial };
  const ship = makeShip(data.ship.maxHull, false);
  ship.hull = data.ship.hull; ship.power = { ...data.ship.power };
  ship.crew = data.ship.crew.map((p): Pirate => ({ id: p.id, faction: 'player', shipId: 'player', transit: null, name: p.name, trait: p.trait, room: p.room, destination: p.room, travel: 0, morale: p.morale, health: p.health, ...savedPost(p) }));
  run.player = ship;
  // Older checkpoints carry no memories: every pirate starts at default loyalty, nothing pending.
  run.memory = data.memory ? { crew: data.memory.crew.map(r => ({ ...r, memories: r.memories.map(m => ({ ...m })) })) } : { crew: [] };
  run.mutiny = data.mutiny ? { ...data.mutiny, pending: data.mutiny.pending ? { ...data.mutiny.pending, mutineers: [...data.mutiny.pending.mutineers] } : null } : createMutinyState();
  ensureRecords(run);
  if (data.visit) {
    run.activeVisit = { id: data.visit.id, nodeId: data.visit.nodeId };
    if (data.visit.battleSeed !== undefined) run.activeVisit.battleSeed = data.visit.battleSeed;
    if (data.visit.sold) { const stock = createPortStock(data.seed, data.visit.nodeId); stock.sold = [...data.visit.sold]; run.activeVisit.stock = stock; }
  }
  return run;
}

export function parseSave(raw: string | null): LoadResult {
  if (raw === null || raw === '') return { status: 'empty' };
  if (raw.length > 200000) return { status: 'invalid', reason: 'save too large' };
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return { status: 'invalid', reason: 'not valid JSON' }; }
  const data = validateSave(value);
  return typeof data === 'string' ? { status: 'invalid', reason: data } : { status: 'ok', data };
}

/**
 * Storage wrapper that never throws: inaccessible storage (private mode,
 * blocked cookies, quota) leaves the game playable without saving.
 */
export class VoyageStore {
  private last: SaveData | null = null;
  lastError = '';
  constructor(private readonly getStorage: () => StorageLike | null | undefined, private readonly key = SAVE_KEY) {}
  private storage(): StorageLike | null {
    try { return this.getStorage() ?? null; } catch (error) { this.lastError = describe(error); return null; }
  }
  load(): LoadResult {
    const storage = this.storage();
    if (!storage) return { status: 'unavailable', reason: this.lastError || 'storage unavailable' };
    let raw: string | null;
    try { raw = storage.getItem(this.key); } catch (error) { this.lastError = describe(error); return { status: 'unavailable', reason: this.lastError }; }
    const result = parseSave(raw);
    this.last = result.status === 'ok' ? result.data : null;
    return result;
  }
  /** Writes one checkpoint for one logical transition. Returns false (and keeps playing) on failure. */
  checkpoint(run: RunState): boolean {
    if (run.terminalOutcome) return this.clear();
    const data = snapshotRun(run);
    return data ? this.write(data) : false;
  }
  /** Updates only the tutorial flags of the current checkpoint, leaving a battle opening untouched. */
  updateTutorial(tutorial: TutorialState): boolean {
    if (!this.last) return false;
    return this.write({ ...this.last, tutorial: { ...tutorial } });
  }
  /** Updates only the crew's posts in the current checkpoint, so one given mid-battle survives Continue. */
  updatePosts(crew: readonly { id: string; post?: number }[]): boolean {
    if (!this.last) return false;
    const saved = this.last.ship.crew.map(({ post: _, ...p }) => ({ ...p, ...savedPost(crew.find(q => q.id === p.id) ?? {}) }));
    return this.write({ ...this.last, ship: { ...this.last.ship, crew: saved } });
  }
  clear(): boolean {
    this.last = null;
    const storage = this.storage(); if (!storage) return false;
    try { storage.removeItem(this.key); return true; } catch (error) { this.lastError = describe(error); return false; }
  }
  current(): SaveData | null { return this.last ? structuredClone(this.last) : null; }
  private write(data: SaveData): boolean {
    const storage = this.storage(); if (!storage) return false;
    try { storage.setItem(this.key, JSON.stringify(data)); this.last = structuredClone(data); this.lastError = ''; return true; }
    catch (error) { this.lastError = describe(error); return false; }
  }
}
const describe = (error: unknown) => (error instanceof Error ? error.name || error.message : String(error)).slice(0, 80);

const SCREEN_LABEL: Record<SavedScreen, string> = { map: 'On the sea chart', encounter: 'Facing a choice', battle: 'In battle', port: 'In port' };
/** One-line preview for the Continue button; text only, rendered with textContent. */
export function describeSave(data: SaveData): { where: string; detail: string; battle: boolean } {
  const node = nodeAt(data.chart, data.currentNode)!;
  const crew = data.ship.crew.length;
  return {
    where: `${data.mutiny?.pending ? 'Facing a mutiny' : SCREEN_LABEL[data.screen]} · ${node.name}`,
    detail: `Depth ${node.depth} of 6 · Hull ${Math.ceil(data.ship.hull)}/${data.ship.maxHull} · ${data.gold} gold · ${crew} crew`,
    battle: data.screen === 'battle',
  };
}
