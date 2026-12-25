# Skeleton Crew: iPhone UX review

25 December 2026. Code reviewed at `09af8d2`.

## The verdict

**Leon, your hunch is right. On a phone, show one ship at a time.**

- Make your own ship the home view.
- Keep a live enemy plate at the top of the screen at all times.
- Flip to the enemy only to aim, board or take a look.

But removing the second ship is only half the fix. 59% of the screen is panels, stacked in five rows above and below the ships. Landscape phones have spare width and very little height. One ship frees enough width to move the crew and buttons to the sides, and that is what makes the ship bigger.

| | Now | One ship |
|---|---|---|
| Room, 844x390 | 110x44 | about 177x69 |
| Room, 667x375 | 85x44 | about 152x59 |
| Pirate height | 27px | 41–48px |

The "one ship" sizes are my calculations, not a build. The 177x69 figure already allows for the notch and home bar.

**What I checked:** the code, the metrics file and most of the screenshots.

**What I couldn't see:**
- The `11-boarding` shots are identical copies of `10-all-hands`, so choosing a room to board isn't captured.
- `portrait-02` is a copy of `portrait-01`.
- No shot shows a fire, a flood, a captured room or a five-pirate crew. Those will be busier than anything below.

**Your phone is probably worse than the screenshots.** They have no notch, home bar or Safari toolbar. The CSS insets the battlefield for the notch, so with typical 47px insets on each side, rooms shrink from 110px to about 97px wide. With Safari's toolbar showing, the battlefield is likely near its 117px minimum. Check this on your phone.

---

## 1. What's wrong now

### The biggest problems

**1. The first instruction names a button that isn't there.**
The tip and the command line both say to tap "✹ Cannons". On a phone that button is labelled "Guns", and its ✹ is hidden. The only ✹ on screen is the "✹ 0%" charge readout, which isn't a button.
*See `landscape-844x390-02-battle-start-coach.png`.*

**2. The busiest room is the least readable.**
In `landscape-667x375-07-running-35s.png`, one 85x44 room carries all of this:
- an AIMED 3s tab
- a CLASH pop-up, almost hidden behind that tab
- a "Brine BOARDS" pop-up, cut off and covering the room name
- a red BOARDER band
- crossed swords
- a red border and amber corner brackets

The BOARDER band is 13px of a 44px room, and it sits across the pirates' bodies. You can see a red bandana and a hat tip. The fight itself is hidden by the label announcing it.

**3. The crew bar shows morale, not health.**
In `landscape-844x390-07-running-35s.png`, Rook has 14 health and is close to falling. His only bar looks 90% full, because it shows morale. His health is a 9px number with no warning colour.

**4. The advice line gets stuck.**
Nell was selected before the fight and stays selected. At 50s and 70s the line still says "Nell in Bilge pumps → tap one of your rooms to move them". Two problems:
- The game is running, so that tap would only pause.
- Rook is on 15–18 health and nothing mentions it.

### Density and ship scale

At 844x390, from top to bottom:

| Row | Height |
|---|---|
| Header | 48 |
| Hull bars | 26 |
| **Ships** | **160 (41%)** |
| Command strip | 44 |
| Crew | 51 |
| Power | 61 |

- At 667x375 the ships get 145px (39%).
- Room height is stuck at the 44px minimum on both sizes. Rooms are as small as the rules allow.
- The ships then split the width, so each gets 42.5%.

### Split attention

The enemy ship takes half the stage but rarely needs a decision. From 20s to 70s in the 844x390 shots, what changes over there is mainly the charge gauge, some damage to Sails and a brief hit effect. Meanwhile your side has a boarding, a clash, a braced broadside and a dying gunner. Both get equal space.

### Pixel art and crew

- The art is good. The size is letting it down.
- Pirates are drawn 42px tall in the source, then squeezed to 27px. That uneven shrink drops pixel detail.
- The canvas is capped at 2x sharpness, but these iPhones are 3x. Safari stretches it by 1.5, which softens the art and its text.
- Enemy pirates are dark figures on a dark background. You notice the white eye symbol before the pirate.
- Room condition is a line 1.5px tall. Enemy Sails is clearly damaged in `landscape-844x390-07-running-70s.png`, and it is very easy to miss.

### Labels

| Text | Size |
|---|---|
| Crew location, ship name | 7px |
| Crew trait, system cause | 8px |
| Health and morale | 9px |
| Command line | 10px |

