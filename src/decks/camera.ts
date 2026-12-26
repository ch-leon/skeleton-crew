import { center, H } from './broadside';
const bound = (a: number, b: number, n: number) => Math.max(a, Math.min(b, n));
export class Camera {
  w = 0;
  h = 0;
  x = 675;
  y = 0;
  scale = 1;
  private tween?: { left: number; top: number; scale: number; at: number };
  glide(now = performance.now()) {
    this.tween = { ...this.frame(now), at: now };
  }
  stop() {
    this.tween = undefined;
  }
  frame(now: number): { left: number; top: number; scale: number } {
    const a = this.tween;
    if (!a || now - a.at >= 165) {
      this.tween = undefined;
      return { left: this.left, top: this.top, scale: this.scale };
    }
    const k = Math.pow(Math.max(0, 1 - (now - a.at) / 165), 3);
    return {
      left: this.left + (a.left - this.left) * k,
      top: this.top + (a.top - this.top) * k,
      scale: this.scale + (a.scale - this.scale) * k,
    };
  }
  get fit() {
    return Math.min(this.w / 1820, this.h / 747);
  }
  // A focused floor keeps its neighbours in reach on tall displays.
  get floor() {
    return Math.max(this.fit, Math.min(this.w / 535, this.h / 278));
  }
  get min() {
    return this.fit;
  }
  get max() {
    return Math.max(this.floor * 1.55, this.fit * 2.6);
  }
  get left() {
    return this.w / 2 - this.x * this.scale;
  }
  get top() {
    return this.h / 2 - this.y * this.scale;
  }
  get homeY() {
    return Math.max(-185, 508 - this.h / (2 * this.fit));
  }
  reset(w: number, h: number) {
    this.stop();
    this.w = w;
    this.h = h;
    this.x = 675;
    this.y = this.homeY;
    this.scale = this.fit;
  }
  focus(id: number, s = Math.max(this.scale, this.floor)) {
    const p = center(id);
    this.scale = bound(this.min, this.max, s);
    this.x = p.x;
    this.y = p.y;
    this.limit();
  }
  limit() {
    const half = this.w / (2 * this.scale);
    const dx = Math.max(0, Math.min(555, 930 - half));
    this.x = bound(675 - dx, 675 + dx, this.x);
    if (this.scale <= this.fit + 0.0001) {
      this.y = bound(Math.min(this.homeY, -916 + this.h / (2 * this.fit)), this.homeY, this.y);
      return;
    }
    this.y = bound(-513, 420, this.y);
  }
  zoom(factor: number, x = this.w / 2, y = this.h / 2) {
    const old = this.scale;
    this.scale = bound(this.min, this.max, old * factor);
    this.x += (x - this.w / 2) * (1 / old - 1 / this.scale);
    this.y += (y - this.h / 2) * (1 / old - 1 / this.scale);
    this.limit();
    if (this.scale === this.fit) this.y = this.homeY;
  }
  move(dx: number, dy: number) {
    this.x -= dx / this.scale;
    this.y -= dy / this.scale;
    this.limit();
  }
  get deck() {
    return bound(0, 2, Math.round(this.y / H + 0.5));
  }
}
export function gestures(
  root: HTMLElement,
  cam: Camera,
  draw: () => void,
  pick: (i: number, event: PointerEvent, button: HTMLButtonElement) => void,
) {
  type XY = { x: number; y: number };
  const points = new Map<number, XY>();
  let start: XY,
    dist = 0,
    drag = false,
    origin: HTMLButtonElement | null = null;
  function pos(e: MouseEvent) {
    const rect = root.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function measure() {
    const [a, b] = [...points.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  root.addEventListener('pointerdown', (e) => {
    const el = e.target as HTMLElement;
    if (el.closest('#quick,#zoom') || e.button !== 0 || points.size >= 2) return;
    cam.stop();
    const p = pos(e);
    root.setPointerCapture(e.pointerId);
    points.set(e.pointerId, p);
    if (points.size === 2) {
      drag = true;
      dist = measure();
      return;
    }
    origin = el.closest<HTMLButtonElement>('[data-room]');
    start = p;
    drag = false;
  });
  root.addEventListener('pointermove', (e) => {
    const prev = points.get(e.pointerId);
    if (!prev) return;
    const p = pos(e);
    points.set(e.pointerId, p);
    if (points.size === 2) {
      const [a, b] = [...points.values()],
        d = measure();
      if (dist > 3) cam.zoom(d / dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
      dist = d;
      cam.move((p.x - prev.x) / 2, (p.y - prev.y) / 2);
      draw();
      return;
    }
    if (!drag && Math.hypot(p.x - start.x, p.y - start.y) < 6) return;
    const from = drag ? prev : start;
    drag = true;
    cam.move(p.x - from.x, p.y - from.y);
    draw();
  });
  function release(e: PointerEvent) {
    if (!points.delete(e.pointerId) || points.size) return;
    const button = origin;
    origin = null;
    if (!button || drag || e.type !== 'pointerup') return;
    const p = pos(e);
    if (Math.hypot(p.x - start.x, p.y - start.y) > 9) return;
    // The two ships reuse room numbers. A camera switch may have replaced
    // the original button with an entirely different command under the pointer.
    if (button === document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-room]'))
      pick(Number(button.dataset.room), e, button);
  }
  root.addEventListener('pointerup', release);
  root.addEventListener('pointercancel', release);
  root.addEventListener('lostpointercapture', release);
  root.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      cam.stop();
      const p = pos(e);
      if (e.ctrlKey || e.metaKey || (cam.scale === cam.fit && e.deltaY < 0))
        cam.zoom(Math.exp(-e.deltaY * 0.009), p.x, p.y);
      else cam.move(-e.deltaX, -e.deltaY);
      draw();
    },
    { passive: false },
  );
  return () => {
    origin = null;
    points.clear();
  };
}
