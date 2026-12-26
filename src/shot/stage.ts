import type { Lens } from '../views/lens';
import { center, crewAndSea, hull, GUN, H, W } from '../decks/broadside';
import { hand } from '../decks/props';
import { ocean } from '../decks/tide';
import { brushes, type Ctx } from '../study/ink';
import { phases, frames, flashAt, pose, recoil } from '../study/motion';
import { pirate } from '../study/woodcut';

export function portrait(c: Ctx) {
  const t = 3.16,
    { head } = pose(t);
  c.scale(0.45, 0.45);
  c.translate(123 - head.x, 121 - head.y);
  pirate(c, t);
}
export function illustration(cam: Lens, water: Ctx, scene: Ctx, rooms: HTMLButtonElement[]) {
  const wood = document.createElement('canvas').getContext('2d')!;
  const r = Math.min(window.devicePixelRatio || 1, 1.6);
  wood.canvas.width = Math.round(1820 * r);
  wood.canvas.height = Math.round(1520 * r);
  wood.setTransform(r, 0, 0, r, 235 * r, 937 * r);
  wood.lineJoin = 'round';
  hull(wood, false);
  let last = '';
  function resize() {
    const h = scene.canvas.clientHeight,
      w = scene.canvas.clientWidth;
    const d = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [scene, water]) {
      c.canvas.width = Math.round(w * d);
      c.canvas.height = Math.round(h * d);
      c.setTransform(d, 0, 0, d, 0, 0);
      c.lineJoin = 'round';
    }
    ocean(water, w, h, cam.portrait || w / h > 2.9, cam.portrait ? 0.81 : 0.923);
    last = '';
  }
  function paint(time: number, crowded: boolean, quiet: boolean) {
    const now = performance.now();
    const { left, top, scale } = cam.frame(now);
    const key = [left, top, scale].join('/');
    if (last !== key) {
      last = key;
      rooms.forEach((b, i) => {
        const { x, y } = center(i);
        const X = x * scale + left,
          Y = y * scale + top;
        const w = W * scale,
          h = H * scale;
        b.style.cssText =
          'left:' +
          (X - w / 2) +
          'px;top:' +
          (Y - h / 2) +
          'px;width:' +
          w +
          'px;height:' +
          h +
          'px;z-index:' +
          (3 - Math.floor(i / 3));
        b.hidden = X + w / 2 < 0 || X - w / 2 > cam.w || Y + h / 2 < 0 || Y - h / 2 > cam.h;
        b.tabIndex = X < 0 || X > cam.w || Y < 0 || Y > cam.h ? -1 : 0;
      });
    }
    const c = scene;
    c.clearRect(0, 0, cam.w, c.canvas.height);
    c.save();
    c.translate(left, top);
    c.scale(scale, scale);
    c.drawImage(wood.canvas, -235, -937, 1820, 1520);
    const t = quiet ? frames[phases.filter((p) => p.t <= time).length - 1] : time;
    const { group, pop, halo } = brushes(c);
    const { x, y } = center(5);
    group(x, y);
    const fire = quiet ? 0 : flashAt(t);
    const { head } = pose(t);
    const gunX = GUN.x - W / 2, gunY = GUN.y - H / 2;
    halo(gunX + head.x * GUN.scale, gunY + head.y * GUN.scale, 85, '#ffe48185');
    halo(-174, -50, 98, '#ffa7455c');
    halo(153, -13, 133, '#42c7bb4d');
    if (fire > 0) {
      c.save();
      c.globalAlpha = fire;
      halo(gunX + (806 - recoil(t)) * GUN.scale, gunY + 302 * GUN.scale, 285, '#ffb43bdd');
      c.restore();
    }
    if (crowded) {
      c.globalAlpha = 0.86;
      hand(c, -55, 43, 0.68, t, 2);
      hand(c, 52, 43, -0.68, t, 3);
    }
    pop();
    crewAndSea(c, false, quiet ? 0 : t, t, quiet, { hideCrew: crowded });
    c.restore();
  }
  return { resize, paint };
}
