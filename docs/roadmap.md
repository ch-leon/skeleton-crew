# Skeleton Crew · Hollow Sea release roadmap

**Release goal** — A new captain can finish a six-jump voyage on an iPhone, explain one choice that changed the outcome and see a reason to take another route.

[Start with the P0 issues](https://github.com/ch-leon/skeleton-crew/issues?q=is%3Aissue%20is%3Aopen%20label%3AP0) · [Browse the epics](https://github.com/ch-leon/skeleton-crew/issues?q=is%3Aissue%20is%3Aopen%20label%3Aepic) · [Track milestones](https://github.com/ch-leon/skeleton-crew/milestones)

The [Round 2 build](https://github.com/ch-leon/skeleton-crew/tree/03c14f98bdf4317a8faa84683f4a7479c62bb0de) already has a branching chart, the ghost armada, two-way boarding, Lantern Cay and a winnable finale. It runs for one browser session. The changes below are proposed for the first mobile web release.

## What to build first

1. **Capture the baseline** with [#15](https://github.com/ch-leon/skeleton-crew/issues/15) on `03c14f9`. In 100 scripted voyages, leaving the crew where victory put them produced zero wins. Returning Rook to Cannons produced 93. Restoring all three starting stations produced 100. These results show how much placement matters. They say little about player skill.
2. **Make the second fight understandable** with [#13](https://github.com/ch-leon/skeleton-crew/issues/13) and [#14](https://github.com/ch-leon/skeleton-crew/issues/14). Rescue currently leaves everyone in Cargo, exposing the Cannons to capture. Restore stations once at the next battle and show the incoming boarder. Watch a new player face the first two fights before tuning [#16](https://github.com/ch-leon/skeleton-crew/issues/16).
3. **Work in parallel** on order feedback [#17](https://github.com/ch-leon/skeleton-crew/issues/17), compact controls [#18](https://github.com/ch-leon/skeleton-crew/issues/18) and checkpoint saves [#21](https://github.com/ch-leon/skeleton-crew/issues/21). Start the browser test [#36](https://github.com/ch-leon/skeleton-crew/issues/36) against the existing build and add cases as features land.

The tutorial, orders and layout all touch `src/main.ts`. Agree on which warning takes priority before editing that screen. Keep the benchmark independent of the UI and save progress where `src/run.ts` commits a visit.

Use GitHub for current status, acceptance checks, verification steps and source links. **P0** means start first, **P1** is planned for release and **P2** is optional. Each round groups work by the result to test. Independent work can start early.

## [Round 3 · Fair fights and safe saves](https://github.com/ch-leon/skeleton-crew/milestone/1)

**Playtest goal** — A new player spots a threat, gives a useful order and returns to the voyage after an interruption.

### [#6](https://github.com/ch-leon/skeleton-crew/issues/6) Combat and onboarding

| Priority | Issue | Depends on |
| --- | --- | --- |
| P0 | [#13](https://github.com/ch-leon/skeleton-crew/issues/13) Station the crew when a new battle starts | — |
| P0 | [#14](https://github.com/ch-leon/skeleton-crew/issues/14) Teach targeting and the first boarding response | — |
| P0 | [#15](https://github.com/ch-leon/skeleton-crew/issues/15) Benchmark 100 seeded voyages per strategy | — |
| P1 | [#16](https://github.com/ch-leon/skeleton-crew/issues/16) Give Black Fin a second tactic and shorten idle time | [#13](https://github.com/ch-leon/skeleton-crew/issues/13), [#14](https://github.com/ch-leon/skeleton-crew/issues/14), [#15](https://github.com/ch-leon/skeleton-crew/issues/15) |

### [#7](https://github.com/ch-leon/skeleton-crew/issues/7) Phone controls and fog

| Priority | Issue | Depends on |
| --- | --- | --- |
| P0 | [#17](https://github.com/ch-leon/skeleton-crew/issues/17) Keep order prompts and room actions accurate | — |
| P0 | [#18](https://github.com/ch-leon/skeleton-crew/issues/18) Fit five crew and essential controls on a small phone | — |
| P1 | [#19](https://github.com/ch-leon/skeleton-crew/issues/19) Show the actual cost and effect of each choice | — |
| P1 | [#20](https://github.com/ch-leon/skeleton-crew/issues/20) Preview fog danger and allow recovery after first contact | — |

### [#8](https://github.com/ch-leon/skeleton-crew/issues/8) Saving and continuing

| Priority | Issue | Depends on |
| --- | --- | --- |
| P0 | [#21](https://github.com/ch-leon/skeleton-crew/issues/21) Save each committed visit and the battle opening | — |
| P1 | [#22](https://github.com/ch-leon/skeleton-crew/issues/22) Add New voyage, Continue and safe restart | [#21](https://github.com/ch-leon/skeleton-crew/issues/21) |

**Before adding more content**

- Watch a player aim and react to a boarder unaided. Show that a timely order reduces damage or downtime and two tactics can win.
- Test five crew at 667×320, 667×375 and 844×390. Check that a ship surviving its first fog hit can take a safe route onward.
- Switch tabs and confirm the battle pauses in place. A full reload should restore the last committed stop or restart the same battle paused, with no duplicate rewards.

## [Round 4 · A voyage worth replaying](https://github.com/ch-leon/skeleton-crew/milestone/2)

**Playtest goal** — A captain can explain why they would risk boarding or choose a different route next time. Across 1,000 sampled charts, 92,583 possible lane paths yielded only eight sequences of story IDs and stop types. Count choices and consequences alongside paths.

### [#9](https://github.com/ch-leon/skeleton-crew/issues/9) Routes and rewards

| Priority | Issue | Depends on |
| --- | --- | --- |
| P1 | [#23](https://github.com/ch-leon/skeleton-crew/issues/23) Build an eight-story deck with distinct route choices | [#20](https://github.com/ch-leon/skeleton-crew/issues/20) |
| P1 | [#24](https://github.com/ch-leon/skeleton-crew/issues/24) Offer a lasting choice after the first Black Fin win | [#21](https://github.com/ch-leon/skeleton-crew/issues/21) |
| P1 | [#25](https://github.com/ch-leon/skeleton-crew/issues/25) Give Chainshot a tactical use and allow switching back | [#15](https://github.com/ch-leon/skeleton-crew/issues/15) |
| P1 | [#26](https://github.com/ch-leon/skeleton-crew/issues/26) Let players spend late gold before the boss | [#19](https://github.com/ch-leon/skeleton-crew/issues/19), [#21](https://github.com/ch-leon/skeleton-crew/issues/21) |

### [#10](https://github.com/ch-leon/skeleton-crew/issues/10) Enemy profiles and the Stolen Bell

| Priority | Issue | Depends on |
| --- | --- | --- |
| P1 | [#27](https://github.com/ch-leon/skeleton-crew/issues/27) Add a salvage ship to the optional battle | [#16](https://github.com/ch-leon/skeleton-crew/issues/16) |
| P1 | [#28](https://github.com/ch-leon/skeleton-crew/issues/28) Capture Cargo and bring the Stolen Bell home | [#27](https://github.com/ch-leon/skeleton-crew/issues/27), [#17](https://github.com/ch-leon/skeleton-crew/issues/17), [#21](https://github.com/ch-leon/skeleton-crew/issues/21) |
| P1 | [#29](https://github.com/ch-leon/skeleton-crew/issues/29) Give the Sovereign a second phase and three counters | [#28](https://github.com/ch-leon/skeleton-crew/issues/28) |
| P2 | [#30](https://github.com/ch-leon/skeleton-crew/issues/30) Add a ward specialist | [#27](https://github.com/ch-leon/skeleton-crew/issues/27) |

**Before the final playtest**

- Validate 1,000 seeded charts with routes through and past Lantern Cay and no repeated stories on a voyage. Demonstrate two useful loadouts.
- Complete the optional raid by returning the carrier alive before the enemy sinks. Check that automatic rescue alone earns no bell.
- At half hull, the Sovereign threatens a room. Test defending at home, boarding to interrupt and spending the bell. A captain who never boards must still be able to win.

## [Round 5 · Mobile release](https://github.com/ch-leon/skeleton-crew/milestone/3)

**Release goal** — The voyage works from first tap through restart on a real phone. A player can identify what happened with audio muted and motion reduced.

### [#11](https://github.com/ch-leon/skeleton-crew/issues/11) Presentation and replay

| Priority | Issue | Depends on |
| --- | --- | --- |
| P1 | [#31](https://github.com/ch-leon/skeleton-crew/issues/31) Distinguish ships, crew and combat events at phone size | [#27](https://github.com/ch-leon/skeleton-crew/issues/27), [#18](https://github.com/ch-leon/skeleton-crew/issues/18) |
| P1 | [#32](https://github.com/ch-leon/skeleton-crew/issues/32) Add sound cues with visible equivalents and mute | [#22](https://github.com/ch-leon/skeleton-crew/issues/22) |
| P1 | [#33](https://github.com/ch-leon/skeleton-crew/issues/33) Explain each ending and keep a short local history | [#21](https://github.com/ch-leon/skeleton-crew/issues/21), [#29](https://github.com/ch-leon/skeleton-crew/issues/29) |
| P2 | [#34](https://github.com/ch-leon/skeleton-crew/issues/34) Unlock a different starting crew after a win | [#33](https://github.com/ch-leon/skeleton-crew/issues/33), [#22](https://github.com/ch-leon/skeleton-crew/issues/22) |

### [#12](https://github.com/ch-leon/skeleton-crew/issues/12) Release checks

| Priority | Issue | Depends on |
| --- | --- | --- |
| P1 | [#35](https://github.com/ch-leon/skeleton-crew/issues/35) Stop redrawing unchanged paused battles | — |
| P1 | [#36](https://github.com/ch-leon/skeleton-crew/issues/36) Play the production build through both endings in CI | — |
| P1 | [#37](https://github.com/ch-leon/skeleton-crew/issues/37) Test on an iPhone with five new players | [#23](https://github.com/ch-leon/skeleton-crew/issues/23), [#24](https://github.com/ch-leon/skeleton-crew/issues/24), [#25](https://github.com/ch-leon/skeleton-crew/issues/25), [#26](https://github.com/ch-leon/skeleton-crew/issues/26), [#31](https://github.com/ch-leon/skeleton-crew/issues/31), [#32](https://github.com/ch-leon/skeleton-crew/issues/32), [#33](https://github.com/ch-leon/skeleton-crew/issues/33), [#35](https://github.com/ch-leon/skeleton-crew/issues/35) |
| P1 | [#38](https://github.com/ch-leon/skeleton-crew/issues/38) Refresh the guide and verify the published build | [#36](https://github.com/ch-leon/skeleton-crew/issues/36), [#37](https://github.com/ch-leon/skeleton-crew/issues/37) |

**Before publication**

- Run `npm test`, `npm run build` and both browser voyages at `/skeleton-crew/`. On a real iPhone in Safari, cover browser bars, rotation, interruptions, Continue, both endings and restart.
- Give five new players the phone. The proposed target is four who can each aim, respond to a boarder and explain a route forecast without help. Record missed taps, waiting time and voluntary replays. Use this small sample to find usability problems.

**After publication**, match the live Pages deployment to the tested commit and repeat the smoke checks at [the public game URL](https://ch-leon.github.io/skeleton-crew/). Record the evidence and recovery procedure in the [validation record](VALIDATION.md).

## If time is tight

Cut the ward specialist [#30](https://github.com/ch-leon/skeleton-crew/issues/30), alternate crew [#34](https://github.com/ch-leon/skeleton-crew/issues/34) and extra audio first. Keep the combat, touch, recovery and device checks. Revisit a second sea, new ship layouts, permanent upgrades, accounts, multiplayer or an engine change after players choose to repeat this voyage.
