import * as THREE from 'three';
import { TAU, canvasTex, makeCanvas, mergeGeoms, ovalPoint, rand, surface, world } from './00-core.js';
import { SEATS, STAD } from './10-stadium.js';

/* =========================================================================
   MATCH-DAY DISPLAY — the large supporters' banners shown with the crowd,
   laid out from match photos. The artwork here is original: the club crest
   and sponsor logos are not copied. An entry can use a permitted picture
   with  image: 'banners/name.png'.
   ========================================================================= */

const YELLOW = '#ecc400', NAVY = '#091640', BLUE = '#17328c';
const FONT = (px) => `700 ${px}px "Oswald", "NotoMal", sans-serif`;

let group = null;
const pieces = [];       // { object, from, to, radius } - used to clear a viewer's sightline

/* a sheet that follows the bowl; wave lifts it up and down like held cloth */
function sheet({ from, to, radius, bottom, top, texture, wave = 0, covers = true }) {
  const steps = Math.max(6, Math.round((to - from) * 400));
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const [x, z] = ovalPoint((from + (to - from) * u) * Math.PI, radius, radius - STAD.off);
    const lift = Math.sin(u * TAU * 1.5) * wave;
    pos.push(x, bottom + lift, z, x, top + lift, z);
    uv.push(u, 0, u, 1);
    if (i < steps) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, surface({
    map: texture, side: THREE.DoubleSide, transparent: true, alphaTest: 0.4,
    emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.05
  }));
  group.add(mesh);
  if (covers) pieces.push({ object: mesh, from, to, radius });
  return mesh;
}

function art(w, h, draw, image) {
  if (image) {
    const t = new THREE.TextureLoader().load(import.meta.env.BASE_URL + image);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const [c, x] = makeCanvas(w, h);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  draw(x, w, h);
  return canvasTex(c);
}

/* a festival elephant with its golden head cloth */
function elephant(x, cx, cy, s) {
  const blob = (px, py, rx, ry, fill, turn = 0) => {
    x.fillStyle = fill;
    x.beginPath(); x.ellipse(cx + px * s, cy + py * s, rx * s, ry * s, turn, 0, TAU); x.fill();
  };
  for (const side of [-1, 1]) {
    blob(side * 0.62, -0.12, 0.42, 0.52, YELLOW, side * 0.35);
    blob(side * 0.58, -0.10, 0.33, 0.42, '#e9edf2', side * 0.35);
  }
  blob(0, -0.18, 0.42, 0.5, '#5d6b86');
  x.strokeStyle = '#5d6b86'; x.lineCap = 'round'; x.lineWidth = s * 0.24;
  x.beginPath(); x.moveTo(cx, cy + s * 0.15);
  x.bezierCurveTo(cx, cy + s * 0.7, cx + s * 0.05, cy + s * 0.85, cx + s * 0.28, cy + s * 0.78);
  x.stroke();
  x.strokeStyle = '#fff'; x.lineWidth = s * 0.08;
  for (const side of [-1, 1]) {
    x.beginPath(); x.moveTo(cx + side * s * 0.22, cy + s * 0.18);
    x.quadraticCurveTo(cx + side * s * 0.45, cy + s * 0.55, cx + side * s * 0.2, cy + s * 0.66); x.stroke();
  }
  x.fillStyle = '#e8b21c';
  x.beginPath(); x.moveTo(cx - s * 0.2, cy - s * 0.62); x.lineTo(cx + s * 0.2, cy - s * 0.62);
  x.lineTo(cx, cy + s * 0.24); x.closePath(); x.fill();
  for (let i = 0; i < 4; i++) blob(0, -0.5 + i * 0.18, 0.035, 0.035, '#a3211a');
  for (const side of [-1, 1]) blob(side * 0.21, -0.18, 0.045, 0.06, '#0a0f1e');
}

function elephantBanners() {
  const flag = art(384, 384, (x, w, h) => {
    x.fillStyle = NAVY; x.fillRect(0, 0, w, h);
    x.strokeStyle = YELLOW; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, h - 8);
    elephant(x, w / 2, h * 0.48, w * 0.36);
  });
  const radius = STAD.tiers[2].A0 - 0.55;
  for (let i = -5; i <= 5; i++) {
    const centre = i === 0;
    const half = centre ? 0.018 : 0.0128;
    const at = 1 + i * 0.034 + Math.sign(i) * 0.006;
    sheet({ from: at - half, to: at + half, radius, bottom: centre ? 16.8 : 17.4, top: centre ? 23.8 : 22.8, texture: flag });
  }
  // shield above the middle banner
  const shield = art(256, 320, (x, w, h) => {
    x.beginPath(); x.moveTo(8, 8); x.lineTo(w - 8, 8); x.lineTo(w - 8, h * 0.6);
    x.quadraticCurveTo(w - 8, h * 0.86, w / 2, h - 8); x.quadraticCurveTo(8, h * 0.86, 8, h * 0.6); x.closePath();
    x.fillStyle = BLUE; x.fill(); x.strokeStyle = YELLOW; x.lineWidth = 10; x.stroke();
    x.fillStyle = YELLOW; x.font = FONT(46); x.fillText('KOCHI', w / 2, 50, w - 30);
    x.font = FONT(40); x.fillText('മഞ്ഞപ്പട', w / 2, 108, w - 30);
    elephant(x, w / 2, h * 0.62, w * 0.24);
  });
  sheet({ from: 0.985, to: 1.015, radius: radius - 0.1, bottom: 23.5, top: 27.4, texture: shield });

  // long narrow drapes between the groups of banners
  for (const [at, colour] of [[0.81, YELLOW], [0.935, BLUE], [0.972, YELLOW], [1.028, BLUE], [1.065, YELLOW], [1.19, BLUE]]) {
    const cloth = art(32, 256, (x, w, h) => { x.fillStyle = colour; x.fillRect(0, 0, w, h); });
    sheet({ from: at - 0.0025, to: at + 0.0025, radius: radius - 0.2, bottom: 15.4, top: 22.9, texture: cloth });
  }
}

