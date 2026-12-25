# Combat balance benchmark

A repeatable full-voyage benchmark for judging balance changes (issue #15). It is a
developer command, separate from the fast unit suite.

```sh
npm run benchmark                                  # seeds 1–100, every policy, run twice
npm run benchmark -- --seeds 1-20 --policy original-stations,threat-response
npm run benchmark -- --repeat 1 --json > out.json  # machine-readable
npm run benchmark -- --items                       # adds the ISOLATED ITEM comparison
npm run benchmark -- --no-targets                  # leaves out the TARGETING COMPARISON
npm run benchmark -- --no-sickbay                  # leaves out the SICK BAY COMPARISON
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

`--json` emits the same summaries (`summaries[]`, `stages.opening|second|boss`, `targeting[]`, `sickBay[]`) plus the seed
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

## Targeting comparison (#47)

No voyage policy ever moves the cannons off the enemy Cannons, so the tables above cannot show whether aim
matters. This separate section does. It is printed after the voyages, is covered by the same repeat check,
and changes none of the policy rows.

- Single fights, not voyages: a fresh ship, original stations, enemy boarding on, no boarding by the player.
- The cannons stay on one enemy room for the whole fight. Each of the six rooms meets the same seeds, against
  the raider (two enemy pirates) and the boss (three).
- `target%` and `guns%` are the mean condition of the room aimed at and of the enemy Cannons. `open%` is the
  share of the fight with no enemy pirate standing in the enemy Cannons, and `longest` its longest spell in
  seconds. `vs Cannons` is the seed-by-seed difference in `open%` from aiming at Cannons, ± one standard
  error. `fire s` is room-seconds of fire with nobody there to fight it.

## Enemy crew leave their posts (#47)

Recorded on `feat/issue-47-enemy-repairs`, seeds 1–100, run twice with identical output, against main at f385d60.

**Voyages: no change at all.** All 21 policy rows are identical to the baseline, digit for digit, and all seven
policies still win 100 of 100. Every one of them aims at the enemy Cannons, where Keel stands: Keel puts out
those fires and mends that room without leaving, exactly as before.

**Aim somewhere else and it matters now.**

```
fight / enemy room aimed at        fights  win   secs  hull-  shots/m  target%  guns%  open%   vs Cannons  longest  fire s
Raider · Cannons                      100  100  221.5    0.0     2.98     95.5   95.5    0.0            -      0.0     0.0
Raider · Ward-witch                   100  100  208.7    0.2     2.87     72.6  100.0   38.1  +38.1 ± 0.4     32.1     7.0
Raider · Sails                        100  100  221.5    0.5     2.98     72.7  100.0   41.8  +41.8 ± 0.6     34.6    11.6
Raider · Bilge pumps                  100  100  221.5    0.5     2.98     70.9  100.0   46.3  +46.3 ± 0.5     34.0     7.3
Raider · Cargo hold                   100  100  221.5    0.5     2.98     40.5  100.0   28.4  +28.4 ± 0.8      9.4    14.5
Raider · Quarters                     100  100  221.5    0.5     2.98     37.6  100.0   38.0  +38.0 ± 1.0     15.7    20.2
Boss · Cannons                        100  100  302.9   61.8     3.37     95.0   95.0    0.0            -      0.0     0.0
Boss · Ward-witch                     100  100  300.3   70.2     3.54     95.1  100.0    0.0   +0.0 ± 0.0      0.0     0.0
Boss · Sails                          100  100  300.3   70.6     3.56     73.2  100.0    0.0   +0.0 ± 0.0      0.0    10.9
Boss · Bilge pumps                    100  100  302.4   74.5     3.56     71.2  100.0   45.1  +45.1 ± 0.6     34.2    10.7
Boss · Cargo hold                     100  100  302.2   74.2     3.56     33.9  100.0    0.0   +0.0 ± 0.0      0.0    13.1
Boss · Quarters                       100  100  301.9   74.2     3.55     31.2  100.0    0.0   +0.0 ± 0.0      0.0    20.6
```

The same comparison on main before the change. The enemy Cannons were never left in any fight:

| Aimed at | Raider: secs before → after | Room condition | Unattended fire, s | Cannons open | Boss: secs | Room condition | Unattended fire, s | Cannons open |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Cannons | 221.5 → 221.5 | 95.5 → 95.5 | 0 → 0 | 0 → 0% | 302.9 → 302.9 | 95.0 → 95.0 | 0 → 0 | 0 → 0% |
| Ward-witch | 197.8 → 208.7 | 35.7 → 72.6 | 211.3 → 7.0 | 0 → **38.1%** | 300.3 → 300.3 | 95.1 → 95.1 | 0 → 0 | 0 → 0% |
| Sails | 212.4 → 221.5 | 34.2 → 72.7 | 265.5 → 11.6 | 0 → **41.8%** | 277.9 → 300.3 | 27.8 → 73.2 | 320.0 → 10.9 | 0 → 0% |
| Bilge pumps | 209.6 → 221.5 | 34.5 → 70.9 | 101.8 → 7.3 | 0 → **46.3%** | 278.5 → 302.4 | 28.3 → 71.2 | 118.4 → 10.7 | 0 → **45.1%** |
| Cargo hold | 211.0 → 221.5 | 36.9 → 40.5 | 142.4 → 14.5 | 0 → **28.4%** | 281.2 → 302.2 | 29.6 → 33.9 | 185.7 → 13.1 | 0 → 0% |
| Quarters | 210.6 → 221.5 | 34.4 → 37.6 | 178.4 → 20.2 | 0 → **38.0%** | 281.8 → 301.9 | 28.0 → 31.2 | 230.8 → 20.6 | 0 → 0% |

- **What aim buys.** Against the raider, hitting any room but Cannons leaves the enemy guns unguarded for 28–46%
  of the fight, with a mean longest spell of 9–35 s; hitting Cannons never does. Against the boss only Bilge pumps does
  it, because Wraith or Brine is nearer to the other rooms.
- **What it costs.** Fires in empty rooms used to burn for minutes and take hull with them. They are now put out,
  so aiming away from Cannons no longer shortens a fight: 9–12 s longer than before against the raider and
  20–24 s against the boss (not Ward-witch, which was already guarded there), where it also costs up to 8 more
  hull. Every target now takes about as long as Cannons, except the raider's Ward-witch, still 13 s quicker.
- **A crew that never boards still wins** all 1,200 of these fights, and every voyage.
- **Enemy shots do not change with the target.** Nobody boards here, and enemy guns need no gunner. Fewer shots
  come only from a raid that captures the Cannons.
- **What an opening is worth.** Boarders outrank every other job, so the defender comes straight back. A lone
  raider needs 3 s: from one room away the defender usually arrives in time, from two rooms away usually not
  (14 of 20 timings with Keel in Sails and nobody else aboard, against 0 of 20 with Keel at the guns). Simple
  automatic raid policies tried while tuning did not capture the guns reliably, so this still takes a captain's timing.
- **Why the raider waits.** Sending whoever was free while the usual raider was busy put a second, fresh boarder
  on the player's ship. Crews that never board then failed to win up to 43 of 100 boss fights, so the raid waits instead.
- Weights are in `DUTY_WEIGHTS` and thresholds in `UPKEEP` (`src/enemy-crew.ts`) for #25 and #27 to tune.

## Sick bay comparison (#50)

No voyage policy ever sends anyone to Quarters, so the tables above cannot show whether healing there is worth
anything, or whether hiding there wins. This separate section does. It is printed last, is covered by the same
repeat check, and changes none of the policy rows. It has its own policies, plus `original-stations` as the control:

| ID | Orders |
| --- | --- |
| `all-quarters` | Everyone → Quarters on the opening pause, and they stay there. |
| `all-quarters-power` | The same, with power 3 Cannons / 3 Ward: the strongest allocation, so the best case for hiding. |
| `rest-hurt` | As `original-stations`. A pirate below 30 health, the level at which the game suggests it, goes to Quarters, and returns to their post at 100. |

Each plays the full voyages of the main table, then single fights with a fresh ship against the raider and the
boss, because a policy that loses its opening never meets the boss in a voyage.

## Quarters heals the crew (#50)

Recorded on `feat/issue-50-quarters-sickbay`, seeds 1–100, run twice with identical output, against main at 1d234a4.

**Existing policies: no change at all.** Every voyage row (7 policies, 21 stage rows) and all 12 targeting rows are
identical to the baseline, digit for digit. None of them rests a hurt pirate in Quarters, and enemy crews do not
heal in theirs, so ordinary fights are exactly as long as before.

```
SICK BAY COMPARISON (its own policies, not part of the tables above)
full voyages                                                   voyages  win lose  t/o
Original stations                                                  100  100    0    0
Everyone in Quarters                                               100    0  100    0
Everyone in Quarters + power 3 Cannons / 3 Ward                    100    0  100    0
Original stations + rest the badly hurt                            100  100    0    0

single fights with a fresh ship                                 fights  win lose  t/o   secs  hull-  capt  incap  lowest  healed
Original stations · raider                                         100  100    0    0  221.5    0.0     0      0    12.5     0.0
Original stations · boss                                           100  100    0    0  302.9   61.8     0      0    12.5     0.0
Everyone in Quarters · raider                                      100    0  100    0  495.7  180.0   100      0    99.9     3.2
Everyone in Quarters · boss                                        100    0  100    0  344.5  180.0   100      0    99.9     2.2
Everyone in Quarters + power 3 Cannons / 3 Ward · raider           100    0  100    0  669.6  180.0   100      0    99.8     4.0
Everyone in Quarters + power 3 Cannons / 3 Ward · boss             100    0  100    0  364.3  180.0   100      0    99.9     2.4
Original stations + rest the badly hurt · raider                   100  100    0    0  266.6    0.0   100      0    24.0    75.6
Original stations + rest the badly hurt · boss                     100  100    0    0  337.9   73.1   100      0    24.0    75.6
lowest: mean of the lowest health any pirate reached in the fight. healed: mean health Quarters gave back per fight.
```

- **Hiding loses.** Everyone in Quarters loses all 100 voyages in the opening fight, and all 200 single fights. The
  first raider walks into the empty Cannons and captures them. The best power only delays it, by 174 s against the
  raider and 20 s against the boss.
- **Resting the badly hurt wins, but is not free.** Rook leaves the Cannons at 24 health instead of finishing the
  raider at 12.5. The guns are captured once per fight while they heal (about 76 health): 45 s longer against the
  raider, and 35 s longer with 11 more hull lost against the boss. A healthy crew is better off standing its ground.
- **It pays when a pirate starts hurt**, for instance after a special answer in an encounter. With Rook at 70
  health, the same 100 seeds give 0 wins for the original stations against either enemy, because Rook falls and the
  guns are lost for good. Resting the badly hurt wins all 100 against both. This was a one-off measurement, not part
  of the printed output; `src/sick-bay.test.ts` keeps a two-seed version.
- **Enemy crews do not heal, on purpose.** Their raiders already limp home below 25 health. Healing there would send
  them back fresh and lengthen fights, with no decision in it for the captain. The game says so when you inspect the
  enemy Quarters and in the guide.
- **Fixed-seed fingerprints** (`src/readouts.test.ts`): one of eight changed, seed 6. It is the only script that
  leaves a hurt pirate in Quarters: Rook heals, then beats Keel instead of falling aboard the enemy.
- The rate is `SICK_BAY` in `src/combat.ts`. The benchmark now takes about six minutes, twice as long as before;
  `--no-sickbay` skips the new part.
