import { type Box } from '../render';
import { crewAndSea, hull, FEET_Y, GUN, H, LADDER_X, W } from '../decks/broadside';
import { hand } from '../decks/props';
import { ocean } from '../decks/tide';
import type { Actor, CrewArt } from '../render-crew';
import { pirate, flash, gun } from '../study/woodcut';
import { pose, FIRE, DURATION, frames, phases } from '../study/motion';
import type { Ctx } from '../study/ink';
import type { Duel } from './battle';
import type { ShipId } from '../boarding';
import { cuesSince } from '../cues';
import { type Combat } from '../combat';

// Boxes exclude the three-pixel gap used for input. Hull art spans that gap.
// Project even the hidden hull so shots retain their origin after a camera switch.
export function anchorBay(box: Box) {
  const dx = (box.w + 3) / W;
  const dy = (box.h + 3) / H;
  box.ladder = 1 - LADDER_X / W;
  box.feetY = box.y + FEET_Y * dy;
  if (box.index === 0) {
    // The vent in woodcut.flash, before recoil.
    const muzzleX = GUN.x + 806 * GUN.scale;
    box.muzzle = {
      x: box.x + (box.enemy ? W - muzzleX : muzzleX) * dx,
      y: box.y + (GUN.y + 302 * GUN.scale) * dy,
    };
  }
}

const layer = () => document.createElement('canvas').getContext('2d')!;
function sprite(enemy: boolean) {
  const out = layer();
  out.canvas.width = 2730;
  out.canvas.height = 2280;
  out.scale(1.5, 1.5);
  out.translate(235, 937);
  out.lineJoin = 'round';
  hull(out, enemy);
  return out.canvas;
}

// The charge is authoritative. The gun can wait at full charge until
// the combat engine actually emits a shot. Camera changes never fire it.
export function gunTime(c: Combat, side: ShipId, quiet: boolean) {
  const last = cuesSince(c, 0)
    .reverse()
    .find((cue) => cue.kind === 'cannon' && cue.ship === side);
  const elapsed = last ? c.elapsed - last.at : Infinity;
  const t = elapsed < DURATION - FIRE ? FIRE + elapsed : Math.min(FIRE - 0.001, c[side].charge * FIRE);
  return quiet ? frames[phases.filter((p) => t >= p.t).length - 1] : t;
}
export function inkScene() {
  const sky = layer(),
    hulls = [sprite(false), sprite(true)];
  let cache = '';
  return (d: Duel, quiet: boolean) => {
    const game = d.combat,
      clock = quiet ? 0 : game.elapsed;
    const times = [gunTime(game, 'player', quiet), gunTime(game, 'enemy', quiet)];
    let boxes: Box[] = [];
    function paintField(ctx: Ctx, b: Box[]) {
      boxes = b;
      boxes.forEach(anchorBay);
      const ratio = ctx.getTransform().a,
        w = ctx.canvas.width / ratio,
        h = ctx.canvas.height / ratio;
      const key = [w, h, ratio, d.camera].join(',');
      if (key !== cache) {
        cache = key;
        sky.canvas.width = ctx.canvas.width;
        sky.canvas.height = ctx.canvas.height;
        sky.scale(ratio, ratio);
        ocean(sky, w, h, d.camera === 'player' && (w < h || w / h > 3), w < h ? 0.82 : 0.835);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(sky.canvas, 0, 0, w, h);
      for (const i of [0, 1]) {
        const foe = i === 1;
        if (d.camera !== 'sea' && d.camera !== (foe ? 'enemy' : 'player')) continue;
        const first = boxes[i * 6];
        const sx = (first.w + 3) / W,
          sy = (first.h + 3) / H;
        ctx.save();
        if (d.camera === 'sea') {
          ctx.beginPath();
          if (w < h || w < 450) ctx.rect(0, (i * h) / 2, w, h / 2);
          else ctx.rect((i * w) / 2, 0, w / 2, h);
          ctx.clip();
        }
        ctx.translate(first.x + (foe ? first.w + 3 : 0), first.y);
        ctx.scale(foe ? -sx : sx, sy);
        ctx.translate(-2 * W, 0);
        ctx.lineJoin = 'round';
        ctx.drawImage(hulls[i], -235, -937, 1820, 1520);
        crewAndSea(ctx, foe, clock, times[i], quiet, {
          hideCrew: true,
          gun(c) {
            gun(c, times[i]);
            flash(c, times[i], quiet);
          },
        });
        ctx.restore();
      }
    }
    function firing(a: Actor) {
      const p = a.pirate;
      return (
        p.id === 'rook' &&
        p.health > 0 &&
        p.room === 0 &&
        p.shipId === 'player' &&
        !p.transit &&
        a.action === 'idle' &&
        !p.travel
      );
    }
    function origin() {
      const box = boxes[0];
      const dx = (box.w + 3) / W,
        dy = (box.h + 3) / H;
      return { x: box.x + GUN.x * dx, y: box.y + GUN.y * dy, sx: GUN.scale * dx, sy: GUN.scale * dy };
    }
    const crewArt: CrewArt = {
      place(a) {
        if (!firing(a)) return;
        const { x, sx, sy } = origin();
        a.x = x + sx * pose(times[0]).x;
        a.y = boxes[0].feetY!;
        a.height = 385 * sy;
      },
      draw(c, a, x, y, h) {
        if (firing(a)) {
          const o = origin();
          c.save();
          c.translate(o.x, o.y);
          c.scale(o.sx, o.sy);
          pirate(c, times[0]);
          c.restore();
          return;
        }
        const p = a.pirate;
        const kind = styleOf(p.id);
        const face = a.action === 'idle' && p.id === 'vesper' ? -1 : a.faceLeft ? -1 : 1;
        hand(c, x, y, (face * h) / 165, clock, kind, p.faction === 'enemy');
      },
    };
    return { paintField, crewArt };
  };
}

function styleOf(id: string) {
  return id === 'nell' ? 2 : id === 'vesper' ? 4 : id === 'rook' ? 5 : 0;
}
export function profile(c: Ctx, id: string) {
  c.save();
  if (id === 'rook') {
    const { head } = pose(3.16);
    c.scale(0.46, 0.46);
    c.translate(120 - head.x, 119 - head.y);
    pirate(c, 3.16);
  } else hand(c, 54, 183, 1.1, 0, styleOf(id));
  c.restore();
}
