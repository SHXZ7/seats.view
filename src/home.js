import '@fontsource-variable/sora';
import '@fontsource/oswald/300.css';
import '@fontsource/oswald/500.css';
import '@fontsource/oswald/600.css';
import '@fontsource/oswald/700.css';
import './home.css';
import { ZONES, entryShape, mapShape } from './zones.js';
import { VIEWS } from './stand-views.js';
import { startCounting } from './count.js';

startCounting('home');

/* The first screen is the view from a seat. Choosing a stand, level or time of
   day changes the whole picture and the details of the seat below it. */
const $ = (selector) => document.querySelector(selector);
const SVG = 'http://www.w3.org/2000/svg';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const chosen = { zone: 'east', level: 'Middle', time: 'night' };
const viewFor = (zone, level) =>
  VIEWS.find((v) => v.zone === zone && v.level === level) || VIEWS.find((v) => v.zone === zone);
const picture = (view, time) => `${import.meta.env.BASE_URL}img/views/${view.key}-${time}.jpg`;

/* ------------------------------ stand choices ------------------------------ */
/* the choices in the bar; B, C and D open their middle section */
const ORDER = [['east'], ['south'], ['west'], ['north'], ['a'], ['b2', 'B'], ['c2', 'C'], ['d2', 'D'], ['e'], ['vip'], ['d3', 'Away']];
const stands = new Map();
for (const [id, short] of ORDER) {
  const zone = ZONES.find((z) => z.id === id);
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = short || zone.short;
  button.setAttribute('aria-label', zone.name);
  if (zone.kind !== 'gallery') button.className = 'block';
  button.addEventListener('click', () => { chosen.zone = id; show(); });
  // fetch the picture while the pointer is still on its way to a click
  button.addEventListener('pointerenter', () => { new Image().src = picture(viewFor(id, chosen.level), chosen.time); });
  $('#stands').append(button);
  stands.set(id, { zone, button });
}

// the blocks without a picture here are all in the stadium's seat finder
const more = document.createElement('a');
more.href = './stadium.html';
more.className = 'block';
more.setAttribute('aria-label', 'More blocks, in the full seat finder');
more.innerHTML = 'More<span> blocks</span>';
$('#stands').append(more);

// the small plan only shows where the chosen stand is
for (const zone of ZONES) {
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', mapShape(zone).d);
  path.setAttribute('class', 'zone');
  const entry = stands.get(zone.id);
  if (entry) {
    entry.path = path;
    path.addEventListener('click', () => entry.button.click());
  }
  $('#mapZones').append(path);
}
const way = document.createElementNS(SVG, 'path');
way.setAttribute('d', entryShape());
way.setAttribute('class', 'way');
$('#mapZones').append(way);

/* ------------------------------ the picture ------------------------------ */
const [first, second] = $('#scene').children;
let front = first, back = second, wanted = first.getAttribute('src');

/* load the new picture behind the old one, then cross-fade */
async function showPicture(src) {
  if (src === wanted) return;
  wanted = src;
  const next = new Image();
  next.src = src;
  $('#stage').classList.add('loading');
  try { await next.decode(); } catch { /* show it anyway; the browser reports a broken picture itself */ }
  if (src !== wanted) return;   // a newer choice has been made meanwhile
  $('#stage').classList.remove('loading');
  back.src = src;
  back.classList.add('shown');
  front.classList.remove('shown');
  [front, back] = [back, front];
}

function show() {
  const { zone } = stands.get(chosen.zone);
  const view = viewFor(chosen.zone, chosen.level);
  for (const [id, s] of stands) {
    const on = id === chosen.zone;
    s.button.setAttribute('aria-pressed', on);
    s.path.classList.toggle('on', on);
  }

  // only the galleries have a choice of level
  $('#levels').hidden = VIEWS.filter((v) => v.zone === chosen.zone).length < 2;
  for (const b of document.querySelectorAll('[data-level]')) b.setAttribute('aria-pressed', b.dataset.level === view.level);
  for (const b of document.querySelectorAll('[data-time]')) b.setAttribute('aria-pressed', b.dataset.time === chosen.time);

  $('#viewName').textContent = zone.name;
  const category = { away: 'Away stand', vip: 'VIP' }[zone.kind] || `${view.level} level`;
  $('#viewSeat').textContent = `${category} · Row ${view.row} · Seat ${view.seat}`;
  $('#viewFacts').textContent = `${view.distance} m to centre · ${view.height.toFixed(1)} m high · ${view.covered ? 'Covered' : 'Open'}`;
  $('#scene').setAttribute('data-time', chosen.time);

  const query = new URLSearchParams({ stand: view.zone, level: view.level.toLowerCase(), view: 'seat' });
  if (chosen.time === 'night') { query.set('crowd', 'on'); query.set('time', 'night'); }
  $('#viewOpen').href = `./stadium.html?${query}`;

  showPicture(picture(view, chosen.time));
}

