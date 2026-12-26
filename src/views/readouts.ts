import { healingRate, postOf, systemOutput, type Combat, type Pirate } from '../combat';
import { engaged, occupants, type ShipId } from '../boarding';
import { jobText, openPosts } from '../enemy-crew';
import { playerThreats } from '../threats';
import { arrivalSeconds } from '../movement';
import { shortNames as names, type Duel } from './battle';

export function threats(c: Combat) {
  const alerts = playerThreats(c), shot = alerts.find(t => t.kind === 'aimed');
  const boarding = alerts.find(t => t.kind !== 'aimed');
  const issues = c.player.rooms.flatMap((r, i) => r.fire > .01 ? [`Fire · ${names[i]}`] :
    r.breach > .01 ? [`Leak · ${names[i]}`] : r.water > .4 ? [`Flood · ${names[i]}`] : []);
  const countdown = (seconds: number) => seconds ? ` ${Math.ceil(seconds - 1e-6)}s` : '';
  return {
    boarding: boarding ? `${boarding.kind === 'captured' ? 'Lost' : boarding.kind === 'capturing' ? 'Losing' : 'Boarder'} · ${names[boarding.room]}${countdown(boarding.seconds)}` : '',
    shot: shot ? `${shot.held ? 'Shot held' : shot.bracer ? 'Braced' : 'Shot'} · ${names[shot.room]}${shot.held ? '' : countdown(shot.seconds)}` : '',
    hazard: issues.length ? issues[0] + (issues.length > 1 ? ` +${issues.length - 1}` : '') : '',
  };
}

export function nextShot(c: Combat, ship: ShipId) {
  const rate = systemOutput(c, c[ship], 'cannons').amount;
  return rate > 0 ? `${Math.ceil((1 - c[ship].charge) / rate - 1e-6)}s` : 'off';
}

export function duty(c: Combat, p: Pirate) {
  if (p.health <= 0) return 'Down';
  if (p.transit) return p.transit.phase === 'crossing' ? 'Crossing' : p.transit.retreat ? 'Retreating' : 'Boarding';
  if (p.travel) return '→ ' + names[p.destination];
  if (engaged(c, p)) return 'Fighting';
  if (healingRate(c, p)) return 'Healing';
  if (p.shipId !== p.faction) return 'Raiding';
  const r = c[p.shipId].rooms[p.room];
  if (r.fire > .01) return 'Dousing';
  if (r.breach > .01) return 'Sealing';
  if (r.health < 100) return 'Repairing';
  return names[p.room];
}

export function message(d: Duel) {
  const { ui, combat: c, selected: p, camera, inspected } = d;
  if (c.result) return c.result === 'win' ? 'Victory' : 'Defeat';
  if (ui.feedback?.tone === 'error') return ui.feedback.text;
  if (c.paused && ui.mode === 'aim') return 'Aim · Choose a Black Fin room for every shot';
  if (c.paused && ui.mode === 'board') return `Board · Choose where ${p?.name} lands on the Black Fin`;
  if (inspected) {
    const { ship, room } = inspected;
    const r = c[ship].rooms[room];
    const crew = occupants(c, ship, room).map(q => `${q.name} ${Math.ceil(q.health)} HP`);
    const detail = r.fire > .01 ? 'On fire' : r.breach > .01 ? 'Leaking' : r.water > .05 ? 'Flooded' :
      c.boarding.capture[ship][room].captured ? 'Captured' : ship === 'player' && room === 5 ? 'Sick bay' : '';
    return [`${names[room]} ${Math.round(r.health)}%`, detail, ...crew, ship === 'enemy' && !p ? 'Tap Aim to target' : ''].filter(Boolean).join(' · ');
  }
  if (c.paused && ui.feedback?.leads) return ui.feedback.text;
  if (c.paused && ui.feedback?.tone === 'ok') return ui.feedback.text.split('.')[0].replace(' for this voyage', '');
  if (p && c.paused) {
    const t = p.transit;
    if (t) return `${p.name} → ${t.retreat ? 'home' : 'enemy'} ${names[t.destinationRoom]} · ${t.phase}${t.remaining ? ' ' + t.remaining.toFixed(1) + 's' : ''}`;
    if (p.travel > 0) return `${p.name} → ${names[p.destination]} · ${arrivalSeconds(c[p.shipId].rooms, p).toFixed(1)}s`;
    return `${p.name} · ${Math.ceil(p.health)} HP · Tap ${p.shipId === 'player' ? 'your' : 'an enemy'} room to move`;
  }
  if (camera !== 'player') {
    const opening = openPosts(c)[0];
    if (opening) return `${names[opening.post]} open · ${opening.pirate.name} ${jobText(opening.job)}`;
  }
  if (c.paused) {
    if (camera === 'enemy') return 'Black Fin · Inspect a room or tap Aim to target';
    if (camera === 'sea') return 'Sea view · Watch both ships or tap a room';
    return c.elapsed ? 'Paused · Select crew to move or board' : 'Sink the Black Fin · Aim or press Start';
  }
  return c.elapsed < 2 ? 'Tap a room to pause and give orders' : c.events.at(-1)!;
}

export function detail(c: Combat, p: Pirate) {
  const t = p.transit;
  const action = t ? `${t.phase} → ${t.destinationShip === 'enemy' ? 'enemy' : 'home'} ${names[t.destinationRoom]}` :
    `${p.shipId === 'player' ? 'Wayward' : 'Black Fin'} · ${names[p.room]}${p.travel ? ' → ' + names[p.destination] : ''}`;
  return `${p.name} · ${Math.ceil(p.health)} HP · ${action} · Post ${names[postOf(p)]}`;
}
