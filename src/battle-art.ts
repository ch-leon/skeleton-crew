import type { Pirate } from './combat';
import waywardUrl from './assets/hollow-sea/wayward.webp';
import blackFinUrl from './assets/hollow-sea/black-fin.webp';
import sovereignUrl from './assets/hollow-sea/sovereign.webp';
import roomsUrl from './assets/hollow-sea/rooms.webp';
import crewUrl from './assets/hollow-sea/crew.webp';
import seaUrl from './assets/hollow-sea/hollow-sea.webp';
import reefUrl from './assets/hollow-sea/reef.webp';
import moonUrl from './assets/hollow-sea/moon.webp';
import flameUrl from './assets/hollow-sea/flame.webp';
import rookPortrait from './assets/hollow-sea/portrait-rook.webp';
import nellPortrait from './assets/hollow-sea/portrait-nell.webp';
import vesperPortrait from './assets/hollow-sea/portrait-vesper.webp';
import raiderPortrait from './assets/hollow-sea/portrait-raider.webp';
import gunnerPortrait from './assets/hollow-sea/portrait-recruit-gunner.webp';
import menderPortrait from './assets/hollow-sea/portrait-recruit-mender.webp';

const portraits = [rookPortrait, nellPortrait, vesperPortrait, raiderPortrait, gunnerPortrait, menderPortrait];
const images = new Map<string, HTMLImageElement>();

/** Each of these identities occupies the same slot in the sprite sheet and portrait list. */
function crewSlot(pirate: Pirate) {
  if (pirate.faction === 'enemy') return 3;
  switch (pirate.id) {
    case 'rook': return 0;
    case 'nell': return 1;
    case 'vesper': return 2;
  }
  switch (pirate.trait) {
    case 'Gunner': return 4;
    case 'Mender': return 5;
    case 'Witch-touched': return 2;
    default: return -1;
  }
}

export function portraitUrl(pirate: Pirate): string | undefined {
  return portraits[crewSlot(pirate)];
}

function loaded(url: string) {
  if (typeof Image === 'undefined') return undefined;
  let image = images.get(url);
  if (!image) {
    image = new Image();
    images.set(url, image);
    image.src = url;
  }
  return image.complete && image.naturalWidth > 0 ? image : undefined;
}

type Context = CanvasRenderingContext2D;
interface RoomBox { x: number; y: number; w: number; h: number }

export function drawFlameArt(ctx: Context, x: number, floor: number, height: number, phase: number) {
  const flame = loaded(flameUrl);
  if (!flame) return false;
  const width = Math.max(5, Math.round(height * .64));
  const lean = phase % 2 === 0 ? 1 : -1;
  ctx.save();
  ctx.translate(x, floor);
  ctx.scale(lean, 1);
  ctx.drawImage(flame, -Math.round(width * .7), -Math.round(height * .62), width, Math.round(height * .62));
  ctx.drawImage(flame, -Math.round(width * .32), -height, width, height);
  ctx.restore();
  return true;
}

export function drawPirateArt(ctx: Context, pirate: Pirate, x: number, feetY: number, height: number, faceLeft: boolean) {
  const sheet = loaded(crewUrl), slot = crewSlot(pirate);
  if (!sheet || slot < 0) return false;
  // The 48px cells have a common sole at y=46 and a 42px-tall figure.
  const scale = height / 42;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(feetY));
  ctx.scale(faceLeft ? -scale : scale, scale);
  ctx.drawImage(sheet, slot * 48, 0, 48, 48, -24, -46, 48, 48);
  ctx.restore();
  return true;
}

export function drawSeaArt(ctx: Context, w: number, h: number, waterline: number) {
  const water = loaded(seaUrl), reef = loaded(reefUrl), moon = loaded(moonUrl);
  if (!water || !reef || !moon) return false;
  const horizon = Math.round(Math.max(1, Math.min(h - 1, waterline - 8)));
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#081f29');
  sky.addColorStop(1, '#104653');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon);
  const moonSize = Math.round(Math.min(38, Math.max(16, w * .025)));
  ctx.drawImage(moon, Math.round(w * .532), Math.round(horizon * .28), moonSize, Math.round(moonSize * 23 / 28));
  const rockH = Math.round(Math.min(95, horizon * .69));
  ctx.drawImage(reef, Math.round((w - rockH * .85) / 2), horizon - rockH, Math.round(rockH * .85), rockH + 1);
  const waveWidth = Math.round(Math.min(208, Math.max(82, w * .155)));
  for (let x = 0; x < w; x += waveWidth) ctx.drawImage(water, x, horizon, waveWidth, h - horizon);
  return true;
}

