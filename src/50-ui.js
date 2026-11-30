import * as THREE from 'three';
import { provide } from './late.js';
import { EMISSIVE_NIGHT, MATS, S, canvas, updateSky } from './00-core.js';
import { nightGlow } from './20-surroundings.js';
import { entryShape, mapShape } from './zones.js';
import { ZONES, describe, getSeat, markHover, markSeat, neighbour, pickSeat, zone as zoneById } from './35-seats.js';
import { STAD } from './10-stadium.js';
import { setCheer, setCrowd, setViewer } from './36-crowd.js';
import { celebrate, matchInfo, onMatchChange, setMatch, setPlaying, walkOut } from './37-match.js';
import { dropConfetti, stopConfetti } from './38-confetti.js';
import { roar, setSound, soundOn } from './39-sound.js';
import { CAM, VIEWS, endGlance, glanceAt, lookFrom, orbitTo, setFraming } from './40-controls.js';
import { initShare, openShare, seatQuery } from './52-share.js';
import { initCompare, openCompare } from './53-compare.js';
import { count } from './count.js';

/* =========================================================================
   INTERFACE — seat finder, seat view card, view bar and dialogs
   ========================================================================= */

export const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const DAY = 15.3, NIGHT = 20.4;
/* [seats to the left, rows towards the back] */
const MOVES = { left: [1, 0], right: [-1, 0], up: [0, 1], down: [0, -1] };
const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const narrow = matchMedia('(max-width: 760px)');

let seat = null;        // chosen seat
let saved = null;       // seat kept for comparing
let shownLevels = '';
let toastTimer = 0;

function showToast(msg, ms) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2800);
}

/* galleries have two decks, so their level is part of the name */
const standName = (s) => s.zone.tiers.length > 1 ? `${s.zone.name}, ${s.level.toLowerCase()}` : s.zone.name;
const label = (s) => `${standName(s)} · Row ${s.row} · Seat ${s.num}`;
/* what the plan calls this kind of seat */
const KINDS = { block: 'Lower level', away: 'Away stand', vip: 'VIP', owners: 'Owners box' };
const category = (s) => KINDS[s.zone.kind] || `${s.level} level`;
const viewing = () => document.body.classList.contains('viewing');
/* a seat about 40% of the way back, near the middle of the stand but a little
   to one side so an aisle is not straight ahead */
function defaultSeat(zoneId, tier) {
  const z = zoneById(zoneId);
  const rows = z.rows[tier ?? z.tiers[0]];
  const row = Math.ceil(rows.length * 0.4);
  return getSeat(zoneId, tier ?? z.tiers[0], row, Math.ceil(rows[row - 1].length * 0.45));
}

/* what is switched on, for links to a seat */
function scene() {
  const on = (id) => $(id).getAttribute('aria-pressed') === 'true';
  return { night: S.hour >= 18.5, crowd: on('#crowd'), players: on('#match') };
}

/* ----------------------- keeping the visitor's place ---------------------- */
/* A reload (phones often reload a tab on their own) should come back to the
   same seat, so the address follows it, and the seat saved for comparing is
   kept for as long as the tab is open. */
const SAVED = 'seatview-saved-seat';
let picked = false;         // a seat has been chosen, by a link or the visitor
let addressTimer = 0;

function writeAddress() {
  clearTimeout(addressTimer);
  if (!picked) return;
  const url = new URL(location.href);
  url.search = seatQuery(seat, scene(), viewing());
  history.replaceState(history.state, '', url);
}
/* waits for the moving to stop: browsers limit how often the address changes */
function remember() {
  clearTimeout(addressTimer);
  addressTimer = setTimeout(writeAddress, 300);
}