These are too small for a real-time game at arm's length. Set a floor of 11px, and 13px for anything you act on. If it doesn't fit at 11px, put it behind a tap.

### Threat markers

- **AIMED and BRACED** are the best of the set. They sit outside the room, use words and count down. Keep them.
- **BOARDER** is the right message in the wrong place. Move it to a tab outside the room too.
- **CLASH** repeats what the swords, red border and command line already say. Cut it on phones.
- **The boarding rope** crosses three of your rooms in `landscape-844x390-10-all-hands.png`. The boarder is one second from landing, and all you can see is a hat tip near the Quarters label.

### Header

It spends 48px, 12% of the screen, on a logo, "Voyage 01", gold, mute and help. None of it helps you fight. The ship names also appear twice, in the hull bars and again on the canvas.

### Coach tip

- It covers all three crew cards. They show through behind the text, which makes both harder to read.
- It mostly repeats the command line directly above it.
- From the code, the later boarding tip covers the power rail instead. I have no screenshot of that.

### Command strip and All hands

- The strip mixes advice, your cannon charge and up to three buttons in one 44px row.
- **All hands works well as a feature.** But it takes space from the message just when the message matters. On the 667 screen the boarding warning wraps to two lines.
- "Crew orders" and "All hands" sound alike. The first is really where you go to board.

### Crew orders

- `landscape-844x390-09-crew-orders.png` shows paragraphs inside buttons. It hides the battle and tells you to "open Crew orders" while you are in it.
- The list is capped at 180px. The enemy crew list sits below that cut with no sign that it scrolls.

### System readouts

- The numbers from #44 are useful. Keep them.
- **"POWER 0/6" reads as "no power".** It means nothing is spare. Say "0 spare".
- With all six points used, all four + buttons are dead. They take up as much room as the live ones.
- Each + sits about 1–2px from the next system's −. Every target passes 44px, but that is an easy mis-tap.
- "NO GUNNER" appears while Rook is standing in Cannons. He is fighting, so say "FIGHTING".

### Touch targets

They pass. No visible button measured under 44x44, so don't spend effort there. The trouble is reading, not hitting.

---

## 2. Should both ships be on screen?

**No, not on phones.** Keep both on desktop and tablets, where they fit.

There is precedent. FTL shows both ships, and its makers said it only fit comfortably on iPad. Pixel Starships, built for phones, has you lock a target on the enemy and then pan back to your own ship. Your cannons already keep firing at the chosen room, so the same model fits.

### What you gain

- Rooms about 1.6 times wider and taller at 844x390, and 1.8 times wider at 667x375.
- Pirates drawn at about their real size.
- Room for warnings that don't cover the people they are about.
- One place to look while the game is running.

### What you lose, and how to keep it

| You lose sight of | Keep it by |
|---|---|
| Enemy charge | A charge bar on the enemy plate, always visible |
| Which room they target | Nothing lost: AIMED is drawn on **your** ship |
| Enemy hull and ward | Hull bar, number and ward on the plate |
| Boarders crossing | A rope from the screen edge, plus "⚠ Brine → Cannons 3s" |
| Enemy crew jobs | One line on the plate: "Cannons unguarded" |
| Your chosen target | A gold cell on a tiny 3x2 room map |
| Your pirate on their ship | An "ABOARD" tag on that pirate; tap it to flip |
| Seeing your shots land | Plate flashes and shows "Sails −10" |

The last one is a real loss. A plate flash is less satisfying than watching a cannonball hit. Bigger impacts on your own ship make up for some of it. I would accept the trade.

### The enemy plate

One 44px-tall button at the top right. Tap it to flip.

```
┌───────────────────────────────┐
│ BLACK FIN  124/130 ◇0   ▪▪■   │
│ ●▓▓▓▓▓▓▓▓|░ 87%  AIMED  ▪▪▪   │
└───────────────────────────────┘
```

The small grid is their six rooms: gold for your target, orange for fire, hollow for an unguarded post. When crew news arrives, it briefly replaces the ship's name.

**Don't use picture-in-picture.** A shrunken enemy ship would have rooms far smaller than today's. That is the current problem again.

### Flip rules

These matter more than the animation.