// Source cuts in the transparent hull textures, at deck beams and the edges of the six rooms.
const plankY = [0, 47, 103, 162.5, 189];
const waywardX = [0, 56.5, 174.5, 295, 408, 445];
const raiderX = [0, 57.5, 173, 292.5, 391.5, 443];
const ships = new Map<string, { key: string; layer: HTMLCanvasElement }>();

function composeShip(
  hull: HTMLImageElement, rooms: HTMLImageElement, sourceX: number[], destX: number[], destY: number[],
  pixelRatio: number, enemy: boolean, spectral: boolean,
) {
  const layer = document.createElement('canvas');
  layer.width = Math.ceil(destX[5] * pixelRatio);
  layer.height = Math.ceil(destY[4] * pixelRatio);
  const ctx = layer.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  // Round once in backing pixels so adjoining slices meet at every device pixel ratio.
  const xs = destX.map(x => Math.round(x * pixelRatio));
  const ys = destY.map(y => Math.round(y * pixelRatio));
  for (let i = 0; i < 6; i++) {
    const col = i % 3, row = Math.floor(i / 3);
    const x = xs[col + 1], y = ys[row + 1], w = xs[col + 2] - x, h = ys[row + 2] - y;
    ctx.drawImage(rooms, col * 144, row * 56, 144, 56, x, y, w, h);
    if (enemy && i === 0) {
      // Reverse just the gun, leaving a clear station for its gunner on the right.
      const gunWidth = Math.round(w * 81 / 144);
      ctx.save();
      ctx.translate(x + gunWidth, y);
      ctx.scale(-1, 1);
      ctx.drawImage(rooms, 0, 0, 81, 56, 0, 0, gunWidth, h);
      ctx.restore();
    }
    if (spectral) {
      ctx.fillStyle = 'rgba(55, 159, 134, .24)';
      ctx.fillRect(x, y, w, h);
    }
  }
  for (let row = 0; row + 1 < ys.length; row++) {
    for (let col = 0; col + 1 < xs.length; col++) {
      const dw = xs[col + 1] - xs[col], dh = ys[row + 1] - ys[row];
      if (dw > 0 && dh > 0) ctx.drawImage(hull,
        sourceX[col], plankY[row], sourceX[col + 1] - sourceX[col], plankY[row + 1] - plankY[row],
        xs[col], ys[row], dw, dh);
    }
  }
  return layer;
}

export function drawShipArt(ctx: Context, rooms: readonly RoomBox[], enemy: boolean, ghost: boolean) {
  const url = enemy ? (ghost ? sovereignUrl : blackFinUrl) : waywardUrl;
  const hull = loaded(url), interiors = loaded(roomsUrl);
  if (!hull || !interiors || rooms.length !== 6) return false;
  const first = rooms[0], last = rooms[5];
  const margin = Math.round(Math.min(38, first.w * .28));
  const crown = Math.round(Math.max(0, Math.min(first.y - 1, first.w * .44, 78)));
  const keel = Math.round(Math.min(32, first.h * .52));
  const left = first.x - margin, top = first.y - crown;
  const ratio = ctx.getTransform().a;
  const key = [first.w, first.h, crown, keel, margin, ratio].join('/');
  let cached = ships.get(url);
  if (cached?.key !== key) {
    const right = last.x + last.w - left, floor = last.y + last.h - top;
    const destX = [0, margin, rooms[1].x - left, rooms[2].x - left, right, right + margin];
    const destY = [0, crown, rooms[3].y - top, floor, floor + keel];
    const layer = composeShip(hull, interiors, enemy ? raiderX : waywardX, destX, destY, ratio, enemy, enemy && ghost);
    cached = { key, layer };
    ships.set(url, cached);
  }
  const layer = cached.layer;
  ctx.drawImage(layer, Math.round(left * ratio) / ratio, Math.round(top * ratio) / ratio, layer.width / ratio, layer.height / ratio);
  return true;
}