function keepSaved(next) {
  saved = next;
  try {
    if (next) sessionStorage.setItem(SAVED, JSON.stringify([next.zone.id, next.tier, next.row, next.num]));
    else sessionStorage.removeItem(SAVED);
  } catch { /* storage is switched off: kept until the page closes */ }
}
function savedBefore() {
  try {
    const [id, tier, row, num] = JSON.parse(sessionStorage.getItem(SAVED));
    return ZONES.some(z => z.id === id) ? getSeat(id, tier, row, num) : null;
  } catch {
    return null;    // nothing kept
  }
}

/* ------------------------------ stand map ------------------------------ */
const SVG = 'http://www.w3.org/2000/svg';
function drawMap() {
  for (const z of ZONES) {
    const shape = mapShape(z);
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', shape.d);
    path.setAttribute('class', `zone ${z.kind}`);
    path.setAttribute('role', 'button');
    path.setAttribute('tabindex', '0');
    path.setAttribute('aria-label', z.name);
    path.dataset.zone = z.id;
    $('#mapZones').appendChild(path);

    const text = document.createElementNS(SVG, 'text');
    text.setAttribute('x', shape.x);
    text.setAttribute('y', shape.y);
    text.dataset.label = z.id;
    text.textContent = z.short;
    if (z.kind === 'owners') text.classList.add('small');
    $('#mapNames').appendChild(text);
  }
  const entry = document.createElementNS(SVG, 'path');
  entry.setAttribute('d', entryShape());
  entry.setAttribute('class', 'entry');
  const hint = document.createElementNS(SVG, 'title');
  hint.textContent = 'Players\u2019 entry';
  entry.appendChild(hint);
  $('#mapZones').appendChild(entry);
}

function drawLevels() {
  const box = $('#levels');
  const tiers = seat.zone.tiers;
  box.hidden = tiers.length < 2;
  box.replaceChildren(...tiers.map(t => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = STAD.tiers[t].level;
    b.classList.toggle('on', t === seat.tier);
    b.setAttribute('aria-pressed', t === seat.tier);
    b.addEventListener('click', () => {
      setViewButtons('');
      choose(defaultSeat(seat.zone.id, t), { turnTo: true });
      $('#levels .on')?.focus();
    });
    return b;
  }));
}

/* the phone's row and seat lists, which take the sliders' place */
function fillPick(key, word, value, max) {
  const list = $(`#${key}Pick`);
  if (list.length !== max) {
    list.replaceChildren(...Array.from({ length: max }, (_, i) => new Option(`${word} ${i + 1}`, i + 1)));
  }
  list.value = value;
  $(`#${key}Picked`).textContent = `${word} ${value}`;
}

/* shift the 3D picture away from whatever panel is open */
function frameScene() {
  const panel = viewing() ? $('#seatCard') : $('#picker');
  const open = !panel.hidden;
  if (viewing()) {
    setFraming(0, open ? Math.min(panel.offsetHeight, innerHeight * 0.6) / 2 : 0);
  } else if (narrow.matches) {
    // centre the stadium in the gap between the top buttons and the sheet
    setFraming(0, open ? Math.max(0, Math.min(panel.offsetHeight, innerHeight * 0.7) - 120) / 2 : 0);
  } else {
    setFraming(open ? -(panel.offsetWidth + 16) / 2 : 0, 0);
  }
}

