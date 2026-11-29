/* The private stats page: asks for the password, reads the daily totals from
   /api/stats and draws them. */
import '@fontsource-variable/sora';
import './theme.css';
import './stats.css';
import { SKIP_KEY } from './count.js';
import { ACTIONS, DEVICES, SOURCES, standName } from './usage-names.js';

const $ = (selector) => document.querySelector(selector);
const SVG = 'http://www.w3.org/2000/svg';
const KEPT = 'seatview-stats-password';   // for this tab only, so a reload does not ask again

let password = '';
let days = 30;
let series = [];     // one entry per day shown
let asked = 0;       // newest request; slower, older answers are ignored

/* storage can be switched off; the page then just asks again */
const store = (kind, key, value) => {
  try {
    if (value === undefined) return window[kind].getItem(key);
    if (value === null) window[kind].removeItem(key);
    else window[kind].setItem(key, value);
  } catch { /* not remembered */ }
  return null;
};

const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const number = (n) => n.toLocaleString('en-IN');
const dayName = (day, long) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', ...(long && { weekday: 'short', year: 'numeric' }), timeZone: 'UTC'
});

/* ------------------------------ reading ------------------------------ */
async function load() {
  const mine = ++asked;
  const response = await fetch(`api/stats?days=${days}`, {
    headers: { Authorization: `Bearer ${encodeURIComponent(password)}` }
  }).catch(() => null);
  const body = response && await response.json().catch(() => null);
  if (mine !== asked) return;

  if (!response?.ok || !body?.rows) {
    const message = body?.error || 'The numbers could not be read. They are only available on the live site.';
    if (response?.status === 401) return signOut(message);
    const where = $('#board').hidden ? $('#gateProblem') : $('#boardProblem');
    where.textContent = message;
    where.hidden = false;
    return;
  }
  store('sessionStorage', KEPT, password);
  $('#gate').hidden = true;
  $('#board').hidden = false;
  $('#signOut').hidden = false;
  $('#boardProblem').hidden = true;
  $('#password').value = '';
  draw(body);
}

function signOut(message = '') {
  asked++;
  password = '';
  store('sessionStorage', KEPT, null);
  $('#gate').hidden = false;
  $('#board').hidden = true;
  $('#signOut').hidden = true;
  $('#gateProblem').textContent = message;
  $('#gateProblem').hidden = !message;
  $('#password').focus();
}

/* ------------------------------ adding up ------------------------------ */
function draw({ from, to, rows }) {
  const totals = {};    // name -> detail -> total
  const byDay = new Map();
  for (const { day, name, detail, total } of rows) {
    (totals[name] ||= {})[detail] = (totals[name][detail] || 0) + total;
    const d = byDay.get(day) || { visits: 0, pages: 0, seats: 0, book: 0 };
    if (name === 'visit') d.visits += total;
    else if (name === 'page') d.pages += total;
    else if (name === 'stand') d.seats += total;
    else if (name === 'action' && detail === 'book') d.book += total;
    byDay.set(day, d);
  }

  // every day of the period, skipping the empty stretch before counting began
  const all = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86400e3) {
    const day = new Date(t).toISOString().slice(0, 10);
    all.push({ day, visits: 0, pages: 0, seats: 0, book: 0, ...byDay.get(day) });
  }
  const first = all.findIndex((d) => byDay.has(d.day));
  series = all.slice(first < 0 ? -7 : Math.min(first, all.length - 7));

  $('#when').textContent = `${dayName(series[0].day)} to ${dayName(to)}`
    + (first < 0 ? ' · nothing counted yet' : '');
  for (const b of document.querySelectorAll('[data-days]')) b.setAttribute('aria-pressed', +b.dataset.days === days);

  const now = series[series.length - 1];
  const sum = (key) => series.reduce((s, d) => s + d[key], 0);
  $('#tiles').replaceChildren(...[
    ['Visits', 'visits'], ['Pages opened', 'pages'], ['Seat views', 'seats'], ['Book tickets clicks', 'book']
  ].map(([title, key]) => make('div', {},
    make('dt', { textContent: title }),
    make('dd', { textContent: number(sum(key)) }),
    make('dd', { className: 'sub', textContent: `${number(now[key])} today` }))));

  $('#tableRows').replaceChildren(...[...series].reverse().map((d) => make('tr', {},
    ...[dayName(d.day, true), d.visits, d.pages, d.seats, d.book]
      .map((value) => make('td', { textContent: typeof value === 'number' ? number(value) : value })))));

  rank('#sources', totals.source, (key) => SOURCES[key] || key);
  rank('#stands', totals.stand, standName, 10);
  rank('#actions', totals.action, (key) => ACTIONS[key] || key);
  rank('#devices', totals.device, (key) => DEVICES[key] || key);
  drawChart();
}

