import { describe, expect, it, beforeAll } from 'vitest';
import { createCombat, makeShip, seeded, step, type Combat } from './combat';
import { generateChart } from './chart';
import { createRun } from './run';
import { crewMarks, ensureRecords } from './crew-memory';
import { createPortStock } from './port';
import { emitCue } from './cues';
import { assignMarks, emblemSvg, enemyIdentity, HOME_MARKS, initialOf, MARK_SHAPES, markSvg, pirateMark, SHIPS, type ShipIdentityId } from './identity';
import { drawBattle, layoutRooms } from './render';
import { popupMotion, shakeOffset, VFX, VfxState } from './vfx';

// ---- a recording 2D context: enough of the Canvas API to run the real renderer ----
class FakePath { constructor(readonly d = '') {} }
interface Call { op: string; args: unknown[] }
function recordingCanvas(width = 844, height = 160) {
  const calls: Call[] = [];
  const target: Record<string, unknown> = {
    setTransform: () => {}, measureText: (t: string) => ({ width: t.length * 6 }),
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  const ctx = new Proxy(target, {
    get(t, key: string) { if (key in t) return t[key]; return (...args: unknown[]) => { calls.push({ op: key, args }); }; },
    set(t, key: string, value) { t[key] = value; return true; },
  });
  const canvas = { width: 0, height: 0, getBoundingClientRect: () => ({ width, height }), getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { canvas, calls, texts: () => calls.filter(c => c.op === 'fillText').map(c => String(c.args[0])), paths: () => calls.filter(c => c.op === 'fill' && c.args[0] instanceof FakePath).map(c => (c.args[0] as FakePath).d) };
}
beforeAll(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  g.window ??= { devicePixelRatio: 2 };
  g.Path2D = FakePath;
});
const ALL: ShipIdentityId[] = ['wayward', 'black-fin', 'salvage', 'pale-sovereign'];

describe('ship identities (#31)', () => {
  it('each ship differs in silhouette, sail, trim and emblem: no two share any non-colour feature', () => {
    for (const key of ['hull', 'sail', 'trim', 'emblem', 'glyph', 'label'] as const) expect(new Set(ALL.map(id => SHIPS[id][key])).size).toBe(ALL.length);
  });

  it('the chart and the battle agree: depth-2 battles are the Black Fin, depth-4 the salvage rig, the boss the Pale Sovereign', () => {
    for (let seed = 0; seed < 50; seed++) for (const n of generateChart(seed).nodes) {
      const id = enemyIdentity(n.kind, n.depth);
      if (n.kind === 'boss') expect(id).toBe('pale-sovereign');
      else if (n.kind === 'battle') expect(id).toBe(n.depth >= 4 ? 'salvage' : 'black-fin');
      else expect(id).toBeNull();
    }
  });

  it('emblems are original inline SVG drawn in currentColor and hidden from assistive tech unless titled', () => {
    for (const id of ALL) {
      const svg = emblemSvg(SHIPS[id].emblem);
      expect(svg).toMatch(/^<svg [^>]*aria-hidden="true"/); expect(svg).toContain('currentColor'); expect(svg).not.toMatch(/href|url\(|<image/);
    }
    expect(emblemSvg('fin', 16, 'The "Black" Fin')).toContain('role="img" aria-label="The Black Fin"');
  });

  it('battle canvas draws each identity’s own emblem path, label and trim, at phone and desktop sizes', () => {
    for (const [w, h] of [[844, 160], [667, 117], [1280, 420]] as const) {
      const seen = new Set<string>();
      for (const enemy of ['black-fin', 'salvage', 'pale-sovereign'] as ShipIdentityId[]) {
        const { canvas, texts, paths } = recordingCanvas(w, h);
        const c = createCombat(makeShip(), enemy === 'pale-sovereign');
        drawBattle(canvas, c, null, false, 0, { identities: { player: 'wayward', enemy } });
        expect(texts()).toEqual(expect.arrayContaining([SHIPS.wayward.label, SHIPS[enemy].label]));
        const emblemPaths = paths().join('|');
        seen.add(emblemPaths);
        expect(emblemPaths.length).toBeGreaterThan(0);
      }
      expect(seen.size).toBe(3);
    }
  });
});

describe('pirate marks (#31)', () => {
  it('five pirates always wear five different shapes; the original crew keep theirs', () => {
    const crew = ['rook', 'nell', 'vesper', 'recruit:1:a:Gunner', 'recruit:1:a:Mender'].map(id => ({ id }));
    const marks = assignMarks(crew);
    expect(new Set(marks.values()).size).toBe(5);
    expect(marks.get('rook')).toBe(HOME_MARKS.rook); expect(marks.get('nell')).toBe(HOME_MARKS.nell); expect(marks.get('vesper')).toBe(HOME_MARKS.vesper);
    expect([...marks.values()].every(m => MARK_SHAPES.includes(m))).toBe(true);
  });

  it('marks are recorded per voyage, so a departure never reshuffles the others', () => {
    const run = createRun(4), stock = createPortStock(4, 'sea-3-1');
    run.player.crew.push({ ...stock.items[1].recruit! }, { ...stock.items[2].recruit! });
    ensureRecords(run);
    const before = crewMarks(run);
    run.player.crew = run.player.crew.filter(p => p.id !== 'nell' && p.id !== stock.items[1].recruit!.id); ensureRecords(run);
    const after = crewMarks(run);
    for (const [id, mark] of after) expect(mark).toBe(before.get(id));
  });

  it('initials are letters, never markup, and badges escape names', () => {
    expect(initialOf('rook')).toBe('R'); expect(initialOf('  ñandu')).toBe('Ñ'); expect(initialOf('<b>Rook</b>')).toBe('B'); expect(initialOf('***')).toBe('?');
    const svg = markSvg({ shape: 'star', initial: '<', glyph: '★', label: 'star mark <' });
    expect(svg).toContain('&lt;'); expect(svg).not.toContain('><</');
    expect(pirateMark('Nell', 'circle')).toEqual({ shape: 'circle', initial: 'N', glyph: '●', label: 'circle mark N' });
  });

  it('the ship cutaway draws every pirate with the same shape and initial as their crew card', () => {
    const run = createRun(4), stock = createPortStock(4, 'sea-3-1');
    run.player.crew.push({ ...stock.items[1].recruit! }, { ...stock.items[2].recruit! }); ensureRecords(run);
    const marks = crewMarks(run);
    const c = createCombat(run.player);
    run.player.crew.forEach((p, i) => { p.room = p.destination = i; });
    const { canvas, texts, paths } = recordingCanvas(1280, 420);
    drawBattle(canvas, c, null, false, 0, { marks });
    for (const p of run.player.crew) expect(texts()).toContain(pirateMark(p.name, marks.get(p.id)!).initial);
    // One mark path per shape appears among the drawn paths (the shapes themselves, not colours).
    const drawn = paths();
    expect(new Set(drawn).size).toBeGreaterThanOrEqual(5);
  });
});

describe('combat effects, persistence and reduced motion (#31)', () => {
  const battle = (): Combat => { const c = createCombat(makeShip(), false, seeded(2)); return c; };

  it('cues become effects exactly once; effects age on the combat clock and freeze while paused', () => {
    const c = battle(), vfx = new VfxState();
    emitCue(c, { kind: 'impact', ship: 'enemy', room: 2, amount: 10 });
    emitCue(c, { kind: 'ward-break', ship: 'player', room: 0 });
    vfx.update(c); vfx.update(c); vfx.update(c);
    expect(vfx.popups.map(p => p.text)).toEqual(['−10 HULL', '◇ WARD BROKEN']);
    expect(vfx.bursts.map(b => b.kind)).toEqual(['splinter', 'shatter']);
    // Paused: elapsed does not move, so nothing expires.
    for (let i = 0; i < 100; i++) vfx.update(c);
    expect(vfx.popups).toHaveLength(2);
    c.elapsed += VFX.popupLife + .1; vfx.update(c);
    expect(vfx.popups).toHaveLength(0); expect(vfx.bursts).toHaveLength(0);
  });

  it('reduced motion: pop-ups do not rise or fade, and nothing shakes', () => {
    const c = battle(), vfx = new VfxState();
    emitCue(c, { kind: 'impact', ship: 'player', room: 4, amount: 8 }); vfx.update(c);
    const p = vfx.popups[0];
    for (const t of [0, .5, 1.2, 1.5]) {
      expect(popupMotion(p, t, true)).toEqual({ dy: -0, alpha: 1 });
      expect(shakeOffset(vfx, 'player', t * .2, true)).toEqual({ x: 0, y: 0 });
    }
    expect(popupMotion(p, .5, false).dy).toBeLessThan(0);
    expect(popupMotion(p, 1.55, false).alpha).toBeLessThan(1);
    expect(Math.abs(shakeOffset(vfx, 'player', .05, false).x) + Math.abs(shakeOffset(vfx, 'player', .05, false).y)).toBeGreaterThan(0);
    expect(popupMotion(p, 0, true, 2).dy).toBe(-30); // stacked pop-ups still separate without motion
  });

  it('effects never move rooms: hit boxes equal the layout during a shake, in either motion mode', () => {
    for (const reducedMotion of [false, true]) {
      const c = battle(), vfx = new VfxState();
      for (const kind of ['cannon', 'impact', 'ward-hit', 'ward-break', 'hook', 'clash', 'captured', 'dodge', 'ignite', 'down'] as const) emitCue(c, { kind, ship: 'player', room: 1, amount: 5, who: 'Brine', faction: 'enemy' });
      vfx.update(c);
      const { canvas, calls } = recordingCanvas(667, 117);
      const boxes = drawBattle(canvas, c, null, false, c.elapsed, { reducedMotion, vfx });
      // Crew hit points follow the sprites. Only the room rectangles must stay fixed.
      const geometry = ({ crewTargets: _, ...room }: (typeof boxes)[number]) => room;
      expect(boxes.map(geometry)).toEqual(layoutRooms(667, 117).map(geometry)); expect(boxes).toHaveLength(12);
      // Every room background is painted exactly at its hit box.
      for (const b of layoutRooms(667, 117)) expect(calls.some(k => k.op === 'fillRect' && k.args[0] === b.x && k.args[1] === b.y && k.args[2] === b.w && k.args[3] === b.h)).toBe(true);
    }
  });

  it('persistent cues remain after transient effects expire: capture, threats, fire and a broken ward', () => {
    const c = battle(), vfx = new VfxState();
    c.player.ward = 0; c.player.rooms[3].fire = .6; c.boarding.capture.player[1] = { progress: 3, captured: true };
    const boarder = c.enemy.crew[0]; boarder.shipId = 'player'; boarder.room = 1;
    emitCue(c, { kind: 'captured', ship: 'player', room: 1 }); vfx.update(c);
    c.elapsed += 10; vfx.update(c); expect(vfx.popups).toHaveLength(0);
    for (const reducedMotion of [false, true]) {
      const { canvas, texts, calls } = recordingCanvas(844, 160);
      drawBattle(canvas, c, null, false, c.elapsed, { reducedMotion, vfx });
      expect(texts()).toEqual(expect.arrayContaining(['⚑ CAPTURED', 'CAPTURED · WARD OFF']));
      expect(calls.some(k => k.op === 'setLineDash' && (k.args[0] as number[]).join() === '5,9')).toBe(true); // broken-ward arc
    }
  });

  it('a simulated fight renders every frame without errors in both motion modes', () => {
    const c = createCombat(makeShip(), true, seeded(11)), vfx = new VfxState(); c.paused = false;
    for (let i = 0; i < 900 && !c.result; i++) {
      step(c, .1); vfx.update(c);
      if (i % 30 === 0) for (const reducedMotion of [false, true]) { const { canvas } = recordingCanvas(667, 117); expect(() => drawBattle(canvas, c, 'rook', i % 60 === 0, c.elapsed, { reducedMotion, vfx })).not.toThrow(); }
    }
  });

  it('stylesheets keep effects out of the way of taps and provide static motion alternatives', async () => {
    // Vitest stubs CSS imports, so read the file itself (Node built-in, test only).
    const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as { readFileSync(url: URL, enc: string): string };
    const css = fs.readFileSync(new URL('./polish.css', import.meta.url), 'utf8');
    expect(css).toMatch(/#battle-canvas,\.pause-banner\{pointer-events:none\}/);
    expect(css).toMatch(/@media\(prefers-reduced-motion:reduce\)\{\.mutiny-risk\[data-level="mutinous"\]\{animation:none/);
    for (const q of ['max-height:470px', 'max-height:374px']) expect(css).toContain(q);
  });
});