function render() {
  if (!seat) return;
  $$('.zone').forEach(z => {
    const on = z.dataset.zone === seat.zone.id;
    z.classList.toggle('on', on);
    z.setAttribute('aria-pressed', on);
  });
  $$('[data-label]').forEach(t => t.classList.toggle('on', t.dataset.label === seat.zone.id));
  $('#zoneName').textContent = seat.zone.name;
  $('#zoneLevel').textContent = category(seat);
  const levelKey = `${seat.zone.id}:${seat.tier}`;
  if (levelKey !== shownLevels) { shownLevels = levelKey; drawLevels(); }
  for (const [key, value, max] of [['row', seat.row, seat.rowCount], ['num', seat.num, seat.seatCount]]) {
    const range = $(`#${key}Range`);
    range.max = max;
    range.value = value;
    range.style.setProperty('--fill', `${(value - 1) / Math.max(1, max - 1) * 100}%`);
    $(`#${key}Out`).textContent = value;
    $(`#${key}Max`).textContent = `of ${max}`;
    fillPick(key, key === 'row' ? 'Row' : 'Seat', value, max);
  }
  $('#where').textContent = seat.zone.name;
  $('#which').textContent = `${category(seat)} · Row ${seat.row} · Seat ${seat.num}`;
  $('#fDist').textContent = `${Math.round(seat.distance)} m`;
  $('#fHeight').textContent = `${seat.height.toFixed(1)} m`;
  $('#fRoof').textContent = seat.covered ? 'Covered' : 'Open';
  for (const b of $$('[data-move]')) b.disabled = neighbour(seat.index, ...MOVES[b.dataset.move]) < 0;

  const other = saved && saved.index !== seat.index;
  $('#compare').textContent = !saved ? 'Save to compare' : other ? 'Compare views' : 'Saved ✓';
  $('#savedLine').hidden = !other;
  if (other) {
    const diff = Math.round(seat.distance) - Math.round(saved.distance);
    const word = diff === 0 ? 'the same distance away' : `${Math.abs(diff)} m ${diff > 0 ? 'farther' : 'closer'}`;
    $('#savedLine').textContent = `Saved: ${label(saved)}. This seat is ${word}.`;
  }
}

/* choose a seat; in the seat view the camera follows */
function choose(next, { turnTo = false } = {}) {
  seat = next;
  picked = true;
  remember();
  render();
  if (viewing()) {
    lookAtPitch();
    frameScene();
  } else {
    markSeat(seat.index);
    if (turnTo) faceStand();
  }
}

/* look across the bowl at the chosen stand */
function faceStand() {
  orbitTo({ theta: seat.angle + Math.PI, phi: 0.8, dist: 290, ty: 6 });
}

/* count the stand being looked from, once, not every move along its seats */
let countedStand = '';
const standKey = () => seat.zone.tiers.length > 1 ? `${seat.zone.id}:${seat.level.toLowerCase()}` : seat.zone.id;
function countStand() {
  const key = standKey();
  if (key === countedStand) return;
  countedStand = key;
  count(['stand', key]);
}

function lookAtPitch() {
  countStand();
  setViewer(seat.index);
  lookFrom(seat.eye, new THREE.Vector3(0, 0.5, 0));
}

/* move the viewer to another seat and look at the pitch from there */
function jumpTo(index) {
  if (index < 0 || index === seat.index) return;
  resetParty();
  seat = describe(index);
  remember();
  render();
  lookAtPitch();
  frameScene();
}
const step = (direction) => jumpTo(neighbour(seat.index, ...MOVES[direction]));

function setViewing(on) {
  document.body.classList.toggle('viewing', on);
  $('#seatCard').hidden = !on;
  $('#picker').hidden = on || document.body.classList.contains('collapsed');
  $('#openPicker').hidden = on || !document.body.classList.contains('collapsed');
  $('#lookHint').hidden = !on;
  markHover(-1);
  $('#tip').hidden = true;
  frameScene();
}

function openSeat() {
  picked = true;
  remember();
  setViewing(true);
  markSeat(-1);
  lookAtPitch();
  $('#back').focus({ preventScroll: true });
}

function leaveSeat() {
  countedStand = '';
  remember();
  resetParty();
  setViewing(false);
  setViewer(-1);
  markSeat(seat.index);
  setViewButtons('');
  faceStand();
}

function setCollapsed(on) {
  document.body.classList.toggle('collapsed', on);
  $('#picker').hidden = on;
  $('#openPicker').hidden = !on;
  frameScene();
}

function setViewButtons(name) {
  $$('#views button').forEach(b => b.classList.toggle('on', b.dataset.view === name));
}

