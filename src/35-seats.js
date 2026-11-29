import * as THREE from 'three';
import { camera, scene, TAU } from './00-core.js';
import { PICK, SEATS, STAD } from './10-stadium.js';
import { ZONES } from './zones.js';

/* =========================================================================
   SEATS — stands, row and seat numbers, picking and the 3D marker.
   Row and seat numbers come from the generated model, not from the real
   stadium. Replace this file's data when real counts are available.
   ========================================================================= */

export { ZONES };

const EYE_HEIGHT = 1.2;    // seated eye level above the row floor, metres
const PITCH_Y = 0.12;

const zoneById = new Map();
const ringRows = [];       // tier -> row -> every seat in that row all round the bowl
const places = [];         // seat index -> { zone, tier, row, num }

export const zone = (id) => zoneById.get(id);

export function buildSeatCatalog() {
  SEATS.forEach((s, index) => ((ringRows[s.tier] ||= [])[s.row - 1] ||= []).push(index));
  for (const tier of ringRows) for (const row of tier) row.sort((p, q) => SEATS[p].t - SEATS[q].t);

  for (const z of ZONES) {
    const from = z.from * Math.PI;
    const span = ((z.to - z.from + 2) % 2) * Math.PI;
    z.rows = {};
    for (const tier of z.tiers) {
      const rows = [];
      SEATS.forEach((s, index) => {
        if (s.tier !== tier) return;
        const along = (s.t - from + TAU) % TAU;
        if (along >= span) return;
        if (z.only && (s.row < z.only[0] || s.row > z.only[1])) return;
        // a zone that starts further back counts its own rows from 1
        (rows[s.row - (z.only ? z.only[0] : 1)] ||= []).push({ index, along });
      });
      z.rows[tier] = rows.map((row, r) => row
        .sort((p, q) => p.along - q.along)
        .map((p, n) => { places[p.index] = { zone: z, tier, row: r + 1, num: n + 1 }; return p.index; }));
    }
    zoneById.set(z.id, z);
  }
}

const clampInt = (v, max) => Math.min(max, Math.max(1, Math.round(v)));

/* a seat by stand, level, row and number; out-of-range numbers are pulled back in */
export function getSeat(zoneId, tier, row, num) {
  const z = zoneById.get(zoneId);
  const t = z.tiers.includes(tier) ? tier : z.tiers[0];
  const r = clampInt(row, z.rows[t].length);
  const n = clampInt(num, z.rows[t][r - 1].length);
  return describe(z.rows[t][r - 1][n - 1]);
}

export function describe(index) {
  const s = SEATS[index];
  const { zone: z, tier, row, num } = places[index];
  const eye = new THREE.Vector3(s.x, s.y + EYE_HEIGHT, s.z);
  return {
    index, zone: z, tier, row, num, eye,
    level: STAD.tiers[tier].level,
    rowCount: z.rows[tier].length,
    seatCount: z.rows[tier][row - 1].length,
    distance: eye.distanceTo(new THREE.Vector3(0, PITCH_Y, 0)),
    height: eye.y - PITCH_Y,
    covered: s.A >= STAD.roofInA,
    angle: Math.atan2(s.z, s.x)
  };
}

/* ------------------------------ moving ------------------------------ */
/* The seat next to this one, or -1.
   left: +1 one seat to the viewer's left, -1 to the right (carries on across
         aisles and into the next stand).
   back: +1 one row further from the pitch, -1 one row nearer (carries on into
         the level above or below). */
export function neighbour(index, left, back) {
  const s = SEATS[index];
  if (left) {
    const row = ringRows[s.tier][s.row - 1];
    // seat angles grow towards the left of someone facing the pitch
    return row[(row.indexOf(index) + left + row.length) % row.length];
  }
  let tier = s.tier, r = s.row - 1 + back;
  if (r >= ringRows[tier].length) { tier++; r = 0; }
  else if (r < 0) { tier--; r = tier >= 0 ? ringRows[tier].length - 1 : 0; }
  if (!ringRows[tier]) return -1;
  // the seat in that row at the nearest angle round the bowl
  let best = -1, bestGap = Infinity;
  for (const i of ringRows[tier][r]) {
    const gap = Math.abs(((SEATS[i].t - s.t + 3 * Math.PI) % TAU) - Math.PI);
    if (gap < bestGap) { bestGap = gap; best = i; }
  }
  return best;
}

/* ------------------------------- picking ------------------------------- */
const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();

/* seat index under a screen position, or -1 */
export function pickSeat(clientX, clientY) {
  pointer.set(clientX / innerWidth * 2 - 1, -(clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(pointer, camera);
  // test the stand surfaces (much quicker than testing every seat), then take
  // the seat nearest to where the ray lands; roof and walls block the click
  const hit = ray.intersectObjects(PICK.blockers, false)[0];
  if (!hit) return -1;
  let best = -1, bestD = 1.3 * 1.3;
  for (let i = 0; i < SEATS.length; i++) {
    const s = SEATS[i];
    const d = (s.x - hit.point.x) ** 2 + (s.y + 0.4 - hit.point.y) ** 2 + (s.z - hit.point.z) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return places[best] ? best : -1;
}

/* ------------------------------- marker ------------------------------- */
function makeMarker(color, scale) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false, depthTest: false, transparent: true });
  const pin = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, 16).rotateX(Math.PI).translate(0, 1.9, 0), mat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.09, 8, 24).rotateX(Math.PI / 2).translate(0, 0.6, 0), mat);
  pin.renderOrder = ring.renderOrder = 20;
  g.add(pin, ring);
  g.userData.scale = scale;
  g.visible = false;
  scene.add(g);
  return g;
}

let selected = null, hovered = null;
export function buildMarkers() {
  selected = makeMarker(0xffd100, 1);
  hovered = makeMarker(0xffffff, 0.75);
}
function place(marker, index) {
  if (!marker) return;
  marker.visible = index >= 0;
  if (index >= 0) marker.position.set(SEATS[index].x, SEATS[index].y, SEATS[index].z);
}
export const markSeat = (index) => place(selected, index);
export const markHover = (index) => place(hovered, index);

/* keep the markers readable from far away */
export function updateMarkers(t) {
  for (const m of [selected, hovered]) {
    if (!m) continue;
    const k = Math.min(6, Math.max(1, camera.position.distanceTo(m.position) / 45)) * m.userData.scale;
    m.scale.setScalar(k * (1 + Math.sin(t * 4) * 0.04));
  }
}