/* the two long blue banners held across the middle level */
function heldBanners() {
  const tier = STAD.tiers[1];
  const radius = tier.A0 + tier.depth * 4.2;
  const bottom = tier.y0 + tier.rise * 4 + 1.3;
  for (const [from, to, text] of [[0.82, 0.968, 'WELCOME TO THE HELL'], [1.032, 1.18, 'OUR HOME OUR RULES']]) {
    const texture = art(2048, 128, (x, w, h) => {
      x.fillStyle = BLUE;
      x.beginPath(); x.moveTo(0, 8);
      for (let i = 0; i <= 16; i++) x.lineTo(i * w / 16, i % 2 ? 2 : 14);
      x.lineTo(w - 40, h / 2); x.lineTo(w, h - 6);
      for (let i = 16; i >= 0; i--) x.lineTo(i * w / 16, i % 2 ? h - 14 : h - 2);
      x.lineTo(40, h / 2); x.closePath(); x.fill();
      x.fillStyle = YELLOW; x.font = FONT(82); x.fillText(text, w / 2, h / 2 + 4, w * 0.86);
    });
    sheet({ from, to, radius, bottom, top: bottom + 1.9, texture, wave: 0.35 });
  }
}

/* the very large "we are back" banner at the other end */
function giantBanner() {
  const texture = art(1536, 576, (x, w, h) => {
    x.fillStyle = '#0d0d10'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {                         // flames
      const fx = rand() * w, base = h * (0.74 + rand() * 0.1), tall = h * (0.18 + rand() * 0.3);
      x.fillStyle = ['#f0641a', '#f89a1c', '#c9301a'][i % 3];
      x.beginPath(); x.moveTo(fx - 34, base);
      x.quadraticCurveTo(fx - 20, base - tall * 0.6, fx + (rand() - 0.5) * 40, base - tall);
      x.quadraticCurveTo(fx + 30, base - tall * 0.5, fx + 34, base); x.fill();
    }
    // arms holding a scarf
    x.strokeStyle = '#eceae4'; x.lineWidth = 62; x.lineCap = 'round';
    for (const side of [-1, 1]) {
      x.beginPath(); x.moveTo(w / 2 + side * 130, h * 0.66); x.lineTo(w / 2 + side * 520, h * 0.28); x.stroke();
    }
    x.fillStyle = '#1d4fb0';                               // masked supporter
    x.beginPath(); x.ellipse(w / 2, h * 0.52, 92, 112, 0, 0, TAU); x.fill();
    x.fillStyle = '#0a0f1e'; x.fillRect(w / 2 - 70, h * 0.46, 140, 26);
    x.fillStyle = YELLOW; x.fillRect(w * 0.14, h * 0.08, w * 0.72, h * 0.25);
    x.fillStyle = NAVY; x.font = FONT(112); x.fillText('WE ARE BACK', w / 2, h * 0.215, w * 0.66);
    x.font = FONT(188); x.lineWidth = 18; x.strokeStyle = NAVY;
    x.strokeText('MANJAPPADA', w / 2, h * 0.82, w * 0.92);
    x.fillStyle = YELLOW; x.fillText('MANJAPPADA', w / 2, h * 0.82, w * 0.92);
  });
  sheet({ from: -0.085, to: 0.085, radius: STAD.tiers[2].A0 - 0.6, bottom: 17.9, top: 27.4, texture });
}

