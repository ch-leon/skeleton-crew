// Exercise the same camera, timeline and layered drawing that a phone reviewer sees.
import assert from 'node:assert/strict';
const { webkit, chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright');
const url = process.argv[2] || 'http://127.0.0.1:5173/skeleton-crew/shot.html';
const sizes = [
  [667, 320],
  [844, 390],
  [320, 568],
  [390, 844],
  [667, 375],
  [568, 320],
  [932, 430],
  [1366, 768],
];
for (const engine of [webkit, chromium]) {
  const b = await engine.launch();
  try {
    const p = await b.newPage({ isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const errors = [];
    p.setDefaultTimeout(6000);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    // Count reports from the sound engine by the low fundamental of the discharge.
    await p.addInitScript(() => {
      window.reports = 0;
      const createGain = AudioContext.prototype.createGain;
      AudioContext.prototype.createGain = function (...args) {
        window.sound = this;
        return createGain.apply(this, args);
      };
      const play = AudioParam.prototype.setValueAtTime;
      AudioParam.prototype.setValueAtTime = function (...args) {
        if (args[0] === 166) {
          window.reports++;
          // Read after the drawing and timeline updates in this animation frame.
          queueMicrotask(() => {
            window.reportFrame = [window.sound.state, document.querySelector('#step').textContent];
          });
        }
        return play.apply(this, args);
      };
    });
    const capture = async (name) => {
      if (process.env.CAPTURES)
        await p.screenshot({
          path: process.env.CAPTURES + '/' + engine.name() + '-shot-' + name + '.png',
          scale: 'css',
        });
    };
    const tap = (q) => p.tap(q);
    const jump = async (q) => {
      await tap(q);
      await p.waitForTimeout(210);
    };
    const clock = () => p.inputValue('#scrub');
    const image = (save) =>
      p.locator('#ship').evaluate((c, save) => {
        if (save) window.still = c.toDataURL();
        else return window.still === c.toDataURL();
      }, save);
    const room = '[data-room="5"]';
    const box = () => p.locator(room).boundingBox();
    const focused = () => p.locator('#rooms [aria-pressed=true]').textContent();
    const verify = async () => {
      const blocked = await p.evaluate(() =>
        [...document.querySelectorAll('button:not([data-room]),a,input')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.left < -0.5 ||
              r.top < -0.5 ||
              r.right > innerWidth + 0.5 ||
              r.bottom > innerHeight + 0.5 ||
              r.width < 43.5 ||
              r.height < 43.5 ||
              !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            );
          })
          .map((e) => e.id || e.textContent),
      );
      assert.deepEqual(blocked, [], JSON.stringify(p.viewportSize()));
    };
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height });
      await p.goto(url + '?frame=349');
      await p.waitForSelector(room);
      await verify();
      const home = await box();
      assert.ok(home.height >= 44 && home.width >= 44, 'accessible room size');
      if (width === 667 || width === 844 || width === 390) await capture(width + 'x' + height + '-whole');
      await image(true);
      await jump(room);
      assert.ok((await box()).width > home.width * 1.4);
      assert.equal(await focused(), 'Cannons');
      assert.equal(await clock(), '349');
      if (width === 667 || width === 844 || width === 390) await capture(width + 'x' + height + '-gun');
      await jump('#quick button:first-child');
      assert.equal(await focused(), 'Lookout');
      await jump('#quick button:last-child');
      assert.equal(await focused(), 'Cargo');
      assert.equal(await clock(), '349');
      await jump('#fit');
      assert.equal(await clock(), '349');
      assert.ok(await image(false), 'the same instant must render identically after moving the camera');
      await tap('#mute');
      await tap('#crowd');
      await tap('#motion');
      await jump('#rook');
      assert.equal(await p.locator('#step').textContent(), 'Fire');
      assert.equal(await p.evaluate(() => window.reports), 0);
      if (process.env.CAPTURES && (width === 667 || width === 844)) {
        await p.waitForSelector('output:empty', { state: 'attached' });
        await capture(width + 'x' + height + '-crowd');
      }
    }
    await p.setViewportSize({ width: 844, height: 390 });
    await p.goto(url);
    await tap('#play');
    await jump('#quick button:nth-child(2)');
    // A very quick pause and resume used to leave WebKit's audio suspended.
    await p.locator('#play').evaluate((play) => {
      play.click();
      play.click();
    });
    await jump('#quick button:nth-child(3)');
    assert.equal(await p.evaluate(() => window.sound.state), 'running');
    await jump('#fit');
    assert.ok(Number(await clock()) > 0);
    await tap('#play');
    const paused = await clock();
    await jump('#rook');
    assert.equal(await clock(), paused);
    await p.fill('#scrub', '320');
    await tap('#play');
    await jump('#fit');
    await jump('#plus');
    await jump('#minus');
    await p.waitForFunction(() => document.querySelector('#play b').textContent === 'Replay');
    assert.equal(await clock(), '480');
    assert.equal(await p.evaluate(() => window.reports), 1);
    assert.deepEqual(await p.evaluate(() => window.reportFrame), ['running', 'Fire']);
    await tap('#mute');
    await p.fill('#scrub', '341');
    await tap('#play');
    await p.waitForFunction(() => document.querySelector('#scrub').valueAsNumber >= 370);
    await tap('#play');
    assert.equal(await p.evaluate(() => window.reports), 1, 'muted playback crosses fire silently');
    await tap('#speed');
    await tap('#loop');
    await p.fill('#scrub', '467');
    await tap('#play');
    await p.waitForTimeout(545);
    await tap('#play');
    assert.ok(Number(await clock()) < 150);
    assert.equal(await p.evaluate(() => window.reports), 1);
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.goto(url + '?room=5&frame=349&crew=3&mute=1');
    await p.waitForSelector(room);
    assert.equal(await p.locator('#motion').getAttribute('aria-pressed'), 'true');
    assert.equal(await p.locator('#crowd').getAttribute('aria-pressed'), 'true');
    assert.equal(await p.locator('#mute').getAttribute('aria-pressed'), 'true');
    assert.equal(await clock(), '349');
    await image(true);
    await p.fill('#scrub', '380');
    assert.ok(await image(false), 'reduced motion holds the same discharge drawing');
    await p.fill('#scrub', '349');
    const drag = await box();
    await p.mouse.move(410, 145);
    await p.mouse.down();
    await p.mouse.move(535, 201, { steps: 6 });
    await p.mouse.up();
    assert.ok((await box()).x > drag.x + 40);
    assert.equal(await clock(), '349');
    if (engine === chromium) {
      await jump('#fit');
      const cdp = await p.context().newCDPSession(p);
      const touch = (type, list) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: list.map((x, id) => ({ x, y: 166, id })) });
      const before = await box();
      await touch('touchStart', [350, 450]);
      for (let i = 1; i <= 6; i++) await touch('touchMove', [350 - i * 18, 450 + i * 18]);
      await touch('touchEnd', []);
      const after = await p.locator(room).evaluate((el) => el.style.width);
      assert.ok(parseFloat(after) > before.width * 2);
      assert.equal(await clock(), '349');
    }
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      sizes.length,
      'sizes, navigation, frozen frames, playback, muted and single discharge passed',
    );
  } finally {
    await b.close();
  }
}
