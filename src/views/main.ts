import { Lens, layout, touchArea, deckNames, place } from './lens';
import { inkScene, profile } from './ink';
import { gestures } from '../decks/camera';
import './phone.css';
import { createAudio, type Sfx } from '../audio';
import { type Pirate, ROOM_NAMES, SYSTEMS, type System } from '../combat';
import { postOffer, roomLabel } from '../commands';
import { CueReader, type CueKind } from '../cues';
import { assignMarks, emblemSvg, markSvg, pirateMark } from '../identity';
import { systemReadout } from '../readouts';
import { drawBattle, type Box } from '../render';
import { crewColor } from '../render-crew';
import { VfxState } from '../vfx';
import { Duel, shortNames, type Camera } from './battle';
import { detail, duty, message, nextShot, threats } from './readouts';

const lens = new Lens();
// The CSS controls follow the entire viewport. The canvas may be wider than
// it is tall even in portrait once the command bars take their share.
const bottomControls = matchMedia('(orientation: portrait) and (max-width: 534px)');
const field = inkScene();
let glideUntil = 0;
let cancelGesture: () => void;
function glide() {
  if (reduced) return;
  lens.glide();
  glideUntil = performance.now() + 190;
}
const root = document.querySelector('main')!;
const dialog = document.querySelector('dialog')!;
const $ = (id: string) => document.getElementById(id)!;
const put = (id: string, value: string) => {
  if ($(id).textContent !== value) $(id).textContent = value;
};
const icon = (d: string) =>
  `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const waves = icon('M2 10q2-3 5 0t5 0t5 0t5 0 M2 16q2-3 5 0t5 0t5 0t5 0 M8 5l4-3 4 3');
const reticle = icon('M12 4a8 8 0 1 0 .01 0M12 2v5m0 10v5M2 12h5m10 0h5M12 11v2');
const bolt = icon('M14 2L4 14h7l-1 8 10-12h-8z');
const book = icon('M5 3h14v18H5q-4-3 0-5h14M3 19V6q0-3 2-3M9 8h6M9 12h4');
const audio = createAudio({ storage: () => null });
const cues = new CueReader();
const sfx: Partial<Record<CueKind, Sfx>> = {
  cannon: 'cannon',
  impact: 'hull',
  'ward-hit': 'ward',
  'ward-break': 'ward-break',
  hook: 'hook',
  clash: 'clash',
  ignite: 'fire',
  victory: 'victory',
  defeat: 'defeat',
};
const media = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = media.matches;
let duel: Duel, vfx: VfxState, marks: ReturnType<typeof assignMarks>;
let lastTime = 0,
  pending = 0,
  instance = 0,
  boxes: Box[] = [];

function shipButton(side: 'player' | 'enemy') {
  return `<button id="${side}" class="ship" data-camera="${side}">
    ${emblemSvg(side === 'player' ? 'compass-anchor' : 'fin', 32)}
    <span class="title"><b id="${side}-name"></b><strong id="${side}-hp"></strong></span>
    <span class="gauge"><i id="${side}-bar"></i></span>
    <small id="${side}-stats"></small></button>`;
}
function crewButton(p: Pirate) {
  return `<button class="mate" data-id="${p.id}" id="${p.id}" style="--ink:${crewColor(duel.combat, p)}">
    <span class="face"><canvas width="112" height="112" aria-hidden="true"></canvas>${markSvg(pirateMark(p.name, marks.get(p.id)!), 19)}</span>
    <span class="job"><b>${p.name}</b><small id="${p.id}-duty"></small></span>
    <i id="${p.id}-life"></i></button>`;
}

function start() {
  duel = new Duel(new URLSearchParams(location.search).get('crew') === '5');
  instance++;
  marks = assignMarks(duel.combat.player.crew);
  vfx = new VfxState();
  root.innerHTML = `
    <header>
      ${shipButton('player')}
      <button id="sea" data-camera="sea">${waves}Sea</button>
      <button id="pause"><b id="toggle"></b><small id="time"></small></button>
      ${shipButton('enemy')}
    </header>
    <section id="strip">
      <span id="message" role="status"></span>
      <div role="status" aria-label="Danger on the Wayward" id="threats"><b id="boarding"></b><b id="shot"></b><b id="hazard"></b></div>
    </section>
    <section id="water"><canvas aria-hidden="true"></canvas><div id="rooms"></div>
    <nav id="quick" aria-label="Jump to a deck">${deckNames.map((title, i) => `<button data-deck="${i}">${title}</button>`).join('')}</nav>
    <div id="zoom">
      <button id="more" aria-label="Zoom in">+</button>
      <button id="fit" title="Whole ship" aria-label="Fit ship">${icon('M3 9V3H9M15 3H21V9M3 15V21H9M15 21H21V15M8 12H16')}</button>
      <button id="less" aria-label="Zoom out">−</button>
    </div>
    </section>
    <footer>
      <button id="aim"><b>${reticle}<span id="aim-verb"></span></b><small id="target"></small><i id="charge"></i></button>
      <div id="crew" class="row">${duel.combat.player.crew.map(crewButton).join('')}</div>
      <div id="actions" class="row">
        <button id="clear"><b id="chosen"></b><small id="where"></small></button>
        <button id="post">Set post<small id="station"></small></button>
        <button id="board">Board</button>
        <button id="retreat">Retreat</button>
        <button id="cancel">Cancel order</button>
      </div>
      <button id="power">${bolt}Power</button>
      <button id="help" aria-label="Help, crew orders and settings">${book}Help</button>
    </footer>`;
  for (const p of duel.combat.player.crew) profile($(p.id).querySelector('canvas')!.getContext('2d')!, p.id);
  $('crew').classList.toggle('many', duel.combat.player.crew.length > 3);
  lastTime = performance.now();
  pending = 0;
  lens.stop();
  lens.resize($('water').clientWidth, $('water').clientHeight, bottomControls.matches);
  lens.fitShip();
  cancelGesture = gestures($('rooms'), lens, paint, (_, event, button) => {
    if (dialog.open || duel.combat.result) return;
    audio.unlock();
    tap(button, event);
  });
  refresh();
}

function paint() {
  const { combat: c, camera, ui } = duel;
  const canvas = document.querySelector('canvas')!;
  vfx.update(c);
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  lens.resize(w, h, bottomControls.matches);
  const now = performance.now();
  $('quick').hidden = $('zoom').hidden = camera === 'sea';
  const full = lens.scale === lens.fit;
  for (const btn of $('quick').querySelectorAll('button'))
    btn.setAttribute('aria-pressed', String(!full && Number(btn.dataset.deck) === lens.deck));
  ($('more') as HTMLButtonElement).disabled = lens.scale >= lens.max - 0.001;
  ($('less') as HTMLButtonElement).disabled = full;
  boxes = drawBattle(canvas, c, ui.selectedId, ui.mode === 'aim', c.elapsed, {
    vfx,
    marks,
    reducedMotion: reduced,
    layout: (w, h) => layout(camera, w, h, lens, now),
    cutawayLabels: shortNames,
    ...field(duel, reduced),
  });
  const layer = $('rooms');
  // Never reuse an enemy button as a Wayward button under a held finger. Only
  // visible rooms exist in the tab order. Reuse those nodes across engine ticks.
  if (layer.dataset.camera !== camera) {
    layer.dataset.camera = camera;
    layer.replaceChildren();
  }
  const viewport = camera === 'sea' ? h : lens.h;
  const rails = camera !== 'sea' && !lens.portrait;
  const left = rails ? $('quick').offsetLeft + $('quick').offsetWidth : 0;
  const right = rails ? $('zoom').offsetLeft : w;
  for (const [key, box] of boxes.entries()) {
    const ship = box.enemy ? 'enemy' : 'player';
    if (camera !== 'sea' && camera !== ship) continue;
    let b = document.getElementById('room-' + key);
    const area = touchArea(box, w, viewport, left, right);
    if (!area) {
      b?.remove();
      continue;
    }
    if (!b) {
      b = document.createElement('button');
      b.id = 'room-' + key;
      b.dataset.key = String(key);
      b.dataset.ship = ship;
      b.dataset.room = String(box.index);
      layer.append(b);
    }
    const context = duel.roomContext(ship, box.crewTargets[0]?.id ?? null);
    const label = roomLabel(c, context.ui, ship, box.index, context.visible);
    b.setAttribute('aria-label', (box.enemy ? 'Black Fin · ' : 'Wayward · ') + label);
    const { x, y, width, height } = area;
    b.style.cssText = `left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
    b.classList.toggle('inspect', duel.inspected?.ship === ship && duel.inspected.room === box.index);
  }
}
function refresh() {
  const { combat: c, selected: p, ui, camera } = duel;
  for (const cue of cues.read(c)) {
    const sound = sfx[cue.kind];
    if (sound) audio.play(sound, `${instance}-${cue.seq}`);
  }
  for (const side of ['player', 'enemy'] as const) {
    const s = c[side],
      home = side === 'player';
    const name = home ? 'Wayward' : 'Black Fin';
    const caption = camera === side ? name : home ? 'Your ship' : 'View enemy';
    const hp = Math.ceil(s.hull);
    const stats = `Ward ${Math.ceil(s.ward)} · Shot ${nextShot(c, side)}`;
    put(side + '-name', caption);
    put(side + '-hp', String(hp));
    put(side + '-stats', stats);
    $(side + '-bar').style.width = (100 * s.hull) / s.maxHull + '%';
    $(side).setAttribute('aria-label', `${caption} · ${name} ${hp} hull · ${stats}`);
    $(side).setAttribute('aria-pressed', String(side === camera));
  }
  $('sea').setAttribute('aria-pressed', String(camera === 'sea'));
  $('pause').classList.toggle('paused', c.paused);
  $('pause').setAttribute(
    'aria-label',
    c.paused ? 'Paused · ' + (c.elapsed ? 'Resume' : 'Start') : 'Pause battle',
  );
  put('toggle', c.paused ? (c.elapsed ? '▶ Resume' : '▶ Start') : 'Ⅱ Pause');
  const time = Math.floor(c.elapsed + 1e-6);
  put('time', `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`);
  const warnings = threats(c);
  put('boarding', warnings.boarding);
  put('shot', warnings.shot);
  put('hazard', warnings.hazard);
  $('threats').hidden = !Object.values(warnings).some(Boolean);
  $('player').classList.toggle('danger', !$('threats').hidden);
  put('message', message(duel));
  const aiming = ui.mode === 'aim';
  put('aim-verb', aiming ? 'Cancel' : 'Aim');
  put('target', shortNames[c.target]);
  $('aim').setAttribute('aria-pressed', String(aiming));
  $('aim').setAttribute(
    'aria-label',
    `${aiming ? 'Cancel aim' : 'Aim cannons'} · Repeat at ${ROOM_NAMES[c.target]}`,
  );
  $('charge').style.width = 100 * c.player.charge + '%';
  for (const q of c.player.crew) {
    put(q.id + '-duty', duty(c, q));
    $(q.id + '-life').style.width = q.health + '%';
    $(q.id).setAttribute('aria-label', detail(c, q));
    $(q.id).classList.toggle('hurt', q.health < 40);
  }
  const editing = p && c.paused;
  $('crew').hidden = !!editing;
  $('actions').hidden = !editing;
  if (p && editing) {
    const post = postOffer(c, p);
    const boarding = ui.mode === 'board';
    const home = p.shipId === 'player';
    const cooldown = Math.ceil(c.boarding.hooks.player.cooldown);
    put('chosen', boarding ? '× Cancel' : '× ' + p.name);
    put('where', boarding ? 'Boarding' : duty(c, p));
    $('clear').setAttribute(
      'aria-label',
      boarding ? 'Cancel boarding selection' : 'Close ' + p.name + ' orders',
    );
    $('post').hidden = post === null || boarding;
    put('station', post === null ? '' : shortNames[post]);
    $('cancel').hidden = !p.transit || p.transit.phase === 'crossing';
    $('board').hidden = !home || !!p.transit || boarding;
    $('retreat').hidden = home || !!p.transit;
    put('board', cooldown ? `Hook ${cooldown}s` : 'Board');
    ($('board') as HTMLButtonElement).disabled = !!cooldown;
  }
  paint();
}