function showView(name) {
  const v = VIEWS[name];
  setViewButtons(name);
  if (v.eye) lookFrom(new THREE.Vector3(...v.eye), new THREE.Vector3(...v.target));
  else orbitTo({ ...v });
}

/* --------------------------- goal celebration --------------------------- */
let partying = false;       // a celebration was started from this seat

/* put the seat card's button and the banner back; the camera turns back too */
function resetParty() {
  if (!partying) return;
  partying = false;
  endGlance();
  $('#goal').disabled = false;
  $('#goal .text').textContent = 'Goal celebration';
  $('#goalFlash').hidden = true;
}

/* a lens that fills the picture with the players about `away` metres off */
function zoomFor(away) {
  const aspect = innerWidth / innerHeight;
  const tall = 2 * Math.atan(5.5 / away), wide = 2 * Math.atan(7 / away / aspect);
  return Math.min(60, Math.max(12, Math.max(tall, wide) * 180 / Math.PI));
}

function startParty() {
  if (!viewing() || partying) return;
  // the celebration needs the players, and is nothing without supporters
  let wait = 60;
  for (const id of ['#crowd', '#match']) {
    if ($(id).getAttribute('aria-pressed') !== 'true') { $(id).click(); wait = 250; }
  }
  partying = true;
  $('#goal').disabled = true;
  $('#goal .text').textContent = 'Celebrating…';
  $('#lookHint').hidden = true;
  setTimeout(() => {
    if (!partying || !viewing()) return;
    cheering = false;           // so this goal gets its own roar
    const spot = celebrate(seat.eye);
    if (!spot) return resetParty();
    const point = new THREE.Vector3(spot.x, 1.1, spot.z);
    dropConfetti(spot.x, spot.z);
    glanceAt(point, zoomFor(seat.eye.distanceTo(point)));
    $('#goalWhere').textContent = `${Math.round(seat.eye.distanceTo(point))} m from your seat`;
    $('#goalFlash').hidden = false;
  }, wait);
}

/* the crowd and the sound answer every goal, staged or scored in the match */
let cheering = false;
function followMatch() {
  const playersOn = $('#match').getAttribute('aria-pressed') === 'true';
  const { phase } = matchInfo();
  const goal = playersOn && (phase === 'goal' || phase === 'party');
  if (goal && !cheering) roar();
  cheering = goal;
  setCheer(goal);
  if (!goal) {
    stopConfetti();
    // the very first call comes before the staged goal begins
    if (!$('#goalFlash').hidden) resetParty();
  }
}

export function setHour(h) {
  updateSky(h);
  const night = h >= 18.5;
  $('#daynight').setAttribute('aria-pressed', night);
  $('#daynight .text').textContent = night ? 'Night' : 'Day';
}
function onHourChanged() {
  // lamps, windows and signs that only glow after dark
  for (const e of EMISSIVE_NIGHT) {
    if (e.keepColor) {
      e.mat.emissiveIntensity = e.max * S.night;
    } else {
      if (!e._set) { e.mat.emissive.setHex(e.color); e._set = true; }
      e.mat.emissiveIntensity = 0.02 + e.max * S.night;
    }
  }
  if (MATS.metroWindow) MATS.metroWindow.emissiveIntensity = 1.3 * S.night;
  if (MATS.city) MATS.city.emissiveIntensity = 0.2 * S.night;
  for (const g of nightGlow) {
    g.obj.material.opacity = g.base * S.night;
    g.obj.visible = S.night > 0.01;
  }
}

export function setLoad(pct, step) {
  $('#loadBar').style.width = pct + '%';
  if (step) $('#loadStep').textContent = step;
}