/* yellow cloths tied to the front fence, and umbrellas in the back rows */
function northDetails() {
  const cloth = art(512, 160, (x, w, h) => {
    x.fillStyle = YELLOW; x.fillRect(0, 0, w, h);
    x.fillStyle = NAVY; x.font = FONT(74); x.fillText('MANJAPPADA', w / 2, h / 2 + 4, w * 0.8);
  });
  for (const at of [0.86, 0.93, 1.0, 1.07, 1.14]) {
    sheet({ from: at - 0.011, to: at + 0.011, radius: STAD.A_in - 0.22, bottom: 0.7, top: 2.05, texture: cloth, covers: false });
  }
  // umbrellas in the back rows
  const top = STAD.tiers[2];
  const shades = [0xc4372b, 0x1f8a55, 0xd1457f, 0x2455a8, 0xe9e6df];
  const umbrellas = shades.map(() => []);
  for (let i = 0; i < 70; i++) {
    const t = (0.78 + rand() * 0.44) * Math.PI, row = 8 + Math.floor(rand() * 4);
    const A = top.A0 + (row + 0.5) * top.depth;
    const [x, z] = ovalPoint(t, A, A - STAD.off);
    umbrellas[i % shades.length].push(
      new THREE.ConeGeometry(0.7, 0.34, 8, 1, true).translate(x, top.y0 + row * top.rise + 1.9, z));
  }
  umbrellas.forEach((list, i) => group.add(
    new THREE.Mesh(mergeGeoms(list), surface({ color: shades[i], side: THREE.DoubleSide }))));
}

export function setTifos(on) {
  if (on && !group) {
    group = new THREE.Group();
    elephantBanners();
    heldBanners();
    giantBanner();
    northDetails();
    world.add(group);
  }
  if (group) group.visible = on;
}

/* lower any banner that would be hung right in front of the chosen seat */
export function clearTifosFor(seatIndex) {
  const s = seatIndex >= 0 ? SEATS[seatIndex] : null;
  for (const p of pieces) {
    let blocked = false;
    if (s) {
      const t = s.t / Math.PI;
      const offset = Math.abs(((t - (p.from + p.to) / 2 + 3) % 2) - 1);
      blocked = offset < (p.to - p.from) / 2 + 0.03 && s.A > p.radius - 1.2;
    }
    p.object.visible = !blocked;
  }
}
