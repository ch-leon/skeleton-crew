/**
 * Developer command: `npm run benchmark [-- options]`
 *   --seeds A-B        inclusive seed range (default 1-100)
 *   --policy a,b       subset of policy IDs (default: all)
 *   --repeat N         run the whole benchmark N times and require identical output (default 2)
 *   --json             print machine-readable JSON instead of the text table
 *   --no-targets       leave out the TARGETING COMPARISON (single fights, one per enemy room aimed at)
 *   --no-sickbay       leave out the SICK BAY COMPARISON (hiding in Quarters, and resting the badly hurt)
 *   --items            also run the clearly labelled ISOLATED ITEM comparison
 * Output format and recorded baselines: docs/BENCHMARK.md.
 */
import { BENCHMARK, POLICIES, formatSickBay, formatSummaries, formatTargeting, runBenchmark, runIsolatedItems, runSickBay, runTargeting, seedRange } from '../src/benchmark';

declare const process: { argv: string[]; exitCode?: number };
const args = process.argv.slice(2);
const option = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const [first, last] = (option('--seeds') ?? `${BENCHMARK.seeds[0]}-${BENCHMARK.seeds[1]}`).split('-').map(Number);
const ids = option('--policy')?.split(',');
const policies = ids ? POLICIES.filter(p => ids.includes(p.id)) : POLICIES;
const repeat = Math.max(1, Number(option('--repeat') ?? 2));
const seeds = seedRange(first, last ?? first);
if (!policies.length || seeds.some(s => !Number.isInteger(s))) { console.error('Unknown policy or bad seed range'); process.exitCode = 2; }
else {
  const started = Date.now();
  const runs = Array.from({ length: repeat }, () => ({ summaries: runBenchmark(seeds, policies), targeting: args.includes('--no-targets') ? null : runTargeting(seeds), sickBay: args.includes('--no-sickbay') ? null : runSickBay(seeds) }));
  const identical = runs.every(r => JSON.stringify(r) === JSON.stringify(runs[0]));
  const items = args.includes('--items') ? runIsolatedItems(seeds) : null;
  if (args.includes('--json')) console.log(JSON.stringify({ seeds: [seeds[0], seeds.at(-1)], dt: BENCHMARK.dt, maxSeconds: BENCHMARK.maxSeconds, repeat, identical, ...runs[0], isolatedItems: items }, null, 2));
  else {
    console.log(`Skeleton Crew combat benchmark · seeds ${seeds[0]}-${seeds.at(-1)} · dt ${BENCHMARK.dt}s · limit ${BENCHMARK.maxSeconds}s/fight · AI on · first-listed route · first affordable choice · no purchases`);
    console.log(formatSummaries(runs[0].summaries));
    if (runs[0].targeting) console.log('\n' + formatTargeting(runs[0].targeting));
    if (runs[0].sickBay) console.log('\n' + formatSickBay(runs[0].sickBay));
    if (items) for (const { item, summary } of items) console.log('\n' + formatSummaries([summary], `ISOLATED ITEM TEST (fixture wallet, not a full run) · ${item}`));
    console.log(`\nRepeat check: ${identical ? 'identical' : 'DIFFERENT'} across ${repeat} run(s) · ${((Date.now() - started) / 1000).toFixed(1)}s`);
  }
  if (!identical) process.exitCode = 1;
}