function tap(b: HTMLButtonElement, event: MouseEvent) {
  cancelGesture();
  const { camera, key, id } = b.dataset;
  if (camera) {
    lens.stop();
    lens.fitShip();
    duel.look(camera as Camera);
    refresh();
    return;
  }
  if (b.closest('#quick,#zoom')) {
    glide();
    if (b.dataset.deck !== undefined) {
      const deck = Number(b.dataset.deck);
      const person = duel.selected;
      const selectedRoom =
        person && person.shipId === duel.camera
          ? person.room
          : duel.camera === 'enemy'
            ? duel.combat.target
            : undefined;
      const point = selectedRoom === undefined ? null : place(duel.camera === 'enemy', selectedRoom);
      lens.jump(
        deck,
        point && point.row + 1 === deck
          ? point.col
          : lens.scale === lens.fit && deck === 1
            ? place(duel.camera === 'enemy', 0).col
            : undefined,
      );
    } else if (b.id === 'fit') lens.fitShip();
    else lens.zoom(b.id === 'more' ? 1.45 : 1 / 1.45);
    paint();
    return;
  }
  if (key) {
    const box = boxes[Number(key)];
    const bounds = $('water').getBoundingClientRect();
    const distance = (point: { x: number; y: number }) =>
      event.detail || event.type === 'pointerup'
        ? Math.hypot(point.x + bounds.left - event.clientX, point.y + bounds.top - event.clientY)
        : 0;
    const closest = [...box.crewTargets].sort((a, b) => distance(a) - distance(b))[0];
    duel.room(box.enemy ? 'enemy' : 'player', box.index, closest?.id ?? null);
  } else if (id) {
    duel.crew(id);
    const selected = duel.selected;
    if (selected && lens.scale > lens.fit) {
      const pt = place(selected.shipId === 'enemy', selected.room);
      glide();
      lens.jump(pt.row + 1, pt.col);
    }
  } else
    switch (b.id) {
      case 'pause':
        duel.toggle();
        break;
      case 'aim':
        lens.stop();
        lens.fitShip();
        duel.aim();
        break;
      case 'clear':
        duel.clear();
        break;
      case 'board':
        lens.stop();
        lens.fitShip();
        duel.board();
        break;
      case 'retreat':
        duel.retreat();
        break;
      case 'post':
        duel.post();
        break;
      case 'cancel':
        duel.cancel();
        break;
      case 'help':
        showMenu();
        break;
      case 'power':
        showPower();
        break;
    }
  pending = 0;
  lastTime = performance.now();
  refresh();
}
root.addEventListener('click', (e) => {
  if (dialog.open || duel.combat.result) return;
  audio.unlock();
  const button = (e.target as Element).closest('button');
  // Pointer taps pass through the gesture filter first. Accept keyboard activation here.
  if (button && (!button.dataset.key || e.detail === 0)) tap(button, e);
});