/* ------------------------- clicking in the 3D view ------------------------- */
function wirePicking() {
  let down = null, lastHover = 0;
  const tip = $('#tip');
  canvas.addEventListener('pointerdown', (e) => {
    down = e.isPrimary ? { x: e.clientX, y: e.clientY } : null;   // a second finger means pinching
    tip.hidden = true;
    markHover(-1);
  });
  canvas.addEventListener('pointerup', (e) => {
    const start = down;
    down = null;
    if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 7) return;
    if (CAM.flight) return;
    const index = pickSeat(e.clientX, e.clientY);
    if (index < 0) return;
    if (viewing()) {
      markHover(-1);
      tip.hidden = true;
      jumpTo(index);
      return;
    }
    seat = describe(index);
    render();
    openSeat();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons || CAM.flight) return;
    if (e.timeStamp - lastHover < 90) return;
    lastHover = e.timeStamp;
    const index = pickSeat(e.clientX, e.clientY);
    markHover(index);
    canvas.classList.toggle('pointing', index >= 0);
    tip.hidden = index < 0;
    if (index >= 0) {
      tip.textContent = label(describe(index));
      tip.style.left = `${Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)}px`;
      tip.style.top = `${e.clientY + 16}px`;
    }
  });
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; markHover(-1); });
}

/* ------------------------------- wiring ------------------------------- */
export function initUI() {
  drawMap();
  $$('.zone').forEach(z => {
    const pick = () => {
      setViewButtons('');
      choose(defaultSeat(z.dataset.zone), { turnTo: true });
    };
    z.addEventListener('click', pick);
    z.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
    });
  });

  const move = (row, num) => choose(getSeat(seat.zone.id, seat.tier, row, num));
  $('#rowRange').addEventListener('input', (e) => move(+e.target.value, seat.num));
  $('#numRange').addEventListener('input', (e) => move(seat.row, +e.target.value));
  $('#rowPick').addEventListener('change', (e) => move(+e.target.value, seat.num));
  $('#numPick').addEventListener('change', (e) => move(seat.row, +e.target.value));
  $$('[data-step]').forEach(b => b.addEventListener('click', () => {
    const [key, d] = b.dataset.step.split(':');
    move(seat.row + (key === 'row' ? +d : 0), seat.num + (key === 'num' ? +d : 0));
  }));

  $('#go').addEventListener('click', openSeat);
  $('#back').addEventListener('click', leaveSeat);
  $$('[data-move]').forEach(b => b.addEventListener('click', () => step(b.dataset.move)));
  $('#compare').addEventListener('click', () => {
    if (!saved) {
      keepSaved(seat);
      showToast('Seat saved. Choose another seat to compare.');
      render();
      frameScene();
    } else if (saved.index === seat.index) {
      keepSaved(null);
      showToast('Saved seat cleared');
      render();
    } else {
      resetParty();
      openCompare([saved, seat], {
        name: label,
        viewer: seat.index,
        // sit in either seat; the other one stays saved, to flip back to
        onSit: (chosen, other) => { keepSaved(other); choose(chosen); },
        onClear: () => { keepSaved(null); render(); showToast('Saved seat cleared'); }
      });
    }
  });

  $('#shrink').addEventListener('click', (event) => {
    const small = document.body.classList.toggle('compact');
    event.currentTarget.setAttribute('aria-pressed', small);
    frameScene();
  });
  $('#closePicker').addEventListener('click', () => setCollapsed(true));
  $('#openPicker').addEventListener('click', () => setCollapsed(false));
  $$('#views button').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));
  const crowdButton = $('#crowd');
  crowdButton.addEventListener('click', () => {
    const on = crowdButton.getAttribute('aria-pressed') !== 'true';
    crowdButton.setAttribute('aria-pressed', on);
    crowdButton.querySelector('.text').textContent = on ? 'Crowd on' : 'Crowd off';
    // the first time takes a moment, so let the button repaint before building
    if (on) showToast('Filling the stands…', 1500);
    setTimeout(() => setCrowd(crowdButton.getAttribute('aria-pressed') === 'true'), 40);
  });
  const matchButton = $('#match');
  onMatchChange(() => {
    const on = matchButton.getAttribute('aria-pressed') === 'true';
    const info = matchInfo();
    $('#matchBar').hidden = !on;
    const goal = info.phase === 'goal' || info.phase === 'party';
    $('#score').textContent = info.phase === 'enter' ? 'Teams coming out' : info.phase === 'lineup' ? 'Line-up'
      : goal ? `Goal! ${info.score}` : info.score;
    $('#playPause').textContent = info.playing ? '❚❚ Pause' : '▶ Play';
    followMatch();
  });
  $('#goal').addEventListener('click', startParty);
  const soundButton = $('#sound');
  soundButton.addEventListener('click', () => {
    setSound(!soundOn());
    soundButton.setAttribute('aria-pressed', soundOn());
    soundButton.querySelector('.text').textContent = soundOn() ? 'Sound on' : 'Sound off';
    if (soundOn() && cheering) roar();
  });
  matchButton.addEventListener('click', () => {
    const on = matchButton.getAttribute('aria-pressed') !== 'true';
    matchButton.setAttribute('aria-pressed', on);
    matchButton.querySelector('.text').textContent = on ? 'Players on' : 'Players off';
    setMatch(on);
  });
  $('#playPause').addEventListener('click', () => setPlaying(!matchInfo().playing));
  $('#walkout').addEventListener('click', () => walkOut());
  $('#daynight').addEventListener('click', () => setHour(S.hour >= 18.5 ? DAY : NIGHT));

  const about = $('#about');
  $('#aboutOpen').addEventListener('click', () => about.showModal());
  $('#aboutClose').addEventListener('click', () => about.close());
  about.addEventListener('click', (e) => { if (e.target === about) about.close(); });

  initShare();
  initCompare();
  $('#shareSeat').addEventListener('click', () => openShare(seat, label(seat), scene()));
  // added after the switches' own handlers, so these see what is now on
  for (const id of ['#crowd', '#match', '#daynight']) $(id).addEventListener('click', remember);
  addEventListener('pagehide', writeAddress);

  addEventListener('keydown', (e) => {
    // an open window takes the keys, so Esc closes it without leaving the seat
    if (document.querySelector('dialog[open]') || !viewing()) return;
    if (e.key === 'Escape') leaveSeat();
    const direction = KEYS[e.key];
    if (!direction || e.shiftKey || e.target.closest?.('input')) return;
    e.preventDefault();
    step(direction);
  });
  addEventListener('resize', frameScene);
  wirePicking();

  seat = defaultSeat('east');
  saved = savedBefore();
  render();
  markSeat(seat.index);
  frameScene();
  openFromLink(new URLSearchParams(location.search));
}