/* a list with a bar for each entry, largest first */
function rank(selector, counts = {}, name, most = 20) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, most);
  const top = entries[0]?.[1] || 1;
  $(selector).replaceChildren(...(entries.length ? entries.map(([key, total]) => {
    const bar = make('i');
    bar.style.width = `${total / top * 100}%`;
    return make('li', {}, make('span', { textContent: name(key) }), make('b', { textContent: number(total) }),
      make('div', { className: 'track' }, bar));
  }) : [make('li', { className: 'none', textContent: 'Nothing yet' })]));
}

/* ------------------------------ the chart ------------------------------ */
/* a round number at or above the largest value, in four equal steps */
function ceiling(value) {
  const step = Math.max(1, value / 4);
  const size = 10 ** Math.floor(Math.log10(step));
  return 4 * [1, 2, 2.5, 3, 4, 5, 10].map((m) => m * size).find((s) => s >= step && Number.isInteger(s));
}

function drawChart() {
  const box = $('#chart');
  const width = box.clientWidth, height = 220;
  if (!width || !series.length) return;
  const left = 34, bottom = 22, top = 8;
  const plot = { w: width - left, h: height - bottom - top };
  const max = ceiling(Math.max(...series.map((d) => d.visits)));
  const y = (v) => top + plot.h * (1 - v / max);
  const slot = plot.w / series.length;
  const wide = Math.max(1, Math.min(24, slot - (slot > 5 ? 2 : 0.5)));

  const shape = (tag, attributes, text) => {
    const node = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const svg = shape('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': 'Visits per day. The same numbers are in the table below.' });
  for (let i = 0; i <= 4; i++) {
    const value = max * i / 4;
    svg.append(shape('line', { x1: left, x2: width, y1: y(value), y2: y(value), class: 'grid-line' }),
      shape('text', { x: left - 8, y: y(value) + 3.5, 'text-anchor': 'end' }, number(value)));
  }
  const tip = make('div', { className: 'tip', hidden: true });
  const some = (n, word) => `${number(n)} ${word}${n === 1 ? '' : 's'}`;
  const show = (d, x, bar) => {
    for (const other of svg.querySelectorAll('.on')) other.classList.remove('on');
    bar?.classList.add('on');
    tip.replaceChildren(make('strong', { textContent: some(d.visits, 'visit') }),
      make('span', { textContent: dayName(d.day, true) }),
      make('span', { textContent: `${some(d.pages, 'page')} · ${some(d.seats, 'seat view')}` }));
    tip.hidden = false;
    tip.style.left = `${Math.min(width - tip.offsetWidth, Math.max(0, x - tip.offsetWidth / 2))}px`;
  };
  const hide = () => {
    tip.hidden = true;
    for (const other of svg.querySelectorAll('.on')) other.classList.remove('on');
  };

  series.forEach((d, i) => {
    const x = left + i * slot + (slot - wide) / 2;
    let bar = null;
    if (d.visits) {
      // rounded at the top, square on the baseline
      const tall = Math.max(2, plot.h * d.visits / max), r = Math.min(4, wide / 2, tall);
      const base = top + plot.h;
      bar = shape('path', { class: 'bar-day', d: `M${x} ${base}v${r - tall}q0 ${-r} ${r} ${-r}h${wide - 2 * r}q${r} 0 ${r} ${r}v${tall - r}z` });
      svg.append(bar);
    }
    // the whole column answers to the pointer, not just the bar
    const hit = shape('rect', { x: left + i * slot, y: top, width: slot, height: plot.h, class: 'hit' });
    hit.addEventListener('pointerenter', () => show(d, x + wide / 2, bar));
    hit.addEventListener('pointerdown', () => show(d, x + wide / 2, bar));
    svg.append(hit);
  });
  svg.addEventListener('pointerleave', hide);

  const last = series.length - 1;
  for (const [i, anchor] of [[0, 'start'], [Math.round(last / 2), 'middle'], [last, 'end']]) {
    const x = anchor === 'start' ? left : anchor === 'end' ? width : left + (i + 0.5) * slot;
    svg.append(shape('text', { x, y: height - 5, 'text-anchor': anchor }, dayName(series[i].day)));
  }
  box.replaceChildren(svg, tip);
}

/* ------------------------------ wiring ------------------------------ */
$('#gate').addEventListener('submit', async (event) => {
  event.preventDefault();
  password = $('#password').value;
  $('#gateProblem').hidden = true;
  $('#enter').disabled = true;
  await load();
  $('#enter').disabled = false;
});
$('#signOut').addEventListener('click', () => signOut());
$('#refresh').addEventListener('click', load);
for (const b of document.querySelectorAll('[data-days]')) {
  b.addEventListener('click', () => { days = +b.dataset.days; load(); });
}

const skip = $('#skipMe');
skip.checked = store('localStorage', SKIP_KEY) === '1';
skip.addEventListener('change', () => store('localStorage', SKIP_KEY, skip.checked ? '1' : null));

new ResizeObserver(() => { if (!$('#board').hidden) drawChart(); }).observe($('#chart'));

password = store('sessionStorage', KEPT) || '';
if (password) load();