function openDialog(title: string, body: string, finish = false) {
  freeze();
  dialog.innerHTML = `<header><h1 id="heading">${title}</h1>${finish ? '' : '<button id="close">Done</button>'}</header>${body}`;
  dialog.showModal();
  dialog.scrollTop = 0;
}
function showPower() {
  openDialog(
    'Ship power',
    `<div class="budget"><b id="free"></b><span>Use − to free power, then + to assign.</span></div>
    <div class="grid">${SYSTEMS.map(
      (s, i) => `<div class="system">
      <button data-power="${s}" data-step="-1" aria-label="Remove power from ${shortNames[i]}">−</button>
      <div><b>${shortNames[i]} <span id="points-${s}"></span></b><small id="output-${s}"></small></div>
      <button data-power="${s}" data-step="1" aria-label="Add power to ${shortNames[i]}">+</button>
    </div>`,
    ).join('')}</div>`,
  );
  powerReadouts();
}
function powerReadouts() {
  const c = duel.combat;
  const free = 6 - Object.values(c.player.power).reduce((a, b) => a + b, 0);
  put('free', `${free} of 6 free`);
  for (const s of SYSTEMS) {
    const { value, unit, cause } = systemReadout(c, s);
    put('points-' + s, `${c.player.power[s]}/3`);
    put('output-' + s, `${value} ${unit}${cause ? ' · ' + cause.word : ''}`);
    for (const b of dialog.querySelectorAll<HTMLButtonElement>(`[data-power="${s}"]`)) {
      b.disabled = b.dataset.step === '1' ? !free || c.player.power[s] >= 3 : !c.player.power[s];
    }
  }
}
function showMenu() {
  const c = duel.combat;
  openDialog(
    'Captain’s orders',
    `<div class="tools">
    <button id="recall">All hands to posts</button>
    <button id="mute"></button><button id="motion"></button>
    <button id="restart">Restart…</button>
  </div>
  <div id="studies"><a href="./shot.html" target="_blank" rel="noopener">Rook’s cannon drill</a>
    ${document.documentElement.hasAttribute('data-ship-designs') ? '<a href="./designs.html" target="_blank" rel="noopener">Ship designs</a>' : ''}
  </div>
  <button id="instructions">How to play</button>
  <article id="roster">${c.player.crew.map((q) => `<button data-crew="${q.id}">${detail(c, q)} · ${q.trait}</button>`).join('')}</article>
  <article id="guide">
    <h2>Sink the Black Fin</h2>
    <p>The clock stops for orders. Tap any room in a running battle to pause. Switch ships freely. Sea shows both ships and shots in flight.</p>
    <p><b>Explore</b> with a pinch or drag, or use + and −. Tap Top deck, Gun deck or Hold for a closer view. The frame button brings the whole ship back. Zooming and jumping between decks keep your orders intact. The open deck is for viewing. Give orders in the six rooms below.</p>
    <p><b>Aim</b> opens the Black Fin. Tap a room to repeat fire there every time the guns charge. Looking around leaves your target alone.</p>
    <p><b>Move</b> by tapping a pirate and a room. Rook reloads faster at Cannons. Vesper strengthens the Ward. Nell works fastest on fires, leaks and repairs. Send the wounded to safe Quarters to heal.</p>
    <p><b>Set post</b> after choosing a destination. All hands returns free crew to their posts. Pirates fighting, boarding, away or down stay put.</p>
    <p><b>Board</b> with a pirate, then pick an enemy room. They leave via Cargo. Cancel before crossing, or select them after landing to retreat. Three seconds alone captures a room and stops its system.</p>
    <p><b>Defend</b> by sending crew to fight a boarder. A pirate standing free where a shot is aimed braces the room, halving the risk of fire and leaks. Power Sails to improve your chance of dodging.</p>
    <p>The same battle restarts each time. Your voyage and checkpoint stay separate.</p>
  </article>`,
  );
  updateOptions();
}
function updateOptions() {
  put('mute', audio.muted ? 'Sound off' : 'Sound on');
  put('motion', reduced ? 'Less motion' : 'Full motion');
  $('mute').setAttribute('aria-pressed', String(audio.muted));
  $('motion').setAttribute('aria-pressed', String(reduced));
}
function finish() {
  const c = duel.combat;
  const win = c.result === 'win';
  openDialog(
    win ? 'Victory' : 'Defeat',
    `<article class="ending">
    ${emblemSvg(win ? 'compass-anchor' : 'fin', 56)}
    <h2>${win ? 'The Black Fin sinks' : 'The Wayward sinks'}</h2>
    <p>${$('time').textContent} in battle · ${Math.ceil(win ? c.player.hull : c.enemy.hull)} hull left on ${win ? 'the Wayward' : 'the Black Fin'}</p>
    <button id="retry">Play again</button>
  </article>`,
    true,
  );
}
dialog.addEventListener('cancel', (e) => {
  if (duel.combat.result) e.preventDefault();
});
dialog.addEventListener('click', (e) => {
  const button = (e.target as Element).closest('button');
  if (!button || button.disabled) return;
  const { power, step, crew } = button.dataset;
  if (power) {
    duel.power(power as System, Number(step) as -1 | 1);
    powerReadouts();
  } else if (crew) {
    duel.clear();
    duel.crew(crew);
    dialog.close();
  } else
    switch (button.id) {
      case 'instructions':
        $('guide').scrollIntoView();
        break;
      case 'close':
        dialog.close();
        break;
      case 'recall':
        duel.recall();
        dialog.close();
        break;
      case 'restart':
        dialog.close();
        openDialog(
          'Start over?',
          '<article><p>Reset this battle to its opening?</p><button id="retry">Restart battle</button></article>',
        );
        break;
      case 'retry':
        dialog.close();
        start();
        $('pause').focus();
        break;
      case 'mute':
        audio.toggleMuted();
        updateOptions();
        break;
      case 'motion':
        reduced = !reduced;
        updateOptions();
        break;
    }
  refresh();
});