function openFromLink(query) {
  // older links named whole blocks; open their middle section
  const asked = query.get('stand');
  const stand = { b: 'b2', c: 'c2', d: 'd2', away: 'd3' }[asked] || asked;
  if (ZONES.some(z => z.id === stand)) {
    setViewButtons('');
    // level=upper opens the top deck of a gallery
    const tier = zoneById(stand).tiers.find(t => STAD.tiers[t].level.toLowerCase() === query.get('level'));
    // a shared link also names the row and seat; numbers out of range are pulled in
    const usual = defaultSeat(stand, tier);
    const row = parseInt(query.get('row'), 10), num = parseInt(query.get('seat'), 10);
    choose(getSeat(stand, usual.tier, row || usual.row, num || usual.num), { turnTo: true });
  }
  if (query.get('time') === 'night') setHour(NIGHT);
  if (query.get('crowd') === 'on') $('#crowd').click();
  if (query.get('players') === 'on') $('#match').click();
  if (query.get('look') === 'tunnel') showView('tunnel');
  if (query.get('view') !== 'seat') return;
  // coming back to a seat by reloading is not another seat view to count
  const arrived = performance.getEntriesByType('navigation')[0]?.type;
  if (arrived === 'reload' || arrived === 'back_forward') countedStand = standKey();
  openSeat();
}

provide('onHourChanged', () => onHourChanged);
