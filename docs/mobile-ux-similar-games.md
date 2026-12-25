# Similar mobile ship-combat / FTL-like games: small-screen lessons

Compiled 25 Dec 2026 for the Skeleton Crew mobile UI/UX review. Sources are linked; where a claim is general design knowledge rather than a sourced statement, it is marked (general).

## FTL: Faster Than Light (iPad, 2014; never released on phones)
- Subset Games co-founder Matthew Davis (PocketGamer.biz, July 2022): "FTL would only fit comfortably on the iPad, but we were pleasantly surprised to find that Into the Breach worked well even on phones." https://www.pocketgamer.biz/subset-games-matthew-davis-into-the-breach-netflix/
- FTL on iPad keeps both ships on screen side by side (player ship left, enemy right), with the systems/power bar along the bottom and crew list, as on desktop. Touch work was mostly bigger targets and swipe gestures for power. WIRED: "Some precision-based clicks have been tuned for touchscreen input, while swiping motions have replaced others, such as powering up and down ship systems." https://www.wired.com/2014/04/ipad-ftl/
- iLLGaming iPad report: streamlined for larger touch targets; "the game feels slightly less forgiving in the insane sections where way too much is going on at once." https://illgaming.net/ftl-advanced-edition-review-and-ipad-port-report/
- Lesson: the canonical dual-ship side-by-side layout was judged tablet-only by its own makers. A phone needs a different information hierarchy, not just shrunken targets.

## Into the Breach (mobile, Netflix, 2022) — same studio, phone-sized
- Davis: "The biggest compromises were made in the battle screen. We have a lot of on-screen information provided during battles, not all of which could fit at the same time. UI elements like the bonus objectives, or tile information, have to be partially hidden away during normal gameplay. But it's all still easily accessible with a quick tap." Also: "onscreen real estate, and the impact of the player's hand obscuring the view at times, has to be carefully balanced." (same PocketGamer.biz interview)
- Lesson: hide secondary info behind one tap instead of shrinking everything; keep the primary play surface big.

## Crying Suns (iOS/Android, 2020) — FTL-like roguelite, real-time squadron combat between two capital ships
- Pocket Gamer review: touch controls praised, but "the text was a little hard to read even on my iPhone 11 Pro Max"; another reviewer: "On iPhone X, it's sometimes impossible to read a word"; "The UI is filled with information you have to filter"; ship combat controls "a bit hard to grasp" without a tutorial. Reviewers moved to iPad for readability. https://www.pocketgamer.com/crying-suns/app-army-assemble-crying-suns-is-this-renowned-tactical-roguelike-a-perfect-fit/ and https://www.pocketgamer.com/crying-suns/review/
- Combat is a top-down arena with your ship at one side and the enemy at the other, both visible; it is not room-cutaway crew management (general).
- Lesson: even a well-regarded mobile port gets dinged for small text and dense UI on phones. Minimum legible text size matters more than fitting every readout.

## Pixel Starships (iOS/Android, phone-native)
- Phone-native ship-interior combat. BlueStacks guide: "as long as you have your targets locked in you can pan back to your ship to determine what your enemy wants to destroy in your ship." So the player moves the view between the enemy ship (to set weapon targets) and their own ship (to react to incoming damage), and weapon targets persist once locked. https://www.bluestacks.com/blog/game-guides/pixel-starships/ps-strategy-guide-en.html
- Lesson: a phone-native game treats "look at enemy" vs "look at my ship" as two views with persistent targeting, rather than forcing both ships to be readable at once. Skeleton Crew already has persistent repeating targets (cannons fire at the chosen room every charge), which suits this model.

## Star Command (iOS), Battlevoid: Harbinger (iOS), Shortest Trip to Earth, Breachway, Abandon Ship, Out There
- Searches did not turn up reliable, specific write-ups of how these handle dual-ship layout on phones. Star Command and Battlevoid: Harbinger are crew/ship-interior management games on mobile; Shortest Trip to Earth, Breachway and Abandon Ship are PC-first FTL-likes (Abandon Ship is a pirate ship battler). Out There is a narrative exploration game, not crew combat. No layout claims are made for them here.

## Portrait mobile naval roguelites
- e.g. "BROADSIDE! Naval Roguelite" markets itself as "MADE FOR MOBILE - Fast portrait sessions". Portrait is viable for simpler naval combat, but these are not dual cutaway crew sims. https://play.google.com/store/apps/details?id=com.indieben.broadside

## Takeaways for Skeleton Crew
1. Side-by-side dual cutaways are a tablet layout (FTL iPad). On a phone the enemy ship can become a compact status view (hull, ward, cannon charge, target, boarders in flight, crew jobs) that expands on demand.
2. Persistent targeting lets you aim at the enemy without keeping it on screen (Pixel Starships locks targets, then pans back).
3. Put secondary readouts behind a tap rather than shrinking text (Into the Breach mobile).
4. Legibility beats density: small text is the most common phone complaint (Crying Suns).
5. Keep the player's thumb from covering the thing being tapped; controls near the bottom edge are fine, but status that matters should not sit under the thumb.
