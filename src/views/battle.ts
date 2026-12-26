import { allocate, createCombat, makeShip, seeded, step, type System } from '../combat';
import { finalizeBoarding, moveCrewById, queueBoard, queueRetreat, stepBoarding, type ShipId } from '../boarding';
import {
  allHands, chooseBoard, chooseCancel, chooseRetreat, createCommandUI, makePost, selectCrew,
  selectSystem, syncCommands, tapRoom,
} from '../commands';
import { defaultEquipment, deriveModifiers } from '../equipment';
import type { FeatureAdapters } from '../contracts';
import { createPortStock } from '../port';

export type Camera = ShipId | 'sea';
export const shortNames = ['Cannons', 'Ward', 'Sails', 'Pumps', 'Cargo', 'Quarters'];
export const battleSeed = 61;
const features: FeatureAdapters = {
  boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) },
};

/** No run, save store, or clock here. Camera changes cannot consume simulation time or randomness. */
export class Duel {
  readonly combat;
  constructor(fullCrew = false) {
    const player = makeShip();
    if (fullCrew) {
      // Optional five-card layout check, with the same two recruits the port would offer.
      for (const item of createPortStock(battleSeed, 'preview').items) {
        if (item.recruit) player.crew.push(item.recruit);
      }
    }
    this.combat = createCombat(player, false, seeded(battleSeed), deriveModifiers(defaultEquipment()));
  }
  readonly ui = createCommandUI();
  camera: Camera = 'player';
  inspected: { ship: ShipId; room: number } | null = null;

  get selected() { return this.combat.player.crew.find(p => p.id === this.ui.selectedId); }
  look(camera: Camera) { this.camera = camera; this.inspected = null; }
  tick() { step(this.combat, .1); syncCommands(this.combat, this.ui); }
  pause() { this.combat.paused = true; }
  toggle() {
    if (this.combat.result) return;
    this.combat.paused = !this.combat.paused;
    this.inspected = null;
    this.ui.feedback = null;
  }
  clear() {
    Object.assign(this.ui, createCommandUI());
    this.inspected = null;
  }
  crew(id: string) {
    this.inspected = null;
    // The running roster is the entry point for fresh orders. A highlighted
    // walk or crossing can still belong to the last pirate we commanded.
    if (!this.combat.paused && this.ui.selectedId === id) this.clear();
    const result = selectCrew(this.combat, this.ui, id);
    if (result.ok && this.selected) this.look(this.selected.transit?.phase === 'crossing' ? 'sea' : this.selected.shipId);
    return result;
  }
  aim() {
    const result = selectSystem(this.combat, this.ui, 'cannons');
    if (result.ok && this.ui.mode === 'aim') this.look('enemy');
    return result;
  }
  board() {
    const result = chooseBoard(this.combat, this.ui);
    if (result.ok) this.look('enemy');
    return result;
  }
  cancel() { this.inspected = null; return chooseCancel(this.combat, this.ui); }
  retreat() { this.inspected = null; return chooseRetreat(this.combat, this.ui, features); }
  post() { this.inspected = null; return makePost(this.combat, this.ui); }
  recall() { this.inspected = null; return allHands(this.combat, this.ui, features); }
  power(system: System, delta: -1 | 1) {
    if (this.combat.result) return false;
    this.pause();
    return allocate(this.combat.player, system, delta);
  }
  // In Sea, tapping the Wayward while picking a landing spot must not
  // replace Board with a walk. Use the same inspection rules for labels and taps.
  roomContext(ship: ShipId, visibleId?: string | null) {
    if (this.combat.paused && this.ui.mode === 'board' && ship === 'player')
      return { ui: createCommandUI(), visible: null };
    return { ui: this.ui, visible: visibleId };
  }
  room(ship: ShipId, room: number, visibleId?: string | null) {
    if (this.camera !== 'sea' && ship !== this.camera) return;
    const { ui, visible } = this.roomContext(ship, visibleId);
    const result = tapRoom(this.combat, ui, ship, room, features, visible);
    this.inspected = result.kind === 'info' ? { ship, room } : null;
    return result;
  }
}
