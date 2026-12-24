import './style.css';
import './round3.css';
import { portraitUrl } from './battle-art';
import ferrymanUrl from './assets/hollow-sea/ferryman.webp';
import { allocate, createCombat, ROOM_NAMES, seeded, step, SYSTEMS, type Combat, type Pirate, type System } from './combat';
import { drawBattle, type Box } from './render';
import { mountChart } from './chart-view';
import { nodeAt } from './chart';
import { completeVisit, createRun, commitJump, encounters, initializePort, visitSeed } from './run';
import type { MountedView, FeatureAdapters, RunState } from './contracts';
import { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding } from './boarding';
import { mountBoarding } from './boarding-view';
import { createPortStock, quotePurchase, purchase } from './port';
import { mountPort } from './port-view';
import { deriveModifiers } from './equipment';
import { chooseBoard, chooseCancel, chooseRetreat, commandPrompt, createCommandUI, roomLabel, selectCrew, selectSystem, syncCommands, tapRoom, type CommandUI, type Outcome } from './commands';
import { firstVisibleHook, hookTipText } from './threats';
import { describeSave, hydrateRun, VoyageStore, type LoadResult, type StorageLike } from './save';
import { escapeHtml as esc } from './text';

export type AppScreen = 'start' | 'map' | 'battle' | 'port' | 'end';
export interface AppEnv {
  root: HTMLElement;
  /** Storage accessor; it may throw or return null (private mode, blocked storage). */
  storage?: () => StorageLike | null | undefined;
  seed?: () => number;
  isPortrait?: () => boolean;
  isHidden?: () => boolean;
  reducedMotion?: () => boolean;
  requestFrame?: (callback: (time: number) => void) => number;
  cancelFrame?: (id: number) => void;
}
export interface AppHandle {
  readonly screen: AppScreen; readonly run: RunState | null; readonly battle: Combat | null; readonly ui: CommandUI;
  readonly store: VoyageStore; readonly coach: 'aim' | 'hook' | null; readonly modal: boolean;
  /** Runs one animation frame at `time` milliseconds (tests drive frames manually). */
  frame(time: number): void;
  syncOrientation(): void;
  dispose(): void;
}

const symbols: Record<System, string> = { cannons: '✹', ward: '◇', sails: '≋', pumps: '⚓' };
const labels: Record<System, string> = { cannons: 'Cannons', ward: 'Ward-witch', sails: 'Sails', pumps: 'Bilge pumps' };
const shortLabels: Record<System, string> = { cannons: 'Guns', ward: 'Ward', sails: 'Sails', pumps: 'Pumps' };
const crewColors = ['#e3b474', '#91d6af', '#82b8cf', '#d5a4ce', '#b6cc79'];

