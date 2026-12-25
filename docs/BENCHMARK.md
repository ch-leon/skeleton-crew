# Combat balance benchmark

A repeatable full-voyage benchmark for judging balance changes (issue #15). It is a
developer command, separate from the fast unit suite.

```sh
npm run benchmark                                  # seeds 1–100, every policy, run twice
npm run benchmark -- --seeds 1-20 --policy original-stations,threat-response
npm run benchmark -- --repeat 1 --json > out.json  # machine-readable
npm run benchmark -- --items                       # adds the ISOLATED ITEM comparison
```

`npm test` only runs a two-seed slice (`src/benchmark.test.ts`) to keep the runner
and policies deterministic.

## Setup (identical for every voyage)

- `createRun(seed)` for seeds **1–100**, plus one separate `seeded(seed)` stream shared by
  all of that voyage's battles (`createCombat(run.player, boss, rng, deriveModifiers(run.equipment))`).
- Route: the **first-listed passage** from every node (`passages(chart, node)[0]`, always a
  normal +1 jump). Encounters: the **first affordable choice**. Port: leave with **no purchases**.
- Battles: the initial Cannons target is kept, the enemy boarding AI is on, policy orders go
  through the normal command API (`routeRoomOrder`, power through `allocate`) on the opening
  pause, then the battle resumes and steps by **0.1 s up to 1,200 active seconds**. Fights that
  reach the limit count as **timeouts**, separately from wins and losses.
- Battles settle through `completeVisit`, including the boarding rescue and rewards.
- No forced victories, edited edges or artificial wallets in full runs. The only fixture is
  the `--items` comparison, labelled **ISOLATED ITEM TEST** everywhere it is printed: the item
  is bought at the anchorage with a fixture wallet (then the wallet is restored) and the voyage
  is played with the original-stations policy.
- The whole benchmark runs twice (`--repeat 2` by default) and the command fails if the two
  outputs differ.

## Policies

| ID | Orders on each opening pause |
| --- | --- |
| `no-orders` | None. |
| `rook-only` | Rook → Cannons. |
| `original-stations` | Rook → Cannons, Nell → Bilge pumps, Vesper → Ward-witch. |
| `rook-nell` | Rook and Nell together in Cannons (Vesper is not ordered). |
| `rook-nell-power` | As `rook-nell`, then power 3 Cannons / 3 Ward (Sails and Pumps freed first). |
| `threat-response` | Rook → Cannons. Before every step it reacts to **visible** threats only: an enemy hook attached or crossing towards a room, a boarder in a room, or visible fire, breach or deep water. The nearest free pirate (stable-ID tie-break, Rook only leaves Cannons for a Cannons threat) pauses, is ordered there and the battle resumes. Pirates return to their post when the threat clears. |
| `brace-broadside` | As `original-stations`. When the enemy marks a room nobody covers, the pirate whose post does not charge a system (Nell) runs there and braces, puts out any fire or breach in that room, then returns to the pumps. Rook and Vesper never leave their posts. |

## Output format

```
FULL VOYAGES
policy                                             voyages  win lose  t/o
...
policy / stage                                                 fights  win lose  t/o   secs  hull-  capt  hazard  calm  incap
```

Stages: **opening** (the first battle, depth 2), **second** (the depth-4 Black Fin, reached only
when the first-listed route passes it) and **boss**. Per stage:

- `fights` reached, `win`, `lose`, `t/o` (timeouts at 1,200 s)
- `secs` mean active seconds, `hull-` mean hull lost in the fight
- `capt` player rooms captured by boarders (total transitions to captured)
- `hazard` mean active second of the first hazard (fire, breach, capture progress or a boarder aboard); `calm` fights with no hazard
- `incap` player crew incapacitations (total)
- `fires` mean number of times a player room caught fire or was breached (including spread; new in #43)

`--json` emits the same summaries (`summaries[]`, `stages.opening|second|boss`) plus the seed
range, step, limit, repeat count and the `identical` repeat check.

## Baseline at 03c14f9 (Round 2, before Round 3 changes)

Recorded from a worktree at `03c14f9` with these benchmark files copied in. The historical
voyage wins (0 / 93 / 100 for no orders, Rook only, original stations) reproduce exactly.

```
Skeleton Crew combat benchmark · seeds 1-100 · dt 0.1s · limit 1200s/fight · AI on · first-listed route · first affordable choice · no purchases
FULL VOYAGES
policy                                             voyages  win lose  t/o
No orders                                              100    0  100    0
Rook only (Cannons)                                    100   93    7    0
Original stations                                      100  100    0    0
Rook + Nell at Cannons                                 100   90   10    0
Rook + Nell at Cannons + power 3 Cannons / 3 Ward      100  100    0    0
Rook at Cannons + defend visible threats               100  100    0    0

policy / stage                                                 fights  win lose  t/o   secs  hull-  capt  hazard  calm  incap
No orders · opening                                               100  100    0    0  221.8    0.0     0     7.1     0      0
No orders · second                                                 37    0   37    0  490.6  180.0    37     7.1     0      0
No orders · boss                                                   63    0   63    0  344.5  180.0    63     7.1     0      0
Rook only (Cannons) · opening                                     100  100    0    0  221.8    0.0     0     7.1     0      0
Rook only (Cannons) · second                                       37   37    0    0  222.6   32.8     0     7.1     0      0
Rook only (Cannons) · boss                                        100   93    7    0  302.0  125.0     0     7.1     0      0
Original stations · opening                                       100  100    0    0  221.8    0.0     0     7.1     0      0
Original stations · second                                         37   37    0    0  222.2    0.0     0     7.1     0      0
Original stations · boss                                          100  100    0    0  302.8   63.6     0     7.1     0      0
Rook + Nell at Cannons · opening                                  100  100    0    0  219.7    0.0     0     7.1     0      0
Rook + Nell at Cannons · second                                    37   37    0    0  220.4   29.7     0     7.1     0      0
Rook + Nell at Cannons · boss                                     100   90   10    0  299.9  120.4     0     7.1     0      0
Rook + Nell at Cannons + power 3 Cannons / 3 Ward · opening       100  100    0    0  139.6    0.0     0     7.1     0      0
Rook + Nell at Cannons + power 3 Cannons / 3 Ward · second         37   37    0    0  140.0    0.0     0     7.1     0      0
Rook + Nell at Cannons + power 3 Cannons / 3 Ward · boss          100  100    0    0  183.5   36.0     0     7.1     0      0
Rook at Cannons + defend visible threats · opening                100  100    0    0  221.8    0.0     0     7.1     0      0
Rook at Cannons + defend visible threats · second                  37   37    0    0  222.4   21.1     0     7.1     0      0
Rook at Cannons + defend visible threats · boss                   100  100    0    0  301.6   89.3     0     7.1     0      0

Repeat check: identical across 2 run(s)
```

ISOLATED ITEM TEST at 03c14f9 (fixture wallet, not a full run; original stations, seeds 1–100):

| Item | Voyage wins | Boss secs | Boss hull lost |
| --- | --- | --- | --- |
| none | 100 | 302.8 | 63.6 |
| recruit-gunner | 100 | 303.4 | 57.5 |
| recruit-mender | 100 | 303.4 | 57.5 |
| chainshot | 100 | 463.5 | 114.4 |
| shipwrights-knot | 100 | 303.0 | 63.2 |
| witchglass | 100 | 303.6 | 56.4 |

### Reading the baseline

- Every voyage-ending loss without orders comes from the **second** fight: the Round 2 rescue left
  the crew in Cargo hold, so the empty Cannons were captured shortly after Resume (37 + 63 captures).
- Three power each to Cannons and Ward is a **dominant allocation**: 100 wins and about 37% shorter fights.
- **Chainshot is a weak purchase** under the default target: boss fights take about 50% longer and
  cost nearly twice the hull. Recruits start in Quarters and barely change the result unless ordered.
- The opening fight never costs hull with default power: the enemy's 8-damage broadside is fully
  absorbed by a 12-point ward that recharges between shots.

## After Round 3 (#13 station restore)

See the section appended below when this branch's benchmark is recorded.

## Aimed broadsides and bracing (#43)

Recorded on `feat/issue-43-broadside-warning`, seeds 1–100, run twice with identical output. All
seven policies still win all 100 voyages, and the opening and second fights are unchanged (no hull
lost), so only the boss rows are listed.

```
policy / stage                                                 fights  win lose  t/o   secs  hull-  capt  hazard  calm  incap  fires
No orders · boss                                                  100  100    0    0  303.6   62.6     0     7.1     0      0   11.5
Rook only (Cannons) · boss                                        100  100    0    0  303.6   62.6     0     7.1     0      0   11.5
Original stations · boss                                          100  100    0    0  303.6   62.6     0     7.1     0      0   11.5
Rook + Nell at Cannons · boss                                     100  100    0    0  297.5   70.0     0     7.1     0      0   12.7
Rook + Nell at Cannons + power 3 Cannons / 3 Ward · boss          100  100    0    0  183.3    0.0     0     7.1     0      0    0.0
Rook at Cannons + defend visible threats · boss                   100  100    0    0  302.3   52.1     0     7.1     0      0    4.5
Original stations + brace the marked room · boss                  100  100    0    0  302.5   44.4     0     7.1     0      0    3.4
```

Boss fights before (main at 5b54796) and after. The "before" fire counts were measured on main with
the same counting rule:

| Policy | Hull lost before | after | Fires/breaches before | after |
| --- | --- | --- | --- | --- |
| Original stations | 62.8 | 62.6 | 12.9 | 11.5 |
| Rook + Nell at Cannons | 71.8 | 70.0 | not measured | 12.7 |
| Rook at Cannons + defend visible threats | 52.8 | 52.1 | 5.5 | 4.5 |
| Original stations + brace the marked room | n/a | **44.4** | n/a | **3.4** |

- **Why existing rows moved:** the target is now drawn 4 s before the shot, so later rolls come out
  in a different order. Pirates standing at their stations also brace those rooms without an order.
- **Bracing against fixed stations, seed by seed:** less hull lost on 87 of 100 seeds (equal on 8),
  and fewer fires and breaches on 91 (equal on 9).
- **What the gain is made of:** with the brace odds switched off, the same policy still loses 44.4
  hull but suffers 6.6 fires and breaches. The hull saving therefore comes from the *warning*: Nell is
  already in the room and puts the fire out at once. Halving the odds is what cuts 6.6 to 3.4.
- Most boss hull loss is the shot itself, which bracing does not reduce. Only ward and dodge do.
- Three power each to Cannons and Ward still loses no hull at all, so the warning does not matter to
  that allocation. Tuning the pressure belongs to #16.

## Walking room by room (#46)

Recorded on `feat/issue-46-room-walking`, seeds 1–100, run twice with identical output, against main at
832e26c. Every policy still wins all 100 voyages, with no captures, no incapacitations and no timeouts.
The opening and second fights still cost no hull; the five policies that keep only Rook at Cannons finish
them 0.3 s sooner (221.8 → 221.5 s).

Boss fights:

| Policy | Seconds before | after | Hull lost before | after | Fires/breaches before | after |
| --- | --- | --- | --- | --- | --- | --- |
| No orders, Rook only, Original stations (identical) | 303.6 | 300.4 | 62.6 | 61.8 | 11.5 | 11.5 |
| Rook + Nell at Cannons | 297.5 | 297.5 | 70.0 | 70.0 | 12.7 | 12.7 |
| Rook + Nell at Cannons + power 3 / 3 | 183.3 | 183.3 | 0.0 | 0.0 | 0.0 | 0.0 |
| Rook at Cannons + defend visible threats | 302.3 | 302.0 | 52.1 | 53.8 | 4.5 | 4.5 |
| Original stations + brace the marked room | 302.5 | 302.3 | 44.4 | 44.9 | 3.4 | 3.3 |

- **What moved the fixed-station rows:** the enemy raider. Badly hurt, they fall back from Cannons to Cargo
  hold to escape. They used to stay in Cannons for that whole 2.4 s. Now they are in Ward-witch for the
  second half, so Rook is back on the guns 1.2 s sooner (18.8 s of fighting per boss fight, was 20.0) and
  Vesper loses 1.2 s of ward work. With Rook and Nell both at Cannons no raider gets home, and boss hull
  loss is unchanged on every seed.
- **Size against the noise:** seed by seed, the mean change in boss hull loss is −0.8 ± 0.9 for fixed
  stations, +1.7 ± 0.6 for `threat-response` and +0.5 ± 0.5 for `brace-broadside` (± is one standard error).
  Only `threat-response` is clearly different: about 1.7 hull out of 180.
- **What the benchmark does not show:** these policies never board or deliberately pick a way round a fire,
  which is where a captain will notice the change most. `src/movement.test.ts` covers those rules.
