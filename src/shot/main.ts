import './drill.css';
import { gestures } from '../decks/camera';
import { DURATION, FIRE, phaseAt } from '../study/motion';
import { createShotSound } from '../study/shot-sound';
import { Lens } from '../views/lens';
import { illustration, portrait } from './stage';

const get = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const btn = (id: string) => get<HTMLButtonElement>('#' + id);
const canvas = (q: string) => get<HTMLCanvasElement>(q).getContext('2d')!;
const stage = get('#stage'),
  scrub = get<HTMLInputElement>('#scrub'),
  play = btn('play');
const cam = new Lens(),
  sound = createShotSound();
const prefers = matchMedia('(prefers-reduced-motion:reduce)');
const params = new URLSearchParams(location.search);
// Illustration order runs from stern to bow, starting on the open deck.
const stations = ['Helm', 'Lookout', 'Harpoon', 'Sails', 'Ward', 'Cannons', 'Quarters', 'Cargo', 'Pumps'];
const target = Number(params.get('room') ?? -1);
let muted = params.get('mute') === '1',
  quiet = prefers.matches || params.get('motion') === 'low',
  crowd = params.get('crew') === '3';
let selected = Number.isInteger(target) && stations[target] ? target : 5;
let fitted = target !== selected;
let running = false,
  repeat = false,
  rate = 1,
  last = 0,
  raf = 0,
  moveUntil = 0,
  hintTimer = 0;
