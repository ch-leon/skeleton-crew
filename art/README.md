# Hollow Sea artwork

The two PNGs in `source/` are the original ImageGen illustrations approved for the Black Fin battle and Widow’s Passage. The battle painting supplies the hulls, room interiors, sea, pirates and portraits. The ferryman painting supplies the encounter illustration and the flame used for burning rooms. The game ships the sixteen WebP files in `src/assets/hollow-sea/`.

At landscape phone size, the red kerchief identifies Rook, the ochre headwrap identifies Nell and the indigo hood identifies Vesper. Black Fin raiders have a tall fin-shaped helmet and a bone-colored scarf. Warm timber and brass stand out against the dark teal sea. The Pale Sovereign uses a sea-green version of the raider hull. Keep these silhouettes and value differences clear when adding new frames.

## Editing the art

`cuts.json` records source rectangles as `[left, top, width, height]`. Outlines and holes are pixel coordinates relative to each rectangle. The hull cutouts leave openings for the game’s six rooms. The room sheet contains three columns and two rows of 144 × 56 pixel interiors. The crew sheet has six 48 × 48 cells with a common foot anchor at `(24, 46)`. From left to right these are Rook, Nell, Vesper, a Black Fin raider, a gunner recruit and a mender recruit. Each has a corresponding 64 × 64 portrait.

To regenerate the game textures from the repository root, install the optional art dependency and run the preparation script.

```sh
npm install --prefix art --no-save --package-lock=false sharp@0.35.5
node art/prepare.cjs
```

For a side-by-side check, `node art/prepare.cjs work/art-check` writes the same files to a separate directory. The regular game build uses the checked-in textures directly.
