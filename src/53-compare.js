import * as THREE from 'three';
import { S, camera, renderer, scene } from './00-core.js';
import { updateSigns } from './12-shell.js';
import { detail } from './20-surroundings.js';
import { markHover, markSeat } from './35-seats.js';
import { setViewer, updateCrowd } from './36-crowd.js';

/* =========================================================================
   COMPARE — the views from two seats next to each other. Both pictures are
   taken with the same lens, looking at the centre spot, with whatever is
   switched on (day or night, crowd, players).
   ========================================================================= */

const $ = (s) => document.querySelector(s);
const WIDE = 960, HIGH = 600;
const CENTRE = new THREE.Vector3(0, 0.5, 0);

/* draw the view from each seat onto its canvas, then put everything back */
function takePictures(seats, canvases, viewer) {
  const size = renderer.getSize(new THREE.Vector2());
  const ratio = renderer.getPixelRatio();
  const surroundings = detail.visible;
  renderer.setPixelRatio(1);
  renderer.setSize(WIDE, HIGH, false);
  detail.visible = false;           // hidden by the bowl from any seat
  markSeat(-1);
  markHover(-1);
  camera.clearViewOffset();
  camera.aspect = WIDE / HIGH;
  camera.fov = 56;
  camera.updateProjectionMatrix();
  seats.forEach((seat, i) => {
    setViewer(seat.index);
    updateCrowd(S.t, seat.eye);
    camera.position.copy(seat.eye);
    camera.lookAt(CENTRE);
    updateSigns();
    renderer.render(scene, camera);
    canvases[i].getContext('2d').drawImage(renderer.domElement, 0, 0, WIDE, HIGH);
  });
  setViewer(viewer);
  detail.visible = surroundings;
  renderer.setPixelRatio(ratio);
  renderer.setSize(size.x, size.y, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}

/* where round the ground a seat is, from its position beside the pitch */
function position({ eye }) {
  const beyondEnd = Math.abs(eye.x) > 52.5, beyondSide = Math.abs(eye.z) > 34;
  if (beyondEnd && !beyondSide) return 'Behind a goal';
  if (beyondSide && !beyondEnd) return 'Along the side';
  return 'Near a corner';
}

function summary([a, b]) {
  const gap = Math.round(a.distance) - Math.round(b.distance);
  const parts = [gap ? `Seat ${gap < 0 ? 'A' : 'B'} is ${Math.abs(gap)} m closer to the centre spot.`
    : 'Both are the same distance from the centre spot.'];
  const rise = a.height - b.height;
  if (Math.abs(rise) >= 0.5) parts.push(`Seat ${rise > 0 ? 'A' : 'B'} is ${Math.abs(rise).toFixed(1)} m higher.`);
  if (a.covered !== b.covered) parts.push(`Only seat ${a.covered ? 'A' : 'B'} is under the roof.`);
  return parts.join(' ');
}

const el = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

function column(seat, other, letter, name, onSit) {
  const canvas = el('canvas', { width: WIDE, height: HIGH });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `View from seat ${letter}: ${name}`);
  const fact = (term, value, better) => el('div', { className: better ? 'better' : '' },
    el('dt', { textContent: term }), el('dd', { textContent: value }));
  const sit = el('button', { type: 'button', className: 'primary', textContent: `Sit in seat ${letter}` });
  sit.addEventListener('click', () => onSit(seat));
  const node = el('figure', { className: 'side' },
    el('div', { className: 'shot' }, canvas, el('b', { textContent: letter })),
    el('figcaption', {}, el('h3', { textContent: name }), el('p', { textContent: position(seat) })),
    el('dl', {},
      fact('To centre', `${Math.round(seat.distance)} m`, Math.round(seat.distance) < Math.round(other.distance)),
      fact('Eye height', `${seat.height.toFixed(1)} m`),
      fact('Roof', seat.covered ? 'Covered' : 'Open', seat.covered && !other.covered)),
    sit);
  return { node, canvas };
}

/* `seats` are [A, B]; `viewer` is the seat currently being looked from */
export function openCompare(seats, { name, viewer, onSit, onClear }) {
  const [a, b] = seats;
  const box = $('#compareView');
  const sides = [[a, b, 'A'], [b, a, 'B']].map(([seat, other, letter]) =>
    column(seat, other, letter, name(seat), (chosen) => { box.close(); onSit(chosen, chosen === a ? b : a); }));
  $('#comparePair').replaceChildren(...sides.map(s => s.node));
  $('#compareSummary').textContent = summary(seats);
  $('#compareClear').onclick = () => { box.close(); onClear(); };
  takePictures(seats, sides.map(s => s.canvas), viewer);
  box.showModal();
  box.scrollTop = 0;
}

export function initCompare() {
  const box = $('#compareView');
  $('#compareClose').addEventListener('click', () => box.close());
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
}
