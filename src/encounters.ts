/**
 * Encounter catalog and the rules for answering one (#48).
 *
 * Every encounter lists two ordinary choices first, at least one of them free,
 * then any special answers. A special answer names what it `requires`: a trait,
 * a piece of equipment, or a bond between two pirates aboard. The captain sees
 * at most one, third, and never sees one they do not qualify for.
 *
 * `encounterAnswers` is the only place that decides what is on offer. The
 * dialog renders it and `completeVisit` accepts nothing outside it. It is pure
 * and reads only checkpointed state, so a reload shows the same answers.
 *
 * To add an encounter: append special answers after the ordinary ones. Indexes
 * identify a choice, so keep the order of existing entries.
 */
import { clamp, type Pirate, type Trait } from './combat';
import { nodeAt, type EncounterId } from './chart';
import type { RunState } from './contracts';
import { encounterMemory, LOYALTY_DELTA, tiesOf } from './crew-memory';
import { CHARMS, WEAPONS, type CharmId, type WeaponId } from './equipment';

export type Requirement =
  | { kind: 'trait'; trait: Exclude<Trait, 'None'> }
  | { kind: 'item'; item: WeaponId | CharmId }
  | { kind: 'bond' };
export interface Choice {
  /** In a special answer, `{who}` in the title and log becomes the pirate, pair or item used. */
  title: string; log: string;
  gold: number; hull: number; morale: number;
  requires?: Requirement;
  /** Health each helping pirate pays. They must have more than this to offer their help. */
  toll?: number;
}
export interface Encounter { title: string; text: string; choices: Choice[] }
export const encounters: Record<EncounterId, Encounter> = {
  'drowned-bell': { title: 'A debt to the deep', text: 'A bronze bell tolls beneath the waves. A soaked hand offers you a purse. “A little luck, captain. All it costs is a little courage.”', choices: [
    { title: 'Take the drowned gold', gold: 25, hull: 0, morale: -12, log: 'Took the drowned gold. The bell still rings in our dreams.' },
    { title: 'Give the dead their due', gold: -10, hull: 0, morale: 15, log: 'Paid our respects to the drowned. The crew stood a little taller.' },
    { title: 'Let {who} take the toll alone', gold: 15, hull: 0, morale: 0, toll: 25, requires: { kind: 'trait', trait: 'Witch-touched' }, log: '{who} answered the drowned bell and took its toll alone. The rest of us never heard it ring.' },
    { title: 'Have {who} shoot the bell loose', gold: 30, hull: -20, morale: 0, requires: { kind: 'trait', trait: 'Gunner' }, log: '{who} shot the drowned bell off its chain. We hauled up the bronze, and the wreck beneath clawed our keel.' },
    { title: 'Send {who} down together', gold: 10, hull: 0, morale: 8, toll: 20, requires: { kind: 'bond' }, log: '{who} dived to the drowned bell on one line and came up together, half frozen, with silver in their fists.' },
  ] },
  'widows-passage': { title: 'The ferryman’s price', text: 'A boatman with no face blocks Widow’s Passage. “Pay for safe water,” he whispers, “or let your keel pay for you.”', choices: [
    { title: 'Pay the ferryman', gold: -20, hull: 20, morale: 8, log: 'Paid the faceless ferryman. He guided us through the teeth of the reef.' },
    { title: 'Run the haunted reef', gold: 20, hull: -18, morale: -10, log: 'Ran the haunted reef and plundered a wreck. The sea took its share.' },
    { title: 'Let {who} tend the ferryman', gold: 0, hull: 10, morale: 5, toll: 30, requires: { kind: 'trait', trait: 'Mender' }, log: '{who} closed the ferryman’s old wounds and caught his chill doing it. He asked no coin for the safe water.' },
    { title: 'Mend the keel with the {who}', gold: 0, hull: 28, morale: -8, requires: { kind: 'item', item: 'shipwrights-knot' }, log: 'Hung the Wayward off the reef with the {who} and mended her keel all night. The crew has had warmer work.' },
  ] },
};

/** What satisfies a special answer: the pirates who help (none for equipment) and how to say so. */
export interface Unlock { helpers: Pirate[]; who: string; reason: string }
const TRAIT_ICON: Record<Exclude<Trait, 'None'>, string> = { Gunner: '✹', Mender: '✚', 'Witch-touched': '◇' };
type CrewState = Pick<RunState, 'player' | 'memory' | 'equipment'>;