1. **Your ship is home.** Every battle opens there.
2. **Tapping Cannons flips to the enemy.** It already pauses. Pick a room, see it lock, and you flip back, still paused.
3. **Board works the same way.**
4. **Never flip on its own while the game is running.** Threats show a callout. The player decides when to move.
5. **Flipping never pauses or resumes.**
6. **On the enemy view, the plate becomes yours:** your hull, ward and worst threat. Tap it to go home.
7. **The button is the main control.** Swiping is a bonus. Keep it away from the screen edges, where Safari uses swipes to go back.

You get about 4 seconds' warning of a broadside, and walking takes 1.2 seconds per room. A flip has to be instant, or 200ms at most.

---

## 3. Three directions

### A. One ship, instant flip, enemy plate

**Pros**
- Biggest gain in readability.
- Matches how the game already plays: aim occasionally, manage crew constantly.
- Every enemy fact you need stays on screen.

**Cons**
- You lose the two-ship tableau.
- Aiming adds a view change, though no extra tap.
- The flip rules need testing on a real phone.

**Effort:** Medium. 5 PRs after the quick wins.

**Risk to the simulation and tests:** Low for the simulation, because this only changes what is drawn. Medium for the interface:
- `render.test.ts` and `identity.test.ts` expect 12 room boxes in a fixed order.
- I found no test that starts the full app through `createApp`, so flip behaviour has no safety net yet.

### B. Portrait, ships stacked

**Pros**
- One-handed play.
- No "Turn the tide" rotate screen.
- Both ships stay visible, with more height for text.

**Cons**
- **It doesn't make the ships bigger.** A 390px-wide screen gives rooms about 109px wide, the same as now.
- Your thumb covers the lower ship.
- Crew, power and messages all need a second layout.

**Effort:** Large. 6–8 PRs.

**Risk to the simulation and tests:** Low for the simulation, high for the interface. The rotate-and-pause behaviour and the spec both change, and there would be two phone layouts to maintain.

### C. A moving camera

It sits on your ship, then pans and zooms to the enemy to aim or board.

**Pros**
- The most cinematic option.
- Keeps the feeling of two ships on one sea.
- You could follow a shot or a boarder across.

**Cons**
- Motion costs time in a game with 4-second warnings.
- Tap areas are separate buttons laid over the canvas, so they must track the camera exactly.
- Labels need their own scaling, or they grow and shrink with the zoom.
- Needs a full alternative for reduced motion.

**Effort:** Large. 6–8 PRs.

**Risk to the simulation and tests:** Low for the simulation, highest for drawing and taps. A mis-tap during a pan would feel like a bug.

### Recommendation: build A

A gets nearly all the benefit without the camera risk. If you later miss the sweep between ships, add a 200ms slide as polish. Leave portrait until A has proved itself.

### Layout at 844x390

Drawn without notch insets.

```
┌────────────────────────────────────────────────────┐
│ WAYWARD 180 ◇10 │ 00:35 │ BLACK FIN 124 ◇0 87% ▦ ⇄ │ 44
├──────┬──────────────────────────────────┬──────────┤
│ Rook │ ⚠ Brine is fighting in Cannons   │   MENU   │ 24
│ ▓░░░ │   ⚠ BOARDER                      │          │
├──────┤ ┌──────────┬──────────┬────────┐ │  BOARD   │
│ Nell │ │ Cannons  │ Ward     │ Sails  │ │          │
│ ▓▓▓▓ │ │  R ⚔ B   │  V       │        │ │ALL HANDS │
├──────┤ ├──────────┼──────────┼────────┤ │          │
│Vesper│ │ Pumps    │ Cargo    │Quarters│ │ ┌──────┐ │
│ ▓▓▓▓ │ │  N       │          │        │ │ │PAUSE │ │
│      │ └──────────┴──────────┴────────┘ │ └──────┘ │
├──────┴──────────────────────────────────┴──────────┤
│ 0 SPARE │−Cannons+│ −Ward+ │ −Sails+ │ −Pumps+     │ 56
└────────────────────────────────────────────────────┘
  60px              ship                    76px
```

### Layout at 667x375

Same structure, narrower sides. Crew becomes a portrait, a mark and a health bar.

