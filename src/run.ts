import { clamp, makeShip, type Combat } from './combat';
import { generateChart, nodeAt, START } from './chart';
import type { FeatureAdapters, RunState } from './contracts';
import { createCrewMemory, createMutinyState, ensureRecords, recordBattle, recordEncounter, recordFogContact, recordLowMorale, type BattleLedger } from './crew-memory';
import { encounterAnswers, hullAfter } from './encounters';
export const FOG = { initialFront: -2, damage: 30, fatalContacts: 2 } as const;
export const REWARDS = { battle: 35, boss: 65, morale: 8 } as const;
export { encounters } from './encounters';
function baseRun(seed: number): RunState {
  return { seed, player: makeShip(), gold: 25, equipment: { weapon: 'roundshot', charms: [] }, chart: generateChart(seed), currentNode: START, activeVisit: null, clearedNodeIds: [START], journal: [], terminalOutcome: null, terminalReason: '', fogFront: FOG.initialFront, fogContacts: 0, screen: 'map', arrival: 0, pendingTransition: false, tutorial: { aim: false, hook: false }, memory: createCrewMemory(), mutiny: createMutinyState() };
}
export function createRun(seed: number): RunState {
  const run = baseRun(seed); ensureRecords(run); return run;
}
/** Stable per-visit battle seed (FNV-1a of the run seed and visit ID). */
export function visitSeed(seed: number, visitId: string): number {
  let hash = (0x811c9dc5 ^ seed) >>> 0;
  for (const char of visitId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return hash >>> 0;
}
export function endRun(run: RunState, outcome: 'win' | 'lose', reason: string) {
  run.terminalOutcome = outcome; run.terminalReason = reason; run.screen = 'end'; run.pendingTransition = false;
}
export type JumpPreview = { ok: false; reason: string } | { ok: true; nodeId: string; jumpCost: 1 | 2; nextFront: number; damage: number; contacts: number; fatal: boolean };
export function previewJump(run: RunState, nodeId: string): JumpPreview {
  if (run.mutiny?.pending && !run.terminalOutcome) return { ok: false, reason: 'Answer the crew first: a mutiny is brewing.' };
  if (run.screen !== 'map' || run.terminalOutcome || run.activeVisit || run.pendingTransition || !run.clearedNodeIds.includes(run.currentNode)) return { ok: false, reason: 'Resolve the current visit first.' };
  const edge = run.chart.edges.find(e => e.from === run.currentNode && e.to === nodeId);
  const node = nodeAt(run.chart, nodeId);
  if (!edge || !node || run.clearedNodeIds.includes(nodeId)) return { ok: false, reason: 'No passage from the current position.' };
  const nextFront = run.fogFront + edge.jumpCost;
  const damage = node.depth <= nextFront ? FOG.damage : 0;
  const contacts = run.fogContacts + (damage ? 1 : 0);
  return { ok: true, nodeId, jumpCost: edge.jumpCost, nextFront, damage, contacts, fatal: contacts >= FOG.fatalContacts || run.player.hull - damage <= 0 };
}
export function commitJump(run: RunState, nodeId: string) {
  const preview = previewJump(run, nodeId);
  if (!preview.ok) return preview;
  run.pendingTransition = true;
  const visitId = `${run.seed}:${++run.arrival}:${nodeId}`, kind = nodeAt(run.chart, nodeId)!.kind;
  run.activeVisit = { id: visitId, nodeId, ...(kind === 'battle' || kind === 'boss' ? { battleSeed: visitSeed(run.seed, visitId) } : {}) };
  run.currentNode = nodeId; run.fogFront = preview.nextFront; run.fogContacts = preview.contacts;
  run.player.hull = Math.max(0, run.player.hull - preview.damage);
  run.journal.push(`Sailed to ${nodeAt(run.chart, nodeId)!.name}. Fog +${preview.jumpCost}, front ${preview.nextFront}.${preview.damage ? ' Ghost armada contact: −30 hull.' : ''}`);
  if (preview.damage && !preview.fatal) recordFogContact(run);
  if (preview.fatal) endRun(run, 'lose', preview.contacts >= FOG.fatalContacts ? 'Overtaken by the ghost armada' : 'The ghost armada sank the Wayward');
  else { const kind = nodeAt(run.chart, nodeId)!.kind; run.screen = kind === 'boss' || kind === 'battle' ? 'battle' : kind === 'port' ? 'port' : 'encounter'; }
  run.pendingTransition = false;
  return preview;
}
/** `ledger` (optional) carries what each pirate lived through in the battle, for crew memories. */
export type VisitOutcome = { kind: 'encounter'; choice: number } | { kind: 'battle'; combat: Combat; ledger?: BattleLedger } | { kind: 'port' };
export function completeVisit(run: RunState, visitId: string, outcome: VisitOutcome, features: FeatureAdapters = {}): boolean {
  const visit = run.activeVisit;
  if (!visit || visit.id !== visitId || run.terminalOutcome || run.pendingTransition) return false;
  const node = nodeAt(run.chart, visit.nodeId)!;
  if (outcome.kind === 'encounter') {
    if (run.screen !== 'encounter' || !node.encounterId) return false;
    // Only an answer on offer counts: a special one whose requirement is unmet is refused, whatever the caller sends.
    const answer = encounterAnswers(run).find(a => a.index === outcome.choice);
    if (!answer?.affordable) return false;
    const { choice, unlock } = answer;
    run.gold += choice.gold; run.player.hull = hullAfter(run, choice);
    run.player.crew.forEach(p => p.morale = clamp(p.morale + choice.morale, 0, 100)); run.journal.push(answer.log);
    for (const p of unlock?.helpers ?? []) p.health -= choice.toll ?? 0;
    recordEncounter(run, choice);
  } else if (outcome.kind === 'battle') {
    const combat = outcome.combat;
    if (run.screen !== 'battle' || !['battle', 'boss'].includes(node.kind) || combat.player !== run.player || !combat.result || combat.ghost !== (node.kind === 'boss')) return false;
    if (combat.result === 'lose' || run.player.hull <= 0) { endRun(run, 'lose', `The Wayward sank to ${node.name}`); run.journal.push(run.terminalReason); return true; }
    // B's rescue/cleanup must happen before the canonical award and recovery.
    run.pendingTransition = true;
    features.boarding?.finalizeBoarding(combat);
    // Memories read the battle's end state before the victory recovery heals everyone.
    recordBattle(run, combat, outcome.ledger);
    const reward = node.kind === 'boss' ? REWARDS.boss : REWARDS.battle;
    run.gold += reward; run.player.crew.forEach(p => { p.health = 100; p.morale = clamp(p.morale + REWARDS.morale, 0, 100); });
    run.journal.push(`Sank ${node.name}. Plundered ${reward} gold.${features.boarding ? ' Rescued all owned crew to Cargo hold.' : ''}`);
  } else if (run.screen !== 'port' || node.kind !== 'port') return false;
  run.pendingTransition = false;
  recordLowMorale(run);
  run.clearedNodeIds.push(node.id); run.activeVisit = null; run.screen = 'map';
  if (run.player.hull <= 0) endRun(run, 'lose', 'The haunted reef claimed the Wayward');
  else if (node.kind === 'boss') endRun(run, 'win', 'The Pale Sovereign is gone. Dawn belongs to your crew.');
  return true;
}
export function initializePort(run: RunState, features: FeatureAdapters): boolean {
  if (run.screen !== 'port' || !run.activeVisit || !features.port) return false;
  if (run.activeVisit.stock === undefined) run.activeVisit.stock = features.port.createPortStock(run.seed, run.currentNode);
  return true;
}
