# Ink gun drill

[Issue 60](https://github.com/ch-leon/skeleton-crew/issues/60) isolates one 4.8-second performance on the Wayward. This study uses the Ink cutaway, camera gestures, Rook rig and sound cues. The sample clock does not read the voyage or change combat. The **Battle** link opens the live comparison.

## Try on a phone

Start the development server with `npm run dev`. Open [Gun drill](http://localhost:5173/skeleton-crew/shot.html). Try the whole ship first. Play the shot, then tap Rook’s portrait or **Gun deck**. Use **Top deck**, **Hold** and the framing icon while Rook reloads. Drag in either direction, pinch, use the zoom controls or tap a room to get close. The selected room is outlined in gold. The health strip is a fixed sample to check legibility.

- Pause or drag the timeline to inspect a pose in silence. The gold tick marks discharge. Playback speeds are 1×, 0.5× and 0.25×. The repeat control loops the drill.
- The crew button brings two supporting figures into the gun room. The motion button switches to seven held poses and a fixed discharge shape. This starts enabled when the device prefers reduced motion. The speaker mutes all sound.
- Compare [the whole ship at 3.49 seconds](http://localhost:5173/skeleton-crew/shot.html?frame=349), [the same frame up close](http://localhost:5173/skeleton-crew/shot.html?frame=349&room=5) and [a crowded low-motion comparison](http://localhost:5173/skeleton-crew/shot.html?frame=349&room=5&crew=3&motion=low&mute=1). Room numbers in these links refer to the nine illustration positions, independent of combat system IDs.

## Scale and handoff

At 667×320 the scene has 190 CSS px of height. At 844×390 it has 248 CSS px. In landscape, the initial scale is the smaller of (width − 168) / 1820 and scene height / 714. This reserves room for the battle controls and keeps the open deck above the working decks. With deck shortcuts on the left and zoom on the right, the initial 450 × 220 gun room occupies about 120 × 59 or 156 × 76 CSS px respectively. The gun room button spans the entire illustrated bay.

The shared hull and fixtures live in `src/decks/broadside.ts` and `src/decks/props.ts`. `src/shot/stage.ts` caches the static ink and redraws the glow, muzzle light, crew and waves from the same time sample. In ship units, Cannons starts at (900, 0). Rook’s 1200 × 512 rig uses (908, 25) as its top-left origin with scale 0.36. The sole line is around y = 193, and the muzzle starts near (1195, 134). Preserve a clear arc for the flash across the bow, room for the stride behind the carriage and clearance for the rammer on the right wall.

## Rook’s rig and sources

- [Motion](../src/study/motion.ts) samples each pose directly from the clock. In rig units the floor is y = 467. The boots start at x = 985 and 1077 and finish at 307 and 204. One foot stays planted while the other travels. [The Ink drawing](../src/study/woodcut.ts) solves the elbows with 68- and 71-unit segments and the knees with two 69-unit segments. Ankles sit 18 above the soles.
- The rammer is 285 units long. Both hands stay 141 and 215 units from the tip through the push and withdrawal. The muzzle starts at (798, 302) and the [flash origin](INK-SHIP-DESIGN.md) sits eight units farther forward. Rook racks the tool, takes seven steps from 1.68 to 2.94 seconds and pulls the firing line.
- At 3.46 seconds the shared `FIRE` cue starts the report, flash and recoil. The carriage travels back 68 units in 175 ms, rebounds and settles 55 units behind its starting position. Smoke clears by the end. Seeking and camera changes emit no cues. Leaving the page pauses playback.

The Ink ship, crew, tools and effects use original Canvas paths drawn for Skeleton Crew. Rook’s red kerchief follows the [Hollow Sea character reference](../art/README.md). The drill loads no sprite sheets, video, external fonts or recorded samples. [Shot sound](../src/study/shot-sound.ts) uses filtered noise and oscillator envelopes in Web Audio.

## Checks and review

Run `npm test -- src/study/motion.test.ts` for the joint, grip, foot and recoil checks. Run `node scripts/shot-browser.mjs` against the development server or pass a served `shot.html` URL. Set `PLAYWRIGHT_CORE` to the path of an installed Playwright module if needed. Set `CAPTURES` to an existing directory for matched frames. In WebKit and Chromium the script compares paused images across deck jumps and held poses, exercises playback, rapid pause and resume, seeking and mute, and checks that the single report lands during the Fire frame. Chromium also tests two-finger pinch. Audio output latency and Safari’s toolbar and safe areas need a physical phone check.

On an actual phone, check whether Rook’s kerchief and grip stand out against the portholes and the two background pirates. Check whether the action is clear before zooming. For production, give the extra pirates distinct working poses and recheck the sightlines and foot contacts when #66 changes the hull, rails and working surfaces. The 4.8-second study loop does not set the combat firing rate.