```
┌──────────────────────────────────────────┐
│ WAYWARD 162 ◇10 │ BLACK FIN 124 ◇0 87% ⇄ │ 44
├────┬───────────────────────────┬─────────┤
│ R  │ ⚠ Brine fighting: Cannons │  MENU   │ 24
│ ▓░ │ ┌────────┬───────┬──────┐ │         │
│ N  │ │Cannons │ Ward  │Sails │ │  BOARD  │
│ ▓▓ │ ├────────┼───────┼──────┤ │ALL HANDS│
│ V  │ │Pumps   │ Cargo │Quart.│ │         │
│ ▓▓ │ └────────┴───────┴──────┘ │  PAUSE  │
├────┴───────────────────────────┴─────────┤
│ 0 SPARE │−Cannons+│−Ward+│−Sails+│−Pumps+│ 56
└──────────────────────────────────────────┘
  56px                             72px
```

- **Pause** sits under the right thumb and never moves.
- **Crew** sit under the left thumb. Tapping one puts their trait, morale and location in the message line.
- **Menu** holds mute, help, gold and the ship's log.
- **Five pirates** need 220px. That just fits at 667x320 with 44px each and no gaps. Test this case early.

---

## 4. Quick wins and the full rethink

### Quick wins: ship these first

They all survive the redesign. They won't fix the ship scale.

**PR 1: Say the right thing**

| Fix | Where |
|---|---|
| Label the phone button "✹ Cannons" so it matches the tip | `src/app.ts:54`, `src/round3.css:177` |
| Drop "tap one of your rooms" while running | `src/commands.ts:264` |
| "0/6" becomes "0 spare" | `src/app.ts:366` and `:551` |
| "NO GUNNER" becomes "FIGHTING" when he is | `src/readouts.ts:35` |

`commands.test.ts` and `readouts.test.ts` check some of this wording, so update them too.

**PR 2: Show the right thing**

| Fix | Where |
|---|---|
| Crew bar shows health, with a warning colour under 30 | `src/app.ts:541` |
| Hide trait on phones; raise location to 11px | `src/round3.css`, `src/style.css:6` |
| Move the BOARDER band outside the room | `drawThreats`, `src/render.ts:369` |
| Skip CLASH and BOARDS pop-ups where a badge already shows | `drawEffects`, `src/render.ts:515` |
| Remove the duplicate ship names on phones | `shipStatus`, `src/render.ts:247` |
| Raise the sharpness cap from 2 to 3, then check frame rate on a phone | `src/render.ts:452` |

BOARDER and AIMED can hit the same room. Give them one shared tab: "⚠ BOARDER · AIMED 3s".

**PR 3: Win back height**

| Fix | Where |
|---|---|
| Merge the header into the hull bar row in battle: 74px becomes 44px | `header()` in `src/app.ts:112`, `src/polish.css` |
| Trim the 82px kept above and below the rooms, or that height becomes sky | `layoutRooms`, `src/render.ts:30` |
| Remove the 180px cap on Crew orders and shorten its cards | `src/style.css:27`, `src/boarding-view.ts` |

### The rethink: five PRs

1. **Prototype behind `?view=one`.** Add a one-ship layout next to `layoutRooms`. Still return 12 boxes in the same order, but place the hidden ship just off the canvas. Ropes, shots and boarders then enter from the edge without special handling. Add the flip button. Only the visible ship's rooms should be tappable or reachable by VoiceOver.
2. **Enemy plate.** Read from what exists: `incomingBroadside`, `playerThreats`, `openPosts` and `c.target`. Add no new rules.
3. **Side columns.** Crew on the left, actions on the right, one message line.
4. **Flip rules.** Automatic flip for aim and board, edge callouts, the ABOARD tag. Add the first tests that run the app through `createApp`.
5. **Turn it on for phones.** Update the coach tip, help and `docs/SPEC.md`. The spec currently requires both ships to show six touchable rooms.

### Rules that protect the simulation

- Keep the current view in `app.ts`. Don't put it in `Combat` or the save file.
- Don't touch `combat.ts`, `boarding.ts`, `movement.ts` or `enemy-crew.ts`.
- Orders keep going through `tapRoom`.
- Keep today's `layoutRooms` for larger screens, so its existing tests still apply.

### Stop and decide after rethink PR 2

Play three battles on your iPhone in Safari, toolbar showing. Carry on if all of these are true:

- You can tell who is fighting without pausing.
- You were never surprised by a broadside or boarder.
- You mostly flipped to aim or board, not to check on things.

If you keep flipping just to check, the plate is missing something. Fix the plate before trying a camera.

**Start with quick-win PR 1, then the prototype. You'll know if the hunch holds before rebuilding the whole screen.**