let time = Math.max(0, Math.min(DURATION, (Number(params.get('frame')) || 0) / 100));
const decks = [...document.querySelectorAll<HTMLButtonElement>('#quick button')];
const rooms = stations.map((name, i) => {
  const b = document.createElement('button');
  b.dataset.room = String(i);
  b.setAttribute('aria-label', 'Focus on ' + name);
  b.onclick = (e) => {
    if (e.detail === 0) focus(i);
  };
  const label = document.createElement('span');
  label.textContent = name;
  b.append(label);
  get('#rooms').append(b);
  return b;
});
const view = illustration(cam, canvas('#water'), canvas('#ship'), rooms);
portrait(canvas('#rook canvas'));
get('#track i').style.left = (FIRE / DURATION) * 100 + '%';
function hint(label: string) {
  get('output').textContent = label;
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => {
    get('output').textContent = '';
  }, 1150);
}
function pressed(b: HTMLElement, flag: boolean) {
  b.setAttribute('aria-pressed', String(flag));
}
function refresh() {
  view.paint(time, crowd, quiet);
  const title = time === DURATION ? 'Ready' : phaseAt(time);
  get('#step').textContent = title;
  get('#readout').textContent = time.toFixed(2) + ' / 4.80 s';
  play.classList.toggle('playing', running);
  get('#play b').textContent = running ? 'Pause' : time >= DURATION ? 'Replay' : time ? 'Resume' : 'Play shot';
  scrub.value = String(Math.round(time * 100));
  scrub.setAttribute('aria-valuetext', title + ', ' + time.toFixed(2) + ' seconds');
  get('#track').style.setProperty('--pos', (time / DURATION) * 100 + '%');
}
function updateCamera() {
  if (!cam.w || !cam.h) return;
  btn('minus').disabled = cam.scale <= cam.min + 0.001;
  btn('plus').disabled = cam.scale >= cam.max - 0.001;
  pressed(btn('fit'), fitted);
  decks.forEach((b, i) => pressed(b, !fitted && cam.deck === i));
  rooms.forEach((b, i) => {
    pressed(b, i === selected);
    b.firstElementChild!.toggleAttribute('hidden', i !== selected);
  });
  refresh();
}
function schedule() {
  if (!raf) raf = requestAnimationFrame(tick);
}
function glide() {
  if (quiet) return;
  cam.glide();
  moveUntil = performance.now() + 182;
  schedule();
}
function fit() {
  glide();
  selected = 5;
  fitted = true;
  cam.fitShip();
  updateCamera();
}
function focus(i: number) {
  glide();
  selected = i;
  fitted = false;
  cam.focus(i, cam.floor);
  updateCamera();
}
function zoom(f: number) {
  glide();
  if (fitted && f > 1) cam.focus(selected, cam.fit * f);
  else cam.zoom(f);
  fitted = cam.scale === cam.fit;
  if (fitted) selected = 5;
  updateCamera();
}
function resize() {
  const w = stage.clientWidth,
    h = stage.clientHeight;
  if (!w || !h) return;
  const ratio = cam.w ? cam.scale / cam.floor : 1;
  const { x, y } = cam;
  cam.stop();
  cam.portrait = matchMedia('(orientation:portrait)').matches;
  cam.reset(w, Math.max(1, h - (cam.portrait ? 54 : 0)));
  if (!fitted) {
    if (!lastSize) cam.focus(selected, cam.floor);
    else {
      cam.x = x;
      cam.y = y;
      cam.scale = Math.min(cam.max, Math.max(cam.fit, ratio * cam.floor));
      cam.limit();
    }
  }
  lastSize = true;
  view.resize();
  updateCamera();
}
let lastSize = false;
function tick(now: number) {
  raf = 0;
  if (running) {
    const before = time;
    time = Math.min(DURATION, time + (Math.max(0, now - last) / 1000) * rate);
    last = now;
    sound.advance(before, time);
    if (time >= DURATION) {
      if (repeat) time = 0;
      else pause();
    }
  }
  refresh();
  if (running || now < moveUntil) schedule();
}
function pause() {
  running = false;
  sound.suspend();
  refresh();
}
function toggle() {
  if (running) {
    pause();
    return;
  }
  if (time >= DURATION) time = 0;
  if (!muted) sound.resume();
  running = true;
  last = performance.now();
  refresh();
  schedule();
}
function motion(reduced: boolean) {
  quiet = reduced;
  if (quiet) cam.stop();
  pressed(btn('motion'), quiet);
  refresh();
}
gestures(
  stage,
  cam,
  () => {
    fitted = cam.scale === cam.fit && Math.abs(cam.y - cam.homeY) < 1;
    if (fitted) selected = 5;
    updateCamera();
  },
  focus,
);
btn('fit').onclick = fit;
btn('plus').onclick = () => zoom(1.4);
btn('minus').onclick = () => zoom(1 / 1.4);
btn('rook').onclick = () => focus(5);
decks.forEach((b, i) => (b.onclick = () => focus([1, 5, 7][i])));
play.onclick = toggle;
scrub.addEventListener('pointerdown', pause);
scrub.oninput = () => {
  time = scrub.valueAsNumber / 100;
  pause();
};
btn('speed').onclick = () => {
  rate = rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : 1;
  btn('speed').textContent = rate + '×';
  btn('speed').setAttribute('aria-label', 'Playback speed ' + rate + ' times');
};
btn('loop').onclick = () => {
  repeat = !repeat;
  pressed(btn('loop'), repeat);
  hint(repeat ? 'Loop on' : 'Play once');
};
btn('mute').onclick = () => {
  muted = !muted;
  if (!muted && running) sound.resume();
  sound.setMuted(muted);
  pressed(btn('mute'), muted);
  hint(muted ? 'Sound off' : 'Sound on');
};
btn('crowd').onclick = () => {
  crowd = !crowd;
  pressed(btn('crowd'), crowd);
  hint(crowd ? 'Three crew in Cannons' : 'Rook alone');
  refresh();
};
btn('motion').onclick = () => {
  motion(!quiet);
  hint(quiet ? 'Reduced motion · key poses' : 'Full motion');
};
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.repeat && e.target === document.body) {
    e.preventDefault();
    toggle();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
window.addEventListener('pagehide', pause);
prefers.addEventListener('change', () => motion(prefers.matches));
pressed(btn('motion'), quiet);
pressed(btn('crowd'), crowd);
pressed(btn('mute'), muted);
sound.setMuted(muted);
resize();
new ResizeObserver(resize).observe(stage);