function freeze() {
  cancelGesture();
  duel.pause();
  pending = 0;
  refresh();
}
function frame(now: number) {
  const c = duel.combat;
  if (!c.paused && !document.hidden && !dialog.open) {
    pending += Math.max(0, Math.min(250, now - lastTime));
    if (pending >= 100) {
      while (pending >= 100 && !c.result) {
        duel.tick();
        pending -= 100;
      }
      refresh();
      if (c.result) finish();
    }
  }
  if (glideUntil) {
    paint();
    if (now >= glideUntil) glideUntil = 0;
  }
  lastTime = now;
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => {
  audio.setActive(!document.hidden);
  if (document.hidden) freeze();
});
window.addEventListener('pagehide', freeze);
matchMedia('(orientation: portrait)').addEventListener('change', freeze);
media.addEventListener('change', () => {
  reduced = media.matches;
  refresh();
});
document.addEventListener('keydown', (e) => {
  if (dialog.open || duel.combat.result || e.repeat) return;
  if (e.code === 'Escape') {
    if (duel.ui.mode !== 'inspect') duel.clear();
    else freeze();
  } else if (e.code === 'Space') {
    if (e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    $('pause').click();
  } else if (/^[1-5]$/.test(e.key)) {
    const q = duel.combat.player.crew[Number(e.key) - 1];
    if (q) duel.crew(q.id);
  } else return;
  refresh();
});

start();
new ResizeObserver(() => {
  cancelGesture();
  lens.stop();
  paint();
}).observe(root);
requestAnimationFrame(frame);
