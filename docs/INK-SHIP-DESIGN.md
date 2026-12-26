# Ink ship geometry

The [battle](BLACK-FIN-VIEWS.md) and [gun drill](INK-SHOT.md) share a provisional Canvas cutaway. The Wayward faces right and the Black Fin faces left. Both use the same hull outline with different sails, colours and emblems. The final silhouettes and detailed interiors remain open for [ship design review](https://github.com/ch-leon/skeleton-crew/issues/66).

## Decks and routes

Each bay is 450 × 220 drawing units. The coordinates below start at the top left of the gun deck and increase downwards. Numbers in parentheses are combat room IDs. The two figures on the open deck are scenery. Only the six rooms below accept orders.

| Ship and deck | Screen left | Centre | Screen right |
| --- | --- | --- | --- |
| Wayward, open | Helm | Lookout | Harpoon |
| Wayward, gun | Sails (2) | Ward (1) | Cannons (0) |
| Wayward, hold | Quarters (5) | Cargo (4) | Pumps (3) |
| Black Fin, open | Harpoon | Lookout | Helm |
| Black Fin, gun | Cannons (0) | Ward (1) | Sails (2) |
| Black Fin, hold | Pumps (3) | Cargo (4) | Quarters (5) |

Each working deck has doors at x = 450 and 900. The three ladders run between the gun deck and hold. Mirroring maps x to 1350 − x and preserves the room IDs.

| Anchor in ship units | Wayward | Black Fin |
| --- | --- | --- |
| Sails ↔ Quarters | x = 72 | x = 1278 |
| Ward ↔ Cargo | x = 522 | x = 828 |
| Cannons ↔ Pumps | x = 972 | x = 378 |
| Standing line, gun deck | y = 193.12 | y = 193.12 |
| Standing line, hold | y = 413.12 | y = 413.12 |
| Muzzle flash at discharge, before recoil | (1198.16, 133.72) | (151.84, 133.72) |

The drill places Rook’s rig at (908, 25) with a scale of 0.36. His boots set the standing line for the other crew. The battle draws the loading performance when Rook is free at the Wayward’s gun. Moving, fighting or repairing takes him out of the drill pose. The cannon still uses combat charge and the actual shot event.

## Checks for future artwork

- Keep the three ladder openings and four doorways free of props. Leave the foreground of Cargo clear for boarding, and room around the cannon for the rammer, recoil and flash.
- Keep the art and its anchors together in [the cutaway](../src/decks/broadside.ts) and [battle projection](../src/views/ink.ts). The painted bay includes the three-pixel gap between touch targets. Sea view can scale the two axes independently to keep room buttons usable.
- Run `npm test -- src/views/anchors.test.ts` for the mirrored coordinates, including the ship outside the camera. Inspect both ships at 667 × 320 and 844 × 390 in the battle. Try each vertical route and check Rook at discharge in the drill. Browser emulation leaves physical phone legibility and safe areas to check.