/** Checks a choice's requirement against the ship as it is now. Null when unmet (or when there is none to meet). */
export function unlockFor(run: CrewState, choice: Pick<Choice, 'requires' | 'toll'>): Unlock | null {
  const need = choice.requires; if (!need) return null;
  if (need.kind === 'item') {
    if (run.equipment.weapon !== need.item && !run.equipment.charms.includes(need.item)) return null;
    const who = { ...WEAPONS, ...CHARMS }[need.item].name;
    return { helpers: [], who, reason: `⚒ ${who} aboard` };
  }
  const fit = run.player.crew.filter(p => p.health > (choice.toll ?? 0));
  if (need.kind === 'trait') {
    const p = fit.find(x => x.trait === need.trait);
    return p ? { helpers: [p], who: p.name, reason: `${TRAIT_ICON[need.trait]} ${p.name} can help` } : null;
  }
  // Old memories fade one pirate at a time, so one side remembering the bond is enough, unless the other now holds a grudge.
  const tie = (a: Pirate, b: Pirate) => tiesOf(run, a.id).find(t => t.with === b.id)?.kind;
  for (const [i, a] of fit.entries()) for (const b of fit.slice(i + 1)) {
    const ties = [tie(a, b), tie(b, a)];
    if (!ties.includes('bond') || ties.includes('grudge')) continue;
    const who = `${a.name} and ${b.name}`;
    return { helpers: [a, b], who, reason: `∞ ${who}, bonded` };
  }
  return null;
}

export interface Answer { index: number; choice: Choice; unlock: Unlock | null; title: string; effect: string; log: string; affordable: boolean }
/** The answers this captain has at the encounter they are facing: the two ordinary ones, then at most one special. */
export function encounterAnswers(run: RunState): Answer[] {
  const id = run.activeVisit && nodeAt(run.chart, run.activeVisit.nodeId)?.encounterId;
  if (!id) return [];
  const all = encounters[id].choices.map((choice, index) => describe(run, choice, index, unlockFor(run, choice)));
  const ordinary = all.filter(a => !a.choice.requires), special = all.filter(a => a.unlock);
  // Something earned on this voyage beats a trait. Equals take turns, so the same waters offer something new next time.
  const earned = special.filter(a => a.choice.requires!.kind !== 'trait'), pool = earned.length ? earned : special;
  return pool.length ? [...ordinary, pool[(run.seed + Math.floor(run.arrival / 2)) % pool.length]] : ordinary;
}
function describe(run: RunState, choice: Choice, index: number, unlock: Unlock | null): Answer {
  const fill = (text: string) => text.replace(/\{who\}/g, () => unlock?.who ?? '');
  return { index, choice, unlock, title: fill(choice.title), log: fill(choice.log), effect: effectText(run, choice, unlock), affordable: run.gold + choice.gold >= 0 };
}
/** The hull after a choice, within the ship's limits. */
export const hullAfter = (run: Pick<RunState, 'player'>, choice: Pick<Choice, 'hull'>) => clamp(run.player.hull + choice.hull, 0, run.player.maxHull);
const signed = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n)}`;
/** Worded from the numbers the rules apply, including a repair cut short by a full hull. */
function effectText(run: RunState, choice: Choice, unlock: Unlock | null): string {
  const parts: string[] = [], after = hullAfter(run, choice), memory = encounterMemory(choice);
  if (choice.gold) parts.push(`${signed(choice.gold)} gold`);
  if (choice.hull > 0) {
    const gain = Math.round((after - run.player.hull) * 10) / 10;
    parts.push(gain <= 0 ? 'hull already full' : `+${gain} hull${gain < choice.hull ? ' (then full)' : ''}`);
  } else if (choice.hull < 0) parts.push(`${signed(choice.hull)} hull${after <= 0 ? ' (sinks the Wayward)' : ''}`);
  if (choice.morale) parts.push(`${signed(choice.morale)} morale`);
  if (choice.toll && unlock) parts.push(`${unlock.who} −${choice.toll} health${unlock.helpers.length > 1 ? ' each' : ''}`);
  if (memory) parts.push(`${LOYALTY_DELTA[memory] < 0 ? '−' : '+'}loyalty`);
  return parts.join(' · ');
}