for (const b of document.querySelectorAll('[data-level]')) {
  b.addEventListener('click', () => { chosen.level = b.dataset.level; show(); });
}
for (const b of document.querySelectorAll('[data-time]')) {
  b.addEventListener('click', () => { chosen.time = b.dataset.time; show(); });
}
show();

/* ------------------------------ three stories ------------------------------ */
/* Scrolling down moves the stories sideways, one at a time. Short windows and
   people who ask for less motion get them stacked instead. */
const ways = $('#ways');
const track = $('#waysTrack');
const slides = [...track.children];
const steps = [...document.querySelectorAll('.ways-steps button')];
const roomy = matchMedia('(min-height: 600px) and (prefers-reduced-motion: no-preference)');

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = (t) => t * t * (3 - 2 * t);
const LEAD = 0.05;     // share of the scroll spent resting on the first and last story

/* how far through the section a story sits at rest */
const restAt = (i) => LEAD + (1 - 2 * LEAD) * i / (slides.length - 1);

function slide() {
  if (!roomy.matches) return;
  const box = ways.getBoundingClientRect();
  const travel = box.height - innerHeight;
  const along = clamp((-box.top / travel - LEAD) / (1 - 2 * LEAD)) * (slides.length - 1);
  const base = Math.min(Math.floor(along), slides.length - 2);
  // each story holds still for a moment before the next one pushes it out
  const settled = base + ease(clamp((along - base - 0.18) / 0.64));
  // while the section is still on its way up, the first story is coming in
  const arriving = ease(clamp(box.top / innerHeight));
  const position = settled - arriving;
  track.style.setProperty('--pos', position.toFixed(4));
  slides.forEach((story, i) => {
    const away = clamp(i - position, -1, 1);
    story.style.setProperty('--shift', away.toFixed(4));
    story.style.setProperty('--far', Math.abs(away).toFixed(4));
  });
  const current = Math.round(settled);
  steps.forEach((b, i) => b.setAttribute('aria-current', i === current));
}

function goToStory(i, behavior = 'smooth') {
  const travel = ways.offsetHeight - innerHeight;
  scrollTo({ top: ways.getBoundingClientRect().top + scrollY + travel * restAt(i), behavior });
}

function arrange() {
  ways.classList.toggle('sliding', roomy.matches);
  slide();
}
steps.forEach((b, i) => b.addEventListener('click', () => goToStory(i)));
// tabbing to a link in a story that is off to the side brings that story in
slides.forEach((story, i) => story.addEventListener('focusin', (e) => {
  if (roomy.matches && e.target.matches(':focus-visible')) goToStory(i, 'auto');
}));
addEventListener('scroll', slide, { passive: true });
addEventListener('resize', slide);
roomy.addEventListener('change', arrange);
arrange();

/* ------------------------------ day and night ------------------------------ */
const splitRange = $('#splitRange');
const setSplit = () => $('#split').style.setProperty('--split', `${splitRange.value}%`);
splitRange.addEventListener('input', setSplit);
setSplit();

/* with a mouse, the view turns a little as the pointer moves, like looking
   around from the seat */
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const stage = $('#stage'), scene = $('#scene');
  const look = (x, y) => {
    scene.style.setProperty('--x', x.toFixed(3));
    scene.style.setProperty('--y', y.toFixed(3));
  };
  stage.addEventListener('pointermove', (e) => {
    if (calm.matches || e.target.closest('.dock')) return;
    const r = stage.getBoundingClientRect();
    look((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1);
  });
  stage.addEventListener('pointerleave', () => look(0, 0));
}
