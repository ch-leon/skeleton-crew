import { pt, type Point } from './motion';
export const ink = '#191320',
  gold = '#ffc459',
  sun = '#fff1b9',
  teal = '#60d4d6';
export type Ctx = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
// Common line joins and brush weights keep the illustrated parts connected.
export function brushes(c: Ctx) {
  function group(x = 0, y = 0, a = 0, s = 1, sy = s) {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.scale(s, sy);
  }
  function pop() {
    c.restore();
  }
  function shade(y: number, Y: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, y, 0, Y);
    colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
    return g;
  }
  function path(d: string, f?: Paint | null, edge: Paint | null = ink, w = 4) {
    const p = new Path2D(d);
    if (f) {
      c.fillStyle = f;
      c.fill(p);
    }
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = w;
      c.stroke(p);
    }
  }
  const fill = (d: string, f: Paint) => path(d, f, null);
  const line = (d: string, col: Paint, w: number) => path(d, null, col, w);
  function dot(x: number, y: number, r: number, f: Paint, h = r) {
    if (r <= 0 || h <= 0) return;
    c.beginPath();
    c.ellipse(x, y, r, h, 0, 0, Math.PI * 2);
    c.fillStyle = f;
    c.fill();
  }
  function halo(x: number, y: number, r: number, f: string) {
    const glow = c.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, f);
    glow.addColorStop(1, f.slice(0, 7) + '00');
    dot(x, y, r, glow);
  }
  function bar(a: Point, b: Point, col: Paint, w: number) {
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.strokeStyle = col;
    c.lineWidth = w;
    c.stroke();
  }
  function seg(x: number, y: number, X: number, Y: number, col: Paint, w: number) {
    bar(pt(x, y), pt(X, Y), col, w);
  }
  return { group, pop, shade, path, fill, line, dot, halo, bar, seg };
}
