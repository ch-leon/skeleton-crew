# The Black Fin battle in Ink

[Issue 61](https://github.com/ch-leon/skeleton-crew/issues/61) is an opt-in phone playtest. Run `npm run dev` and open [the duel](http://localhost:5173/skeleton-crew/views.html). The [normal voyage](http://localhost:5173/skeleton-crew/) keeps its own front door and save. The duel never starts a voyage or opens a storage adapter. Orders, posts, mute and motion choices stay in this page. Restart resets the combat and preserves sound and motion choices until reload.

## Explore either ship

The Wayward opens in a continuous side cutaway. **Top deck**, **Gun deck** and **Hold** jump straight into the same drawing. Tap **Gun deck** from the opening view to watch Rook at Cannons. Pinch around a detail, drag along or across decks, or use the zoom buttons and the frame button to fit the ship. Try **View enemy** and **Your ship**. **Sea** shows the two hulls side by side or stacks them on a narrow screen.

The open deck is a viewpoint. Orders and power use the six working rooms below. Jumping decks, looking around and switching ships preserve the clock state, the selected pirate and a pending Aim or Board. **Help** links to the [4.8-second cannon replay](INK-SHOT.md). See the [proposed ship layout](INK-SHIP-DESIGN.md) for the room and ladder plan.

## Give orders

- Start on the Wayward. The hull buttons and **Sea** switch views at any time. The gold **Aim** button always shows the repeating target. Under each hull, **Shot** estimates time to fire at the current rate.
- While running, the first room tap pauses. To inspect a room on the Black Fin, tap it while paused with no active command. Choose **Aim** and a room to change fire. Tapping **Cancel** before choosing a room keeps the previous target.
- Pick a pirate and tap a room on their ship. **Set post** remembers the destination. **Help → All hands to posts** sends eligible pirates back. Wounded crew heal in safe Wayward Quarters. A free pirate standing in an aimed room braces it.
- For a raid, pick a pirate, tap **Board** and choose a Black Fin room. The pirate walks to Cargo and uses the hook. **Cancel order** is available until the crossing starts. Select the pirate after landing to move them or **Retreat**. Closing the selected pirate with × leaves orders in place.
- **Power** opens the six-point budget. Free a point with − before assigning it with +. **Help** includes the guide, crew details, sound, motion and a confirmed restart.

## Reproduce the comparison

This build uses battle seed 61, roundshot, no charms, standard posts and production power. A **Play again** starts the same opener. The QA link [with two additional port recruits](http://localhost:5173/skeleton-crew/views.html?crew=5) exercises the five-card layout.

| Try this | What to watch |
| --- | --- |
| Press Start and view the enemy. | At 0:15 a boarder is in Cannons and a shot threatens Cargo. Your ship takes you back in one tap. Send Nell to Cargo to see her brace. |
| Aim at Ward from the opening pause and watch the Black Fin. | Around 0:32 Keel leaves Cannons to put out the Ward fire. Send the wounded Rook to your Quarters. The badge and crew card show healing. |
| Leave the opening alone, then replay with Nell at Cannons and one point moved from Pumps to Cannons. | The first finish is about 3:42. The second is about 2:20. These are simulation times for this seed. |

The camera in `src/views/lens.ts` projects room identities into drawing and touch coordinates. On the Wayward, Sails, Ward and Cannons sit above Quarters, Cargo and Pumps, from left to right. The Black Fin mirrors the arrangement. Both ships keep the original simulation IDs and movement paths. Only visible room areas of at least 44 × 44 CSS pixels get tap targets. A ship off screen still has anchors for projectiles and boarding ropes.

Rook’s loading follows cannon charge. Recoil starts on the combat event, so changing the camera cannot trigger a shot. A single replay in the drill takes 4.8 seconds regardless of battle speed.

The presentation runs the same 0.1-second simulation and command handlers. It leaves voyage tutorials out and offers a manual guide. The optional portrait layout is for evaluation. Direct live retargeting remains a separate experiment. It would need a decision on preventing accidental changes during inspection. The prototype’s reflection, hull patching, room bonuses and shorter pacing are outside this comparison. Effects keep the existing instant combat resolution and short visual flight.

## Checks

Run `npm test` and `npm run build`. To serve the isolated phone build locally, run `npm run preview -- --base=./ --outDir work/ink-preview`. Open `/views.html` or `/shot.html` on the printed origin. The playtest uses relative URLs. The regular voyage build stays in `dist/`. If a review host supplies a companion `designs.html`, add `data-ship-designs` to the opening `<html>` tag on the hosted battle page to link it from Help.

For repeatable touch checks, use an installed Playwright with Chromium and WebKit. Start the server and run the browser script from a second shell.

```sh
npm run dev -- --port 4761
node scripts/views-browser.mjs
node scripts/ink-gesture-browser.mjs http://127.0.0.1:4761/skeleton-crew/views.html
node scripts/shot-browser.mjs http://127.0.0.1:4761/skeleton-crew/shot.html
```

Pass a built preview URL as the first argument to test static output. Set `PLAYWRIGHT_CORE` to an absolute `playwright-core/index.mjs` if Playwright lives elsewhere. Set `CAPTURES` to a directory for phone captures. The browser checks drive animation frames through Playwright to advance combat without modifying game state. The command tests compare full combat state, events and random draws with and without camera changes. Browser emulation leaves physical iPhone, Safari toolbar and safe-area verification for the device playtest.