export function createApp(env: AppEnv): AppHandle {
  const app = env.root;
  const doc = app.ownerDocument;
  const win = doc.defaultView!;
  const phonePortrait = env.isPortrait ? null : win.matchMedia('(orientation: portrait) and (max-width: 600px) and (pointer: coarse) and (hover: none)');
  const isPortrait = env.isPortrait ?? (() => phonePortrait!.matches);
  const isHidden = env.isHidden ?? (() => doc.hidden);
  const reducedMotion = env.reducedMotion ?? (() => win.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const newSeed = env.seed ?? (() => win.crypto.getRandomValues(new Uint32Array(1))[0]);
  const requestFrame = env.requestFrame ?? (cb => win.requestAnimationFrame(cb));
  const cancelFrame = env.cancelFrame ?? (id => win.cancelAnimationFrame(id));
  const store = new VoyageStore(env.storage ?? (() => win.localStorage));
  const listeners = new AbortController();
  const on = (target: EventTarget, type: string, handler: (event: Event) => void) => target.addEventListener(type, handler, { signal: listeners.signal });

  let run: RunState | null = null;
  let battle: Combat | null = null;
  let screen: AppScreen = 'start', modal = false, saveFailed = false, restoredBattle = false;
  let ui: CommandUI = createCommandUI();
  let coach: 'aim' | 'hook' | null = null, coachReturnFocus: HTMLElement | null = null;
  let view: MountedView | null = null;
  let boardingView: (MountedView & { render?(): void }) | null = null;
  let boxes: Box[] = [], accumulated = 0, previous = 0, uiClock = 0, frameId = 0, disposed = false;
  let lastLayout = '';

  const features: FeatureAdapters = {
    boarding: { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, mount: () => ({ dispose() {} }) },
    port: { createPortStock, quotePurchase, purchase, mount: mountPort },
    // A stable per-visit seed: a reloaded battle rebuilds the same opening (#21).
    createBattle: (state, boss) => createCombat(state.player, boss, seeded(state.activeVisit?.battleSeed ?? visitSeed(state.seed, state.activeVisit?.id ?? '')), deriveModifiers(state.equipment)),
  };

  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => app.querySelector<T>(selector);
  function disposeView() { boardingView?.dispose(); boardingView = null; view?.dispose(); view = null; }

  // ---- persistence -------------------------------------------------------
  /** One logical transition → one checkpoint. Terminal outcomes retire the save. */
  function checkpoint() {
    if (!run) return;
    const ok = store.checkpoint(run);
    saveFailed = !ok && !run.terminalOutcome;
    const status = $('#save-status'); if (status) status.textContent = saveFailed ? '⚠ Not saving' : '';
  }

  // ---- shell ---------------------------------------------------------------
  function header() {
    doc.body.classList.toggle('in-battle', screen === 'battle');
    return `<header><button class="brand" id="home" aria-label="${screen === 'battle' ? 'How to play' : 'Ship’s log'}">☠ <span>SKELETON CREW<small>THE HOLLOW SEA</small></span></button><div class="voyage"><span class="live-dot"></span> VOYAGE 01 <i>/</i> ${screen === 'battle' ? 'HOSTILE WATERS' : 'THE HOLLOW SEA'}</div><div class="header-right"><span class="save-status" id="save-status" role="status">${saveFailed ? '⚠ Not saving' : ''}</span><span class="gold">◈ <b id="gold">${run?.gold ?? 0}</b><span class="gold-label"> GOLD</span></span><button id="help" class="icon-button" aria-label="How to play">?</button></div></header>`;
  }
  function bindHeader() {
    $('#help')!.addEventListener('click', event => showHelp(event.currentTarget as HTMLElement));
    $('#home')!.addEventListener('click', event => { if (screen === 'battle') showHelp(event.currentTarget as HTMLElement); else if (screen === 'map' || screen === 'port') showJournal(event.currentTarget as HTMLElement); });
  }

  // ---- start screen (#22) --------------------------------------------------
  function renderStart(notice = '') {
    disposeView(); closeModalSilently(); screen = 'start'; battle = null; run = null; coach = null;
    doc.body.classList.remove('in-battle');
    const loaded = store.load();
    const save = loaded.status === 'ok' ? describeSave(loaded.data) : null;
    const warning = loaded.status === 'invalid' ? `Your saved voyage couldn’t be read (${loaded.reason}). Start a new voyage; the damaged save will be replaced.`
      : loaded.status === 'unavailable' ? 'Saving is unavailable in this browser, so progress won’t survive a reload. You can still play.' : '';
    app.innerHTML = `<main class="start-screen"><section class="start-copy"><p class="eyebrow">THE HOLLOW SEA · A CURSED VOYAGE</p><h1>Skeleton <em>Crew</em></h1><p class="start-goal"><b>Your goal:</b> sail east across six depths and defeat the <b>Pale Sovereign</b> before the ghost armada’s fog catches the Wayward.</p><p class="start-note">Progress is saved on this device after every arrival, choice, purchase and battle. A hard reload during a battle restarts that battle from its opening, paused. Switching tabs or rotating only pauses.</p></section><section class="start-actions" aria-label="Voyage">
      ${save ? `<button class="primary start-continue" id="continue"><span class="start-button-text"><strong>Continue voyage →</strong><small id="save-where"></small><small id="save-detail"></small></span></button>` : ''}
      <button class="${save ? 'secondary' : 'primary'}" id="new-voyage"><strong>New voyage</strong></button>
      ${save ? '<button class="text-button" id="abandon">Abandon saved voyage</button>' : ''}
      <p class="start-warning" id="start-warning" role="status"></p></section></main>`;
    // Restored text is always rendered as text.
    if (save) { $('#save-where')!.textContent = save.where; $('#save-detail')!.textContent = save.detail + (save.battle ? ' · restarts paused' : ''); }
    $('#start-warning')!.textContent = notice || warning;
    $('#new-voyage')!.addEventListener('click', event => {
      if (save) confirmDialog(event.currentTarget as HTMLElement, 'Start a new voyage?', `This replaces your saved voyage (${save.where}). It can’t be undone.`, 'Keep my voyage', 'Start new voyage', () => startNew());
      else startNew();
    });
    $('#continue')?.addEventListener('click', () => continueVoyage(loaded));
    $('#abandon')?.addEventListener('click', event => confirmDialog(event.currentTarget as HTMLElement, 'Abandon this voyage?', `The saved voyage (${save!.where}) will be deleted.`, 'Keep voyage', 'Abandon voyage', () => { store.clear(); renderStart('Saved voyage abandoned.'); }));
    ($('#continue') ?? $('#new-voyage'))!.focus({ preventScroll: true });
  }
  function startNew() {
    closeModalSilently();
    // Drop the previous voyage first, so a failed write can never leave the old save to Continue.
    store.clear();
    run = createRun(newSeed()); ui = createCommandUI(); restoredBattle = false;
    checkpoint();
    renderMap();
  }
  function continueVoyage(loaded: LoadResult) {
    if (loaded.status !== 'ok') { renderStart(); return; }
    run = hydrateRun(loaded.data); ui = createCommandUI();
    if (run.screen === 'battle') { restoredBattle = true; startBattle(); }
    else if (run.screen === 'port') showPort();
    else { renderMap(); if (run.screen === 'encounter') showEncounter(); }
  }
  function confirmDialog(opener: HTMLElement, title: string, body: string, keep: string, proceed: string, action: () => void) {
    if (modal) return;
    overlay(`<p class="eyebrow">ARE YOU SURE?</p><h2 id="dialog-title"></h2><p class="story" id="confirm-body"></p><div class="dialog-actions"><button class="primary" id="confirm-keep"></button><button class="danger-button" id="confirm-proceed"></button></div>`, opener);
    $('#dialog-title')!.textContent = title; $('#confirm-body')!.textContent = body;
    $('#confirm-keep')!.textContent = keep; $('#confirm-proceed')!.textContent = proceed;
    $('#confirm-keep')!.addEventListener('click', closeModal);
    $('#confirm-proceed')!.addEventListener('click', () => { closeModalSilently(); action(); });
    $('#confirm-keep')!.focus();
  }

  // ---- chart, encounter, port --------------------------------------------
  function renderMap() {
    if (!run) return;
    disposeView(); screen = 'map'; battle = null; modal = false;
    app.innerHTML = header() + '<main id="chart-root"></main>';
    bindHeader();
    view = mountChart($('#chart-root')!, () => run!, { journal: () => showJournal($('[data-log]') ?? undefined), sail: id => {
      if (!run || modal || isPortrait()) { renderMap(); return; }
      const result = commitJump(run, id); if (!result.ok) return;
      disposeView();
      if (run.screen === 'port') initializePort(run, features);
      checkpoint();
      if (run.terminalOutcome) { finish(false); return; }
      restoredBattle = false;
      if (run.screen === 'battle') startBattle();
      else if (run.screen === 'port') showPort();
      else showEncounter();
    } });
  }
  function showPort() {
    if (!run) return;
    disposeView(); screen = 'port'; battle = null;
    app.innerHTML = header() + '<main id="port-root"></main>'; bindHeader();
    const visitId = run.activeVisit!.id;
    const leave = () => { if (run && !modal && completeVisit(run, visitId, { kind: 'port' })) { checkpoint(); renderMap(); } };
    if (initializePort(run, features) && features.port) {
      view = features.port.mount($('#port-root')!, () => run!, {
        buy: itemId => {
          if (!run || modal || run.activeVisit?.id !== visitId) return { ok: false, reason: 'Port visit unavailable' };
          const result = features.port!.purchase(run, run.activeVisit.stock, itemId);
          if (result.ok) checkpoint();
          $('#gold')!.textContent = String(run.gold);
          return result;
        }, leave,
      });
    }
  }
  let modalOpener: HTMLElement | null = null;
  function overlay(content: string, opener?: HTMLElement | null, className = '') {
    // Remember the initiating control explicitly: Safari does not focus buttons on tap.
    modalOpener = opener ?? (doc.activeElement as HTMLElement | null);
    modal = true;
    [...app.children].forEach(child => (child as HTMLElement).inert = true);
    const el = doc.createElement('div'); el.className = `modal-backdrop ${className}`; el.id = 'modal';
    el.innerHTML = `<section class="modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title" tabindex="-1">${content}</section>`;
    app.appendChild(el);
    el.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
  }
  function closeModalSilently() {
    boardingView?.dispose(); boardingView = null; $('#modal')?.remove();
    [...app.children].forEach(child => (child as HTMLElement).inert = false); modal = false;
  }
  function closeModal() {
    closeModalSilently();
    if (modalOpener?.isConnected) modalOpener.focus(); else if (screen === 'battle') $('#pause')?.focus();
    modalOpener = null;
    if (battle) updateBattleUI();
  }
  function showEncounter() {
    if (!run || modal) return;
    const visitId = run.activeVisit!.id;
    const encounterId = nodeAt(run.chart, run.currentNode)!.encounterId!;
    const e = encounters[encounterId];
    const content = `<p class="eyebrow">CAPTAIN’S DECISION</p><h2 id="dialog-title">${esc(e.title)}</h2><p class="story">${esc(e.text)}</p><div class="choices">${e.choices.map((ch, i) => `<button data-choice="${i}" class="choice" ${run!.gold + ch.gold < 0 ? 'disabled' : ''}><strong>${esc(ch.title)}</strong><small>${esc(ch.effect)}${run!.gold + ch.gold < 0 ? ' · Not enough gold' : ''}</small></button>`).join('')}</div>`;
    if (encounterId === 'widows-passage') {
      overlay(`<div class="passage-art"><img src="${ferrymanUrl}" alt="A hooded ferryman raises a lantern from his boat."></div><div class="passage-story">${content}</div>`, undefined, 'widows-passage');
    } else overlay(content);
    app.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach(b => b.addEventListener('click', () => {
      if (!run || !completeVisit(run, visitId, { kind: 'encounter', choice: Number(b.dataset.choice) })) return;
      checkpoint();
      closeModalSilently(); if (run.terminalOutcome) finish(false); else renderMap();
    }));
  }
  function showJournal(opener?: HTMLElement) {
    if (!run || modal) return;
    overlay(`<p class="eyebrow">THE WAYWARD · VOYAGE 01</p><h2 id="dialog-title">Ship’s log</h2><ol class="log">${run.journal.length ? run.journal.map(l => `<li>${esc(l)}</li>`).join('') : '<li>A fair wind and an ill omen. We sail for the Hollow Sea.</li>'}</ol><div class="dialog-actions"><button class="primary" id="close">Back →</button><button class="secondary" id="to-title">Save &amp; return to title</button></div>`, opener);
    $('#close')!.addEventListener('click', closeModal);
    $('#to-title')!.addEventListener('click', () => { closeModalSilently(); renderStart(); });
  }
  function showHelp(opener?: HTMLElement) {
    if (modal) return;
    pause();
    overlay(`<p class="eyebrow">A CAPTAIN’S FIELD GUIDE</p><h2 id="dialog-title">Command the chaos.</h2><div class="help-grid"><div><b>01 / Goal</b><p>Sail east and sink the Pale Sovereign at depth 6. Fog advances only when you sail; two fog contacts end the voyage.</p></div><div><b>02 / Pause & orders</b><p>Battles open paused. Tap the battlefield while running to pause; taps never give orders while running. Select a pirate, then one of your rooms. Resume ▶ to act. Space also pauses.</p></div><div><b>03 / Aim</b><p>Tap ✹ Cannons, then an enemy room. Cannons fire there every time they charge. Only an aim order changes the target.</p></div><div><b>04 / Boarders</b><p>A lone boarder captures a room in 3s and stops its system. Send crew to the threatened room; control returns when no boarder remains. Crew orders lets your pirates board and retreat.</p></div><div><b>05 / Power</b><p>Six power total. Use − then +. Sails dodge, pumps drain water, ward absorbs hits.</p></div><div><b>06 / Chart key</b><p>☠ Battle · ◇ Encounter · ☼ Port · ♛ Boss · ▧ Fog · ┄ Treacherous +2 fog.</p></div></div><p class="story help-traits">Rook reloads faster at Cannons, Nell repairs faster, Vesper boosts the Ward-witch. Each battle starts with them at those stations; recruits start in Quarters.</p><div class="dialog-actions"><button id="close" class="primary">Aye, captain →</button>${run ? `<button class="secondary" id="to-title">Save &amp; return to title</button>` : ''}</div>${screen === 'battle' ? '<p class="modal-foot">Returning to the title keeps this battle’s opening: Continue restarts it paused.</p>' : ''}`, opener);
    $('#close')!.addEventListener('click', closeModal);
    $('#to-title')?.addEventListener('click', () => { closeModalSilently(); renderStart(); });
  }

  // ---- battle --------------------------------------------------------------
  function startBattle() {
    if (!run) return;
    disposeView(); screen = 'battle'; ui = createCommandUI(); coach = null;
    const boss = nodeAt(run.chart, run.currentNode)!.kind === 'boss';
    battle = features.createBattle!(run, boss); accumulated = 0; lastLayout = '';
    const player = run.player, enemyName = boss ? 'PALE SOVEREIGN' : 'BLACK FIN';
    app.innerHTML = header() + `<main class="battle-screen">
      <div class="battle-status"><div class="ship-status"><span class="status-label">WAYWARD</span><span class="hull-bar"><i id="player-hull-bar"></i></span><b id="player-hull"></b><span class="ward-label" id="player-ward"></span></div><div class="time-label" id="battle-time">00:00</div><div class="ship-status enemy-status"><span class="status-label">${enemyName}</span><span class="hull-bar"><i id="enemy-hull-bar"></i></span><b id="enemy-hull"></b><span class="ward-label" id="enemy-ward"></span></div></div>
      <div class="battlefield" id="battlefield"><canvas id="battle-canvas" aria-label="Side-on cutaway view of your ship on the left and the enemy ship on the right"></canvas><div id="room-controls"></div><div class="pause-banner" id="pause-banner" aria-hidden="true"><span>Ⅱ PAUSED</span></div></div>
      <div class="command-strip"><p id="command-hint" aria-live="polite"><b id="hint-primary"></b><span id="hint-secondary"></span></p><span class="charge-badge" id="charge-badge"></span><span class="last-event" id="last-event"></span><button class="orders-button" id="boarding-orders" aria-haspopup="dialog">Crew orders</button><button class="resume" id="pause">Resume ▶</button></div>
      <div class="crew-roster" style="--crew-count:${player.crew.length}" aria-label="Crew">${player.crew.map((p, i) => `<button class="crew-card" data-crew="${esc(p.id)}" aria-pressed="false"><span class="crew-avatar" aria-hidden="true" style="--crew-color:${crewColors[i % 5]}"></span><span class="crew-name" id="crew-name-${i}"></span><span class="crew-trait" id="crew-trait-${i}"></span><span class="crew-location" id="crew-location-${i}"></span><span class="crew-vitals"><span class="crew-hp" id="crew-health-${i}"></span><span class="crew-morale" id="crew-morale-${i}"></span></span><span class="morale-track"><i id="morale-${i}"></i></span></button>`).join('')}</div>
      <div class="power-rail"><div class="power-budget"><small>POWER</small><strong id="power-free">0<span>/6</span></strong></div>${SYSTEMS.map(s => `<div class="system" data-system="${s}"><button class="power-step" data-power="${s}" data-delta="-1" aria-label="Remove power from ${labels[s]}">−</button><button class="system-label" data-select-system="${s}" aria-label="${s === 'cannons' ? 'Aim cannons: select, then tap an enemy room' : `${labels[s]}: explain`}"><span class="sym">${symbols[s]}</span><strong><span class="long">${labels[s]}</span><span class="short">${shortLabels[s]}</span></strong><small id="system-detail-${s}"></small><span class="power-pips" id="pips-${s}"></span></button><button class="power-step" data-power="${s}" data-delta="1" aria-label="Add power to ${labels[s]}">+</button></div>`).join('')}</div>
      <section class="coach" id="coach" hidden aria-labelledby="coach-title" aria-live="polite"><div class="coach-text"><b id="coach-title"></b> <span id="coach-body"></span> <em id="coach-example"></em></div><div class="coach-actions"><button class="primary" id="coach-ok">Got it</button><button class="secondary" id="coach-skip">Skip tips</button></div></section></main>`;
    // Restored names are text, never markup.
    const avatars = app.querySelectorAll<HTMLElement>('.crew-avatar');
    player.crew.forEach((p, i) => {
      $(`#crew-name-${i}`)!.textContent = p.name;
      $(`#crew-trait-${i}`)!.textContent = p.trait;
      const avatar = avatars[i];
      avatar.textContent = p.name.slice(0, 1);
      const url = portraitUrl(p);
      if (!url) return;
      const image = doc.createElement('img');
      image.alt = '';
      image.draggable = false;
      image.addEventListener('error', () => image.remove(), { once: true });
      image.src = url;
      avatar.appendChild(image);
    });
    bindHeader();
    $('#pause')!.addEventListener('click', togglePause);
    $('#battlefield')!.addEventListener('click', e => { if ((e.target as HTMLElement).tagName !== 'BUTTON') { pause(); updateBattleUI(); } });
    app.querySelectorAll<HTMLButtonElement>('[data-crew]').forEach(b => b.addEventListener('click', () => act(c => selectCrew(c, ui, b.dataset.crew!))));
    app.querySelectorAll<HTMLButtonElement>('[data-select-system]').forEach(b => b.addEventListener('click', () => act(c => selectSystem(c, ui, b.dataset.selectSystem as System))));
    app.querySelectorAll<HTMLButtonElement>('[data-power]').forEach(b => b.addEventListener('click', () => { if (!battle || battle.result) return; pause(); allocate(player, b.dataset.power as System, Number(b.dataset.delta)); ui.feedback = null; updateBattleUI(); }));
    $('#boarding-orders')!.addEventListener('click', event => showBoarding(event.currentTarget as HTMLElement));
    $('#coach-ok')!.addEventListener('click', () => dismissCoach(false));
    $('#coach-skip')!.addEventListener('click', () => dismissCoach(true));
    draw(); updateBattleUI();
    if (restoredBattle) { ui.feedback = { text: 'Restored from the battle’s opening after a reload. Give orders, then Resume ▶.', tone: 'info', alertKey: '', stateKey: '' }; restoredBattle = false; }
    if (!run.tutorial.aim) showCoach('aim');
    updateBattleUI();
  }
  function act(command: (c: Combat) => Outcome) {
    if (!battle || modal) return;
    command(battle); accumulated = 0; updateBattleUI(); draw();
  }
  // ---- teaching tips (#14) ------------------------------------------------
  function showCoach(kind: 'aim' | 'hook') {
    if (!battle || !run) return;
    const el = $('#coach')!;
    if (kind === 'aim') {
      $('#coach-title')!.textContent = `Sink the ${battle.ghost ? 'Pale Sovereign' : 'Black Fin'}.`;
      $('#coach-body')!.textContent = `Your cannons fire again every time they charge, always at the target room (now: enemy ${ROOM_NAMES[battle.target]}).`;
      $('#coach-example')!.textContent = 'To aim: tap ✹ Cannons below, then an enemy room. Press Resume ▶ when ready.';
      el.dataset.dock = 'crew';
    } else {
      const hook = firstVisibleHook(battle)!; const tip = hookTipText(battle, hook);
      $('#coach-title')!.textContent = tip.title; $('#coach-body')!.textContent = tip.body; $('#coach-example')!.textContent = tip.example;
      el.dataset.dock = 'power';
    }
    coach = kind; el.hidden = false;
    if (kind === 'hook') {
      coachReturnFocus = doc.activeElement instanceof win.HTMLElement && app.contains(doc.activeElement) ? doc.activeElement : null;
      if (coachReturnFocus) $('#coach-ok')!.focus({ preventScroll: true });
    }
  }
  function dismissCoach(skipAll: boolean) {
    if (!run) return;
    const kind = coach; hideCoach();
    if (kind === 'aim') run.tutorial.aim = true;
    if (skipAll) { run.tutorial.aim = true; run.tutorial.hook = true; }
    store.updateTutorial(run.tutorial);
    if (coachReturnFocus?.isConnected) coachReturnFocus.focus(); else $('#pause')?.focus({ preventScroll: true });
    coachReturnFocus = null;
    updateBattleUI();
  }
  function hideCoach() { const el = $('#coach'); if (el) el.hidden = true; coach = null; }
  /** The first visible hostile hook pauses once per voyage; later threats only warn. */
  function checkHookTip(): boolean {
    if (!battle || !run || run.tutorial.hook || battle.result) return false;
    if (!firstVisibleHook(battle)) return false;
    battle.paused = true; accumulated = 0;
    run.tutorial.hook = true; store.updateTutorial(run.tutorial);
    showCoach('hook'); updateBattleUI();
    return true;
  }

  function showBoarding(opener: HTMLElement) {
    if (!battle || battle.result || modal || !run) return;
    pause();
    overlay('<p class="eyebrow">CREW ORDERS</p><h2 id="dialog-title">Crew & boarding</h2><div id="boarding-root"></div><button type="button" class="primary" id="close">Back to battle →</button>', opener);
    boardingView = mountBoarding($('#boarding-root')!, () => ({ combat: battle!, selectedId: ui.selectedId, mode: ui.mode, prompt: commandPrompt(battle!, ui) }), {
      selectCrew: id => { if (battle) { const pirate = battle.player.crew.find(p => p.id === id); if (pirate && ui.selectedId === id) return; selectCrew(battle, ui, id); updateBattleUI(); } },
      setMode: () => { if (!battle) return; const result = chooseBoard(battle, ui); if (result.ok) { closeModal(); draw(); } else updateBattleUI(); },
      retreat: () => { if (!battle) return; const result = chooseRetreat(battle, ui, features); if (result.ok) closeModal(); else updateBattleUI(); },
      cancel: () => { if (!battle) return; const result = chooseCancel(battle, ui); if (result.ok) closeModal(); else updateBattleUI(); },
    });
    $('#close')!.addEventListener('click', closeModal);
  }
  function pause() { if (battle && !battle.result) { battle.paused = true; accumulated = 0; updateBattleUI(); } }
  function togglePause() {
    if (!battle || battle.result || modal || isPortrait()) return;
    battle.paused = !battle.paused; accumulated = 0;
    if (!battle.paused && coach) { if (coach === 'aim' && run) { run.tutorial.aim = true; store.updateTutorial(run.tutorial); } hideCoach(); }
    if (!battle.paused) ui.feedback = null;
    updateBattleUI();
  }
  function roomClick(box: Box, event: MouseEvent, canvas: HTMLCanvasElement) {
    if (!battle || modal || battle.result) return;
    // Keyboard activation picks the first visible crew member. Pointer taps pick the closest.
    const bounds = canvas.getBoundingClientRect();
    let distance = Infinity, id: string | null = null;
    for (const target of box.crewTargets) {
      const d = event.detail ? Math.hypot(target.x + bounds.left - event.clientX, target.y + bounds.top - event.clientY) : 0;
      if (d < distance) { distance = d; id = target.id; }
    }
    tapRoom(battle, ui, box.enemy ? 'enemy' : 'player', box.index, features, id);
    accumulated = 0; updateBattleUI(); draw();
  }
  function draw() {
    if (!battle || screen !== 'battle') return;
    const canvas = $<HTMLCanvasElement>('#battle-canvas'); if (!canvas) return;
    boxes = drawBattle(canvas, battle, ui.selectedId, ui.mode === 'aim', battle.elapsed, { reducedMotion: reducedMotion() });
    const key = boxes.map(b => `${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.w)},${Math.round(b.h)}`).join(';');
    const controls = $('#room-controls')!;
    if (key !== lastLayout || !controls.firstElementChild) {
      lastLayout = key;
      controls.innerHTML = boxes.map(b => `<button class="room-hit" data-room="${b.index}" data-enemy="${b.enemy}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"></button>`).join('');
      controls.querySelectorAll<HTMLButtonElement>('.room-hit').forEach((b, i) => b.addEventListener('click', event => roomClick(boxes[i], event, canvas)));
    }
    // Labels always describe the action a tap would take right now.
    controls.querySelectorAll<HTMLButtonElement>('.room-hit').forEach((b, i) => {
      const box = boxes[i];
      const label = roomLabel(battle!, ui, box.enemy ? 'enemy' : 'player', box.index, box.crewTargets[0]?.id ?? null);
      if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label);
    });
  }
  function shortLocation(p: Pirate) {
    if (p.health <= 0) return 'Down';
    const t = p.transit;
    if (t?.phase === 'crossing') return t.retreat ? 'Retreating' : 'Crossing';
    if (t) return t.retreat ? 'Retreat queued' : 'Boarding';
    const where = `${p.shipId === p.faction ? '' : 'Enemy '}${ROOM_NAMES[p.room]}`;
    return p.travel > 0 ? `→ ${ROOM_NAMES[p.destination]}` : where;
  }
  function updateBattleUI() {
    if (!battle || screen !== 'battle' || !run) return;
    const c = battle, player = run.player;
    syncCommands(c, ui);
    const set = (id: string, text: string) => { const e = doc.getElementById(id); if (e && e.textContent !== text) e.textContent = text; };
    for (const [side, ship] of [['player', c.player], ['enemy', c.enemy]] as const) {
      set(`${side}-hull`, `${Math.ceil(ship.hull)}/${ship.maxHull}`);
      const bar = doc.getElementById(`${side}-hull-bar`); if (bar) bar.style.width = `${ship.hull / ship.maxHull * 100}%`;
      set(`${side}-ward`, `◇ ${Math.floor(ship.ward)}`);
    }
    set('battle-time', `${Math.floor(c.elapsed / 60).toString().padStart(2, '0')}:${Math.floor(c.elapsed % 60).toString().padStart(2, '0')}`);
    set('pause', c.paused ? 'Resume ▶' : 'Pause Ⅱ');
    $('#pause')?.classList.toggle('running', !c.paused);
    $('#pause-banner')?.classList.toggle('hidden', !c.paused);
    const prompt = commandPrompt(c, ui);
    set('hint-primary', prompt.primary.text); set('hint-secondary', prompt.secondary);
    const hint = $('#command-hint'); if (hint && hint.dataset.tone !== prompt.primary.tone) hint.dataset.tone = prompt.primary.tone;
    set('last-event', c.events.at(-1) || '');
    set('charge-badge', `✹ ${Math.floor(player.charge * 100)}%`);
    player.crew.forEach((p, i) => {
      set(`crew-location-${i}`, shortLocation(p));
      set(`crew-morale-${i}`, `☺ ${Math.round(p.morale)}`); set(`crew-health-${i}`, `♥ ${Math.ceil(p.health)}`);
      const bar = doc.getElementById(`morale-${i}`); if (bar) { bar.style.width = `${p.morale}%`; bar.style.background = p.morale < 35 ? '#ee936e' : crewColors[i % 5]; }
      const card = [...app.querySelectorAll<HTMLButtonElement>('.crew-card')].find(b => b.dataset.crew === p.id);
      if (card) {
        const label = `${p.name}, ${p.trait}: ${Math.ceil(p.health)} health, ${Math.round(p.morale)} morale, ${shortLocation(p)}${ui.selectedId === p.id ? ', selected' : ''}`;
        if (card.getAttribute('aria-label') !== label) card.setAttribute('aria-label', label);
        card.setAttribute('aria-pressed', String(ui.selectedId === p.id));
        card.classList.toggle('selected', ui.selectedId === p.id); card.classList.toggle('down', p.health <= 0);
      }
    });
    boardingView?.render?.();
    const used = Object.values(player.power).reduce((a, b) => a + b, 0); set('power-free', `${6 - used}/6`);
    for (const s of SYSTEMS) {
      const n = player.power[s];
      const el = doc.getElementById(`pips-${s}`);
      const markup = [0, 1, 2].map(i => `<i class="${i < n ? 'filled' : ''}"></i>`).join(''); if (el && el.innerHTML !== markup) el.innerHTML = markup;
      const minus = app.querySelector<HTMLButtonElement>(`[data-power="${s}"][data-delta="-1"]`), plus = app.querySelector<HTMLButtonElement>(`[data-power="${s}"][data-delta="1"]`);
      if (minus) minus.disabled = n === 0 || !!c.result; if (plus) plus.disabled = n === 3 || used === 6 || !!c.result;
      app.querySelector(`[data-system="${s}"]`)?.classList.toggle('aiming', s === 'cannons' && ui.mode === 'aim');
      set(`system-detail-${s}`, s === 'cannons' ? `${Math.floor(player.charge * 100)}% · ${ROOM_NAMES[c.target]}` : s === 'ward' ? `${Math.floor(player.ward)}/${c.modifiers.wardCapacity}` : s === 'sails' ? `${n * 5}% dodge` : n === 0 ? 'offline' : 'draining');
    }
  }
  function resolveBattle() {
    if (!battle || modal || !run?.activeVisit) return;
    const visitId = run.activeVisit.id;
    if (!completeVisit(run, visitId, { kind: 'battle', combat: battle }, features)) return;
    checkpoint();
    if (run.terminalOutcome) finish(run.terminalOutcome === 'win'); else renderMap();
  }
  function finish(victory: boolean) {
    if (!run) return;
    disposeView(); screen = 'end'; battle = null; modal = false; coach = null;
    store.clear();
    const player = run.player;
    app.innerHTML = header() + `<main class="end-screen"><p class="eyebrow">VOYAGE 01 · ${victory ? 'THE CURSE BREAKS' : 'LOST TO THE HOLLOW SEA'}</p><div class="end-skull">☠</div><h1>${victory ? 'The living<br><em>have the last word.</em>' : 'The sea keeps<br><em>her secrets.</em>'}</h1><p class="intro-copy">${esc(run.terminalReason)}</p><div class="end-stats"><span><b>${run.gold}</b> GOLD</span><span><b>${Math.ceil(player.hull)}</b> HULL</span><span><b>${player.crew.filter(p => p.health > 0).length}/${player.crew.length}</b> CREW</span></div><h3>THE SHIP’S LOG</h3><ol class="log">${run.journal.map(l => `<li>${esc(l)}</li>`).join('')}</ol><div class="dialog-actions"><button id="restart" class="primary">Sail another day ↻</button><button id="end-title" class="secondary">Title screen</button></div></main>`;
    bindHeader();
    $('#restart')!.addEventListener('click', startNew);
    $('#end-title')!.addEventListener('click', () => renderStart());
  }

  // ---- global input, lifecycle --------------------------------------------
  on(doc, 'keydown', event => {
    const e = event as KeyboardEvent;
    if (app.inert) return;
    // The encounter decision must be answered; closing it would strand the voyage on an unresolved visit.
    if (modal && e.key === 'Escape') { e.preventDefault(); if (!(run?.screen === 'encounter' && screen !== 'battle')) closeModal(); return; }
    if (modal && e.key === 'Tab') {
      const focusable = [...app.querySelectorAll<HTMLButtonElement>('#modal button:not(:disabled)')];
      if (!focusable.length) return;
      const i = focusable.indexOf(doc.activeElement as HTMLButtonElement);
      if ((e.shiftKey && i <= 0) || (!e.shiftKey && i === focusable.length - 1) || i < 0) { e.preventDefault(); focusable[e.shiftKey ? focusable.length - 1 : 0].focus(); }
      return;
    }
    if (screen !== 'battle' || modal || !battle) return;
    const target = e.target as HTMLElement;
    if (e.code === 'Space' && target.tagName !== 'BUTTON') { e.preventDefault(); togglePause(); }
    else if (/^[1-5]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const pirate = battle.player.crew[Number(e.key) - 1];
      if (pirate) { e.preventDefault(); act(c => selectCrew(c, ui, pirate.id)); }
    } else if (e.key === 'Escape' && (ui.selectedId || ui.mode !== 'inspect')) { e.preventDefault(); ui.selectedId = null; ui.mode = 'inspect'; ui.feedback = null; updateBattleUI(); draw(); }
  });
  on(doc, 'visibilitychange', () => { if (isHidden()) pause(); });
  on(win, 'pagehide', () => pause());
  let landscapeFocus: HTMLElement | null = null;
  function syncOrientation() {
    const portrait = isPortrait();
    if (portrait && !app.inert) {
      landscapeFocus = app.contains(doc.activeElement) ? doc.activeElement as HTMLElement : null;
      pause();
    }
    // The visual curtain alone cannot block focused keyboard or assistive controls.
    app.inert = portrait;
    doc.body.classList.toggle('rotate-phone', portrait);
    if (!portrait && landscapeFocus) {
      if (landscapeFocus.isConnected) landscapeFocus.focus({ preventScroll: true });
      landscapeFocus = null;
    }
  }
  if (phonePortrait) on(phonePortrait, 'change', syncOrientation);
  on(win, 'resize', () => { syncOrientation(); lastLayout = ''; draw(); });
  on(win, 'orientationchange', () => { syncOrientation(); lastLayout = ''; draw(); });
  const rotate = doc.createElement('div'); rotate.className = 'rotate-overlay'; rotate.setAttribute('role', 'alert');
  rotate.innerHTML = '<span>↻</span><h2>Turn the tide.</h2><p>Rotate your phone to landscape<br>to captain the Wayward.</p><small>YOUR VOYAGE IS PAUSED</small>';
  doc.body.appendChild(rotate);

  function frame(timestamp: number) {
    if (disposed) return;
    const dt = previous ? Math.min((timestamp - previous) / 1000, .25) : 0; previous = timestamp;
    if (battle && screen === 'battle') {
      if (!battle.paused && !modal && !isHidden() && !isPortrait()) {
        accumulated += dt;
        while (accumulated >= .1 && !battle.result && !battle.paused) { step(battle, .1); accumulated -= .1; if (checkHookTip()) break; }
      } else accumulated = 0;
      draw(); uiClock += dt;
      if (uiClock > .1) { updateBattleUI(); uiClock = 0; }
      if (battle.result && !modal) resolveBattle();
    }
  }
  function loop(timestamp: number) { frame(timestamp); if (!disposed) frameId = requestFrame(loop); }

  renderStart(); syncOrientation();
  frameId = requestFrame(loop);

  return {
    get screen() { return screen; }, get run() { return run; }, get battle() { return battle; }, get ui() { return ui; },
    get store() { return store; }, get coach() { return coach; }, get modal() { return modal; },
    frame, syncOrientation,
    dispose() { disposed = true; cancelFrame(frameId); listeners.abort(); disposeView(); rotate.remove(); app.innerHTML = ''; app.inert = false; doc.body.classList.remove('in-battle', 'rotate-phone'); },
  };
}
