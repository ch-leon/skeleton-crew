/**
 * What each enemy pirate aboard their own ship should be doing (#47). `enemyJobs` is pure: the 2 s decision
 * clock in `boarding.ts` calls it, stores the answer on each pirate and gives the walking orders.
 *
 * Every open job has a weight and is for one pirate. The heaviest are filled first, each by the nearest pirate
 * who can take it. Whoever already has a job of that weight keeps it, so only something strictly heavier ever
 * moves them; that, and the gap between the "start" and "done" levels in `UPKEEP`, is what stops dithering.
 */
import { conscious, occupants } from './boarding';
import { postOf, ROOM_NAMES, SYSTEMS, type Combat, type Pirate, type Room } from './combat';
import { AVOID, roomDistance } from './movement';

export type Duty = 'repel' | 'fire' | 'breach' | 'repair' | 'post';
/** `rest` has no weight: it is what a badly hurt pirate does when their post is burning or flooded. */
export type JobKind = Duty | 'rest';
export interface Job { kind: JobKind; room: number }
/** How much each duty matters; only the order counts, and equal weights never pull anyone off a job. */
export type DutyWeights = Readonly<Record<Duty, number>>;
/** The shared order. An enemy with its own temper (#27) passes its own weights to `enemyJobs`. */
export const DUTY_WEIGHTS: DutyWeights = { repel: 5, fire: 4, breach: 3, repair: 2, post: 1 };
export const UPKEEP = {
  /** A cannon hit starts a fire of 0.35 and a breach of 0.4; these leave out embers and spread that die down alone. */
  fire: .25, breach: .2,
  /** A system room below `broken` needs hands, and gets them until it is back to `mended`. */
  broken: 50, mended: 90,
  /** Below this health a pirate does not walk into a room that would hurt them. */
  hurt: 30, drowning: .7,
} as const;

const harmful = (r: Room) => r.fire > AVOID.fire || r.water > UPKEEP.drowning;
const byId = (a: Pirate, b: Pirate) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const same = (a: Job, b: Job | undefined) => a.kind === b?.kind && a.room === b.room;

/** Whether a room needs this upkeep. Work under way goes on until it is finished. */
function needed(duty: 'fire' | 'breach' | 'repair', r: Room, room: number, underWay: boolean): boolean {
  if (duty === 'fire') return underWay ? r.fire > 0 : r.fire >= UPKEEP.fire;
  if (duty === 'breach') return underWay ? r.breach > 0 : r.breach >= UPKEEP.breach;
  return room < SYSTEMS.length && r.health < (underWay ? UPKEEP.mended : UPKEEP.broken);
}

/**
 * One job for each conscious enemy pirate aboard their own ship. A pirate with a boarding order is left out
 * unless they are the best one to meet a boarder.
 */
export function enemyJobs(c: Combat, weights: DutyWeights = DUTY_WEIGHTS): Map<Pirate, Job> {
  const aboard = occupants(c, 'enemy').filter(conscious), rooms = c.enemy.rooms;
  const crew = aboard.filter(p => p.faction === 'enemy').sort(byId), jobs = new Map<Pirate, Job>();
  const invaded = new Set(aboard.filter(p => p.faction === 'player').map(p => p.room));
  const current = new Map(crew.filter(p => !p.transit).map((p): [Pirate, Job] => [p, p.job ?? { kind: 'post', room: postOf(p) }]));

  const open: (Job & { kind: Duty; owner?: Pirate })[] = [];
  rooms.forEach((r, room) => {
    // A room with a boarder in it is a fight first; nobody can work there until it is won.
    if (invaded.has(room)) { open.push({ kind: 'repel', room }); return; }
    // One pirate sees to everything in a room, so it asks for one: for its heaviest need, or the one in hand.
    const inHand = (kind: Duty) => [...current.values()].some(job => same({ kind, room }, job));
    const needs = (['fire', 'breach', 'repair'] as const).filter(kind => needed(kind, r, room, inHand(kind)))
      .sort((a, b) => weights[b] - weights[a] || Number(inHand(b)) - Number(inHand(a)));
    if (needs.length) open.push({ kind: needs[0], room });
  });
  for (const p of crew) open.push({ kind: 'post', room: postOf(p), owner: p });

  const hurt = (p: Pirate) => p.health < UPKEEP.hurt;
  const can = (p: Pirate, job: typeof open[number]) => (!job.owner || job.owner === p)
    && (!p.transit || job.kind === 'repel')
    && (job.kind === 'repel' || !hurt(p) || p.room === job.room || !harmful(rooms[job.room]));
  // The hurt meet a boarder only when nobody fitter is free. Then the nearest, then whoever has no hook to drop.
  const order = (p: Pirate, job: Job) => [job.kind === 'repel' && hurt(p) ? 1 : 0, roomDistance(p.room, job.room), p.transit ? 1 : 0];
  for (const weight of [...new Set(open.map(job => weights[job.kind]))].sort((a, b) => b - a)) {
    const tier = open.filter(job => weights[job.kind] === weight);
    const take = (p: Pirate, job: Job) => { jobs.set(p, { kind: job.kind, room: job.room }); tier.splice(tier.indexOf(job as typeof open[number]), 1); };
    for (const p of crew) {
      const kept = jobs.has(p) ? undefined : tier.find(job => same(job, current.get(p)) && can(p, job));
      if (kept) take(p, kept);
    }
    for (;;) {
      let best: { p: Pirate; job: Job; rank: number[] } | undefined;
      for (const p of crew) if (!jobs.has(p)) for (const job of tier) {
        if (!can(p, job)) continue;
        const rank = order(p, job), d = best ? rank.map((n, i) => n - best!.rank[i]).find(n => n !== 0) ?? 0 : -1;
        if (d < 0) best = { p, job, rank };
      }
      if (!best) break;
      take(best.p, best.job);
    }
  }
  // Nothing they can safely do: wait here, or in the nearest room that will not hurt them.
  for (const p of crew) if (!jobs.has(p) && !p.transit) {
    const safe = rooms.map((_, room) => room).filter(room => !harmful(rooms[room])).sort((a, b) => roomDistance(p.room, a) - roomDistance(p.room, b) || a - b);
    jobs.set(p, { kind: 'rest', room: safe[0] ?? p.room });
  }
  return jobs;
}

/** An enemy pirate's job for display, or null when they are down, abroad or boarding. */
export function jobOf(p: Pirate): Job | null {
  return p.faction !== 'enemy' || p.shipId !== 'enemy' || p.transit || !conscious(p) ? null : p.job ?? { kind: 'post', room: postOf(p) };
}
/** "putting out a fire in Ward-witch". */
export function jobText({ kind, room }: Job): string {
  const where = ROOM_NAMES[room];
  switch (kind) {
    case 'repel': return `fighting boarders in ${where}`;
    case 'fire': return `putting out a fire in ${where}`;
    case 'breach': return `sealing a breach in ${where}`;
    case 'repair': return `repairing ${where}`;
    case 'post': return `on duty in ${where}`;
    case 'rest': return `badly hurt, resting in ${where}`;
  }
}
/** Enemy pirates who have left the room they are posted to, for the captain deciding where to raid. */
export function openPosts(c: Combat): { pirate: Pirate; post: number; job: Job }[] {
  const manned = new Set(occupants(c, 'enemy').filter(p => p.faction === 'enemy' && conscious(p)).map(p => p.room));
  return c.enemy.crew.flatMap(p => {
    const job = jobOf(p), post = postOf(p);
    return job && job.room !== post && !manned.has(post) ? [{ pirate: p, post, job }] : [];
  });
}
