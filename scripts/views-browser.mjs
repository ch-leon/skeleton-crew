// npm run dev -- --port 4761, then node scripts/views-browser.mjs [URL].
// Set PLAYWRIGHT_CORE to a local playwright-core/index.mjs if installed elsewhere.
import assert from 'node:assert/strict';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_CORE || 'playwright');
const url = new URL(process.argv[2] || 'http://127.0.0.1:4761/skeleton-crew/views.html');
const names = ['Cannons', 'Ward-witch', 'Sails', 'Bilge pumps', 'Cargo hold', 'Quarters'];
const short = ['Cannons', 'Ward', 'Sails', 'Pumps', 'Cargo', 'Quarters'];

async function run(engine, deviceScaleFactor) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ hasTouch: true, isMobile: true, deviceScaleFactor,
      viewport: { width: 844, height: 390 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => localStorage.setItem('skeleton-crew.voyage', 'original'));
    const tap = selector => page.tap(selector);
    const read = selector => page.textContent(selector);
    const snap = async name => {
      if (process.env.CAPTURES) await page.screenshot({
        path: `${process.env.CAPTURES}/${engine.name()}-${name}.png`, scale: 'css',
      });
    };
    const at = async (width, height) => {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    };
    const button = async selector => {
      const el = page.locator(selector);
      const box = await el.boundingBox();
      assert(box && box.width >= 44 && box.height >= 44, selector + ' needs a full touch area');
      assert(await el.evaluate(b => {
        const r = b.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === b;
      }), selector + ' covered');
      return el;
    };
    const inspect = async side => {
      const enemy = side === 'enemy';
      await tap('#' + side);
      assert.equal(await page.locator('#rooms button').count(), 6);
      assert.equal(await page.locator(`[data-ship="${enemy ? 'player' : 'enemy'}"]`).count(), 0);
      for (const [i, name] of names.entries()) {
        const room = await button(`[data-ship="${side}"][data-room="${i}"]`);
        const label = await room.getAttribute('aria-label');
        assert(label.startsWith(enemy ? 'Black Fin' : 'Wayward') && label.includes(name), label);
        await room.tap();
        if (await page.isVisible('#clear')) {
          assert.equal(await read('#where'), short[i]);
          await tap('#clear');
        } else assert((await read('#message')).startsWith(short[i]));
        assert.equal(await read('#target'), 'Cannons');
      }
    };
    await page.goto(url.href);
    await page.waitForLoadState('networkidle');
    await snap('opening');
    // WebKit can cache a transparent first composition if the sprite sheets
    // have loaded but haven't decoded. Sample the empty Cargo room on first paint.
    assert(await page.evaluate(() => {
      const canvas = document.querySelector('canvas'), b = document.querySelector('#room-4');
      const ratio = canvas.width / canvas.clientWidth;
      const pixels = canvas.getContext('2d').getImageData(b.offsetLeft * ratio,
        (b.offsetTop + 20) * ratio, b.offsetWidth * ratio, (b.offsetHeight - 26) * ratio);
      return new Set(new Uint32Array(pixels.data.buffer)).size > 40;
    }), 'Cargo art missing');
    for (const [w, h] of [[844,390], [667,320], [390,844]]) {
      await at(w,h);
      await inspect('player');
      await inspect('enemy');
      await tap('#sea');
      assert.equal(await page.locator('#rooms button').count(), 12);
      for (let i = 0; i < 12; i++) await button('#room-' + i);
    }
    await at(667,375);
    await tap('#nell');
    await tap('#room-5');
    assert.match(await read('#message'), /Nell → Quarters/);
    await tap('#post');
    await tap('#room-1');
    await tap('#help');
    await tap('#mute');
    await tap('#motion');
    await tap('#recall');
    assert.match(await page.getAttribute('#nell', 'aria-label'), /→ Quarters · Post Quarters/);
    await tap('#power');
    await tap('[data-power="pumps"][data-step="-1"]');
    await tap('[data-power="cannons"][data-step="1"]');
    assert.equal(await read('#points-cannons'),'3/3');
    await tap('#close');
    await tap('#aim');
    await tap('#sea');
    await tap('#enemy');
    await tap('#room-11');
    assert.equal(await read('#target'), 'Quarters');
    await tap('#aim');
    await tap('#aim');
    await tap('#room-6');
    assert.equal(await read('#target'), 'Quarters');
    await tap('#nell');
    await tap('#board');
    await tap('#clear');
    await tap('#room-8');
    assert.equal(await read('#nell-duty'), '→ Quarters');
    await tap('#nell');
    await tap('#board');
    await tap('#sea');
    await tap('#room-0');
    assert.match(await read('#message'), /Board · Choose where Nell lands/);
    assert.equal(await read('#nell-duty'), '→ Quarters');
    await tap('#room-8');
    assert.equal(await read('#where'), 'Boarding');
    await tap('#cancel');
    assert.equal(await read('#where'), 'Pumps');
    await tap('#board');
    await tap('#room-9');
    assert.equal(await read('#target'), 'Quarters');

    // Drive the browser frame clock in small increments without accessing game state.
    // Two 100ms simulation steps fit in a frame, below the game's 250ms cap.
    await page.addInitScript(() => {
      let clock = 0, frames = [];
      window.requestAnimationFrame = f => frames.push(f);
      Object.defineProperty(performance, 'now', { value: () => clock });
      window.advanceClock = ms => {
        while (ms > 0) {
          clock += Math.min(ms, 200);
          ms -= 200;
          const callbacks = frames;
          frames = [];
          for (const f of callbacks) f(clock);
        }
      };
    });
    await page.reload();
    const advance = ms => page.evaluate(n => window.advanceClock(n), ms);
    await tap('#nell');
    await tap('#board');
    await tap('#room-9');
    await tap('#pause');
    await advance(7000);
    await tap('#nell');
    await tap('#retreat');
    assert.equal(await read('#where'), 'Retreating');
    await tap('#pause');
    await advance(5500);
    await tap('#room-9');
    assert.match(await page.getAttribute('#pause', 'aria-label'), /Paused/);
    assert.match(await page.getAttribute('#nell', 'aria-label'), /Wayward · Cargo/);
    await tap('#help');
    await tap('#restart');
    await tap('#retry');
    await tap('#aim');
    await tap('#room-7');
    await tap('#pause');
    await advance(11200);
    await tap('#sea');
    await advance(4400);
    await tap('#enemy');
    assert.equal(await read('#boarding'), 'Boarder · Cannons');
    assert.match(await read('#shot'), /Shot · Cargo/);
    assert.equal(await read('#toggle'), 'Ⅱ Pause');
    await snap('warnings');
    await tap('#player');
    assert.equal(await page.locator('[data-ship=player]').count(), 6);
    await tap('#enemy');
    await advance(16500);
    assert.match(await read('#message'), /Cannons open · Keel/);
    await snap('repair');
    await tap('#rook');
    await tap('#room-5');
    await tap('#pause');
    await advance(4200);
    assert.equal(await read('#rook-duty'), 'Healing');
    await snap('healing');
    await tap('#help');
    await tap('#restart');
    await tap('#retry');
    await tap('#pause');
    await advance(224000);
    assert.equal(await read('#heading'), 'Victory');
    await tap('#retry');
    await tap('#power');
    for (const name of ['cannons','ward']) {
      for (let i = 0; i < 2; i++) await tap('[data-power=' + name + '][data-step="-1"]');
    }
    await tap('#close');
    await tap('#pause');
    await advance(423000);
    assert.equal(await read('#heading'), 'Defeat');
    await tap('#retry');
    assert.equal(await read('#time'), '0:00');
    const full = new URL(url);
    full.searchParams.set('crew', '5');
    await page.goto(full.href);
    await at(667,320);
    await snap('five');
    const fifth = await button('#crew button:nth-child(5)');
    await fifth.tap();
    await tap('#room-2');
    assert.match(await read('#message'), /→ Sails/);
    assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), { 'skeleton-crew.voyage': 'original' });
    assert.deepEqual(errors, []);
    console.log(engine.name() + ' passed');
  } finally {
    await browser.close();
  }
}
await Promise.all([run(chromium, 1), run(webkit, 2)]);
