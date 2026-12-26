import assert from 'node:assert/strict';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_CORE || 'playwright');
const src = process.argv[2] || 'http://127.0.0.1:5173/skeleton-crew/views.html';
for (const engine of [webkit, chromium]) {
  const b = await engine.launch();
  try {
    const p = await b.newPage({
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
      viewport: { width: 844, height: 390 },
    });
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
    });
    p.setDefaultTimeout(4000);
    const tap = (s) => p.tap(s);
    const box = (s) => p.locator(s).boundingBox();
    const move = async (s) => {
      await tap(s);
      await p.waitForTimeout(235);
    };
    const snap = async (name) => {
      if (process.env.CAPTURES)
        await p.screenshot({
          path: process.env.CAPTURES + '/' + engine.name() + '-' + name + '.png',
          scale: 'css',
        });
    };
    const drag = async (s, dx, dy) => {
      const r = await box(s),
        x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x + dx, y + dy, { steps: 7 });
      await p.mouse.up();
    };
    const status = () =>
      p.evaluate(() =>
        ['toggle', 'target', 'aim-verb', 'chosen', 'where'].map(
          (id) => document.getElementById(id).innerText,
        ),
      );
    const checkTargets = async (width, height) => {
      const bad = await p.evaluate(() =>
        [...document.querySelectorAll('main button')]
          .filter((btn) => {
            const r = btn.getBoundingClientRect();
            if (!btn.getClientRects().length) return false;
            return (
              r.width < 43.95 ||
              r.height < 43.95 ||
              r.x < 0 ||
              r.y < 0 ||
              r.right > innerWidth + 0.5 ||
              r.bottom > innerHeight + 0.5 ||
              !btn.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            );
          })
          .map((x) => x.outerHTML.slice(0, 105)),
      );
      assert.deepEqual(bad, [], width + 'x' + height + ' ' + JSON.stringify(bad));
    };
    await p.goto(src);
    await p.waitForSelector('#room-0');
    for (const [width, height] of [
      [390, 844],
      [667, 320],
      [844, 390],
      [320, 568],
      [320, 455],
      [375, 500],
      [390, 520],
      [534, 540],
      [375, 667],
      [932, 430],
      [768, 1024],
      [550, 770],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(100);
      for (const ship of ['enemy', 'player']) {
        await tap('#' + ship);
        assert.equal(await p.locator('#rooms button').count(), 6, ship + ' ' + width + 'x' + height);
        await checkTargets(width, height);
      }
      await move('[data-deck="1"]');
      await checkTargets(width, height);
      await move('#fit');
      assert.equal(await p.locator('#rooms button').count(), 6);
    }
    await p.setViewportSize({ width: 844, height: 390 });
    await p.waitForTimeout(170);
    // Switching ships while a pointer is held must never turn a pending tap
    // on the Wayward into an order at the same room number on the Black Fin.
    const ward = await box('#room-1');
    await p.mouse.move(ward.x + ward.width / 2, ward.y + ward.height / 2);
    await p.mouse.down();
    await p.locator('#aim').focus();
    await p.keyboard.press('Enter');
    await p.mouse.up();
    assert.equal((await status())[1], 'Cannons');
    assert.equal((await status())[2], 'Cancel');
    await tap('#aim');
    await tap('#player');
    const initial = await box('#room-0');
    await move('[data-deck="1"]');
    assert.ok((await box('#room-0')).width > initial.width * 2);
    await snap('close');
    await move('[data-deck="0"]');
    assert.equal(await p.locator('#rooms button').count(), 0);
    await snap('weather');
    await move('[data-deck="2"]');
    await move('#fit');
    assert.deepEqual(await box('#room-0'), initial);
    await tap('#aim');
    const planned = await status();
    assert.equal(planned[2], 'Cancel');
    await drag('#room-6', 100, 50);
    assert.deepEqual(await status(), planned);
    await move('[data-deck="2"]');
    await move('#fit');
    await move('#more');
    await move('#less');
    assert.deepEqual(await status(), planned);
    const touch = engine === chromium ? await p.context().newCDPSession(p) : null;
    if (touch) {
      const send = (type, points) =>
        touch.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: points.map(([x, y], id) => ({ x, y, id })),
        });
      const a = await box('#room-7');
      const x = a.x + a.width / 2,
        y = a.y + a.height / 2;
      await send('touchStart', [
        [x - 30, y],
        [x + 30, y],
      ]);
      for (let i = 1; i <= 7; i++)
        await send('touchMove', [
          [x - 30 - 12 * i, y],
          [x + 30 + 12 * i, y],
        ]);
      await send('touchEnd', []);
      assert.ok((await box('#room-7')).width > a.width * 2);
      assert.deepEqual(await status(), planned);
      const old = await box('#room-7');
      await send('touchStart', [[x, y]]);
      for (let i = 1; i <= 7; i++) await send('touchMove', [[x - 20 * i, y + 10 * i]]);
      await send('touchEnd', []);
      const moved = await box('#room-7');
      // The left edge clips at the deck controls during the pan.
      assert.ok(moved.x + moved.width < old.x + old.width - 45 && moved.y > old.y + 25);
      assert.deepEqual(await status(), planned);
      await move('#fit');
    }
    await tap('#room-7');
    assert.equal((await status())[1], 'Ward');
    await tap('#nell');
    await tap('#board');
    const boarding = await status();
    await drag('#room-8', -150, 22);
    await move('[data-deck="1"]');
    await drag('#room-6', 120, 0);
    await move('#fit');
    assert.deepEqual(await status(), boarding);
    await tap('#room-9');
    assert.equal((await status())[4], 'Boarding');
    await tap('#cancel');
    await tap('#clear');
    await tap('#pause');
    await tap('#player');
    await drag('#room-1', 120, -51);
    await move('[data-deck="2"]');
    await tap('#enemy');
    await tap('#sea');
    await tap('#player');
    assert.match((await status())[0], /Pause/);
    await tap('#pause');
    await tap('#help');
    const drill = p.locator('#studies a[href="./shot.html"]');
    const [replay] = await Promise.all([p.waitForEvent('popup'), drill.tap()]);
    await replay.waitForSelector('#play');
    await replay.tap('#duel');
    await replay.waitForSelector('#room-0');
    await replay.close();
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'passed gestures, camera safety and study links');
  } finally {
    await b.close();
  }
}
