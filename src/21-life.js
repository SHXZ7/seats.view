import * as THREE from 'three';
import { LOW_POWER, S, SITE, TAU, camera, mergeGeoms, ovalPoint, rand, renderer, surface } from './00-core.js';
import { STAD } from './10-stadium.js';
import { detail, mapGroup, mixerObjects } from './20-surroundings.js';
import { GEO } from './geo.js';

/* =========================================================================
   STREET LIFE — trees and coconut palms, parked and moving vehicles, stalls
   and people. Roads and buildings are mapped; where each tree, vehicle and
   person stands is invented to match the look of the neighbourhood.
   ========================================================================= */

const UP = new THREE.Vector3(0, 1, 0);
const choose = (list) => list[Math.floor(rand() * list.length)];
const scale = LOW_POWER ? 0.5 : 1;
const dummy = new THREE.Object3D();
const tint = new THREE.Color();

/* the stadium turns the map; these go between the two sets of coordinates */
function toMap(x, z) {
  const v = new THREE.Vector3(x, 0, z).applyAxisAngle(UP, -SITE.rot);
  return [v.x + SITE.x, v.z + SITE.z];
}
function toStadium(x, z) {
  const v = new THREE.Vector3(x - SITE.x, 0, z - SITE.z).applyAxisAngle(UP, SITE.rot);
  return [v.x, v.z];
}
/* how far outside the stadium wall a map point is, roughly, in metres */
function outsideWall(x, z) {
  const [sx, sz] = toStadium(x, z);
  const A = STAD.facadeA, B = A - STAD.off;
  const k = Math.pow(Math.pow(Math.abs(sx) / A, 2.15) + Math.pow(Math.abs(sz) / B, 2.15), 1 / 2.15);
  return (k - 1) * Math.hypot(sx, sz) / (k || 1);
}

/* ------------------------ where nothing may be planted ------------------------ */
const CELL = 3, REACH = 1200, SIDE = Math.ceil(REACH * 2 / CELL);
let taken = null;
const cellOf = (v) => Math.floor((v + REACH) / CELL);
function mark(x, z, radius) {
  const r = Math.ceil(radius / CELL), cx = cellOf(x), cz = cellOf(z);
  for (let i = cx - r; i <= cx + r; i++) for (let j = cz - r; j <= cz + r; j++) {
    if (i >= 0 && j >= 0 && i < SIDE && j < SIDE) taken[j * SIDE + i] = 1;
  }
}
const isFree = (x, z) => {
  const i = cellOf(x), j = cellOf(z);
  return i >= 0 && j >= 0 && i < SIDE && j < SIDE && !taken[j * SIDE + i];
};
function inside(x, z, p) {
  let hit = false;
  for (let i = 0, j = p.length / 2 - 1; i < p.length / 2; j = i++) {
    const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
function markPolygon(p, margin) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]);
    z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]);
  }
  if (x1 < -REACH || x0 > REACH || z1 < -REACH || z0 > REACH) return;
  for (let x = x0; x <= x1 + CELL; x += CELL) for (let z = z0; z <= z1 + CELL; z += CELL) {
    if (inside(x, z, p)) mark(x, z, margin);
  }
  for (let i = 0; i < p.length; i += 2) mark(p[i], p[i + 1], margin);
}
function markLine(p, half) {
  for (let i = 0; i < p.length / 2 - 1; i++) {
    const x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[i * 2 + 2], z2 = p[i * 2 + 3];
    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / CELL));
    for (let s = 0; s <= steps; s++) mark(x1 + (x2 - x1) * s / steps, z1 + (z2 - z1) * s / steps, half);
  }
}
function survey() {
  taken = new Uint8Array(SIDE * SIDE);
  for (const r of GEO.roads) markLine(r.p, r.w / 2 + 1);
  for (const b of GEO.buildings) markPolygon(b.p, 1.5);
  for (const w of GEO.water) { if (w.k === 1) markPolygon(w.p, 1); else markLine(w.p, 7); }
  if (GEO.metro) markLine(GEO.metro.flat(), 6);
  if (GEO.plot) markPolygon(GEO.plot.map((v) => v * 1.18), 1);   // the paved forecourt
}

/* ------------------------------- instancing ------------------------------- */
/* one mesh per slice of the compass, so slices behind the viewer are skipped */
function scatter(items, geometry, material, place, slices = 8) {
  const groups = Array.from({ length: slices }, () => []);
  for (const item of items) {
    const a = (Math.atan2(item.z - SITE.z, item.x - SITE.x) + Math.PI) / TAU;
    groups[Math.min(slices - 1, Math.floor(a * slices))].push(item);
  }
  for (const list of groups) {
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((item, i) => {
      const colour = place(dummy, item);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (colour !== undefined) mesh.setColorAt(i, tint.setHex(colour));
    });
    mesh.computeBoundingSphere();
    detail.add(mesh);
  }
}

/* -------------------------------- greenery -------------------------------- */
const LEAVES = [0x245a1f, 0x2f6a27, 0x1c481a, 0x3b7229, 0x507f2e, 0x20552c, 0x2e6120];
const BLOSSOM = [0xd24a2a, 0xe0a92c];          // flowering trees, here and there

/* a lumpy crown made of two rough balls */
function crownGeometry() {
  const lumps = [[0, 0, 0, 1], [0.62, 0.3, 0.28, 0.66]];
  return mergeGeoms(lumps.map(([x, y, z, s]) => {
    const ball = new THREE.IcosahedronGeometry(s, 0);
    // light each ball as if it were round, so the leaves look soft
    const at = ball.attributes.position, normal = ball.attributes.normal, v = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i).normalize();
      normal.setXYZ(i, v.x, v.y * 0.8 + 0.2, v.z);
    }
    return ball.translate(x, y, z);
  }));
}
/* eight drooping fronds joined into one crown */
function palmCrownGeometry() {
  const fronds = [];
  for (let f = 0; f < 8; f++) {
    const g = new THREE.PlaneGeometry(1.15, 4.6, 1, 4).translate(0, 2.3, 0);
    const p = g.attributes.position;
    const droop = 2.1 + (f % 3) * 0.55;
    for (let i = 0; i < p.count; i++) {
      const k = p.getY(i) / 4.6;
      p.setXYZ(i, p.getX(i) * (1 - k * 0.85), k * 2.2 - k * k * droop, k * 4.3);
    }
    g.rotateY(f / 8 * TAU + (f % 2) * 0.2);
    g.computeVertexNormals();
    fronds.push(g);
  }
  return mergeGeoms(fronds);
}

export function buildGreenery() {
  survey();
  const trees = [], palms = [];
  /* try random spots in a ring around the ground until enough are free */
  const sow = (list, count, from, to, make) => {
    for (let tries = 0, got = 0; got < count && tries < count * 6; tries++) {
      const a = rand() * TAU, r = Math.sqrt(from * from + rand() * (to * to - from * from));
      const x = SITE.x + Math.cos(a) * r, z = SITE.z + Math.sin(a) * r;
      if (!isFree(x, z) || outsideWall(x, z) < 34) continue;
      list.push({ x, z, ...make() });
      got++;
    }
  };
  const tree = (small, big) => () => ({ s: small + rand() * (big - small), spin: rand() * TAU, colour: rand() < 0.022 ? choose(BLOSSOM) : choose(LEAVES) });
  const palm = () => ({ h: 7 + rand() * 7, s: 0.75 + rand() * 0.45, spin: rand() * TAU, lean: (rand() - 0.5) * 0.14, colour: choose([0x286a25, 0x397a28, 0x4a8530]) });

  sow(trees, 3600 * scale, 150, 480, tree(2.4, 5.4));
  sow(trees, 3200 * scale, 480, 1150, tree(4, 8));
  sow(palms, 900 * scale, 150, 600, palm);
  sow(palms, 300 * scale, 600, 950, palm);

  // an avenue of palms and shade trees just outside the walls
  for (let i = 0; i < 72; i++) {
    const A = STAD.facadeA + 17 + rand() * 5;
    const [x, z] = toMap(...ovalPoint(i / 72 * TAU, A, A - STAD.off));
    palms.push({ x, z, ...palm() });
  }
  for (let i = 0; i < 60; i++) {
    const A = STAD.facadeA + 39 + rand() * 12;
    const [x, z] = toMap(...ovalPoint(rand() * TAU, A, A - STAD.off));
    if (isFree(x, z)) trees.push({ x, z, ...tree(2, 4)() });
  }

  const leaf = surface({});
  scatter(trees, crownGeometry(), leaf, (d, t) => {
    d.position.set(t.x, t.s * 0.82, t.z);
    d.rotation.set(0, t.spin, 0);
    d.scale.set(t.s, t.s * 0.82, t.s);
    return t.colour;
  });
  const trunk = surface({ color: 0x8a6c48 });
  scatter(palms, new THREE.CylinderGeometry(0.22, 0.42, 1, 5).translate(0, 0.5, 0), trunk, (d, p) => {
    d.position.set(p.x, 0, p.z);
    d.rotation.set(p.lean, p.spin, p.lean * 0.6);
    d.scale.set(p.s, p.h, p.s);
  });
  scatter(palms, palmCrownGeometry(), surface({ side: THREE.DoubleSide }), (d, p) => {
    // sit the crown on the tip of the leaning trunk
    d.rotation.set(p.lean, p.spin, p.lean * 0.6);
    const tip = new THREE.Vector3(0, p.h, 0).applyEuler(d.rotation);
    d.position.set(p.x + tip.x, tip.y - 0.1, p.z + tip.z);
    d.scale.setScalar(p.s);
    return p.colour;
  });
}

/* -------------------------------- vehicles -------------------------------- */
const box = (w, h, l, x, y, z) => new THREE.BoxGeometry(w, h, l).translate(x, y, z);
const wheels = (halfWidth, ends, r) => mergeGeoms(ends.flatMap((z) => [-halfWidth, halfWidth]
  .map((x) => new THREE.CylinderGeometry(r, r, 0.28, 8).rotateZ(Math.PI / 2).translate(x, r, z))));

/* each kind: parts that take the vehicle's colour and parts with their own */
const KINDS = {
  car: {
    colours: [0xf4f4f1, 0xf4f4f1, 0xc9ced3, 0xc0392b, 0x1f5fae, 0x23262b, 0xe8b71f, 0x7f8b97, 0x2f8f6b],
    parts: () => [
      { geo: mergeGeoms([box(1.8, 0.7, 4.1, 0, 0.72, 0), box(1.62, 0.2, 1.9, 0, 1.68, -0.15)]) },
      { geo: box(1.64, 0.52, 2.1, 0, 1.33, -0.15), colour: 0x24323c },
      { geo: wheels(0.86, [-1.35, 1.35], 0.36), colour: 0x141414 }
    ]
  },
  auto: {   // the black and yellow autorickshaw
    colours: [0xf5c400],
    parts: () => [
      { geo: mergeGeoms([box(1.35, 0.24, 1.9, 0, 1.78, -0.25), box(1.3, 0.34, 0.12, 0, 1.45, -1.15), box(0.9, 0.5, 0.55, 0, 0.92, 0.95)]) },
      { geo: mergeGeoms([box(1.35, 0.7, 1.9, 0, 0.72, -0.25), box(0.1, 0.62, 0.1, -0.5, 1.4, 0.7), box(0.1, 0.62, 0.1, 0.5, 1.4, 0.7)]), colour: 0x17181a },
      { geo: mergeGeoms([wheels(0.66, [-0.8], 0.27), new THREE.CylinderGeometry(0.27, 0.27, 0.2, 8).rotateZ(Math.PI / 2).translate(0, 0.27, 1.1)]), colour: 0x0d0d0d }
    ]
  },
  bus: {
    colours: [0xc4262b, 0xc4262b, 0x1b5db3, 0x1d8f4e, 0xe58a1c],
    parts: () => [
      { geo: mergeGeoms([box(2.5, 1.35, 10.5, 0, 1.18, 0), box(2.5, 0.35, 10.5, 0, 3.02, 0)]) },
      { geo: box(2.42, 1.0, 10.3, 0, 2.35, 0), colour: 0x2a3a46 },
      { geo: box(2.54, 0.2, 10.4, 0, 1.6, 0), colour: 0xf2efe4 },
      { geo: wheels(1.16, [-3.5, 3.5], 0.5), colour: 0x111111 }
    ]
  },
  lorry: {
    colours: [0x1f62b8, 0xd9531e, 0x1f8a5a, 0xb02b24],
    parts: () => [
      { geo: mergeGeoms([box(2.3, 1.9, 1.9, 0, 1.65, 2.5), box(2.4, 1.1, 4.6, 0, 1.45, -0.95)]) },
      { geo: mergeGeoms([box(2.32, 0.6, 0.1, 0, 2.1, 3.47), box(2.2, 0.35, 6.9, 0, 0.75, 0.1)]), colour: 0x1d252b },
      { geo: wheels(1.06, [-2.2, 2.4], 0.5), colour: 0x111111 }
    ]
  }
};
const MIX = ['car', 'car', 'car', 'car', 'car', 'auto', 'auto', 'auto', 'bus', 'lorry'];

/* one set of instanced meshes per kind, for a fixed list of vehicles */
function fleet(list, moving) {
  const out = [];
  for (const [name, kind] of Object.entries(KINDS)) {
    const mine = list.filter((v) => v.kind === name);
    if (!mine.length) continue;
    const colours = mine.map(() => choose(kind.colours));
    const meshes = kind.parts().map((part) => {
      const mesh = new THREE.InstancedMesh(part.geo, surface(part.colour === undefined ? {} : { color: part.colour }), mine.length);
      if (part.colour === undefined) colours.forEach((c, i) => mesh.setColorAt(i, tint.setHex(c)));
      if (moving) mesh.frustumCulled = false;
      detail.add(mesh);
      return mesh;
    });
    out.push({ mine, meshes });
  }
  const write = () => {
    for (const { mine, meshes } of out) {
      mine.forEach((v, i) => {
        dummy.position.set(v.x, 0.06, v.z);
        dummy.rotation.set(0, v.a, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        for (const m of meshes) m.setMatrixAt(i, dummy.matrix);
      });
      for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    }
  };
  write();
  for (const { meshes } of out) for (const m of meshes) m.computeBoundingSphere();
  return write;
}

function parkedVehicles() {
  const list = [];
  // beside the side streets
  for (const r of GEO.roads) {
    if (r.c < 2 || r.c > 3) continue;
    const p = r.p;
    let gone = 0;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[i * 2 + 2], z2 = p[i * 2 + 3];
      const l = Math.hypot(x2 - x1, z2 - z1);
      gone += l;
      if (gone < 20) continue;
      gone = 0;
      const far = Math.hypot(x2 - SITE.x, z2 - SITE.z);
      if (far < 150 || far > 650 || rand() < 0.4) continue;
      const dx = (x2 - x1) / (l || 1), dz = (z2 - z1) / (l || 1);
      const side = rand() < 0.5 ? 1 : -1;
      list.push({ kind: choose(['car', 'car', 'car', 'auto', 'auto', 'lorry']), x: x2 - dz * side * (r.w / 2 + 1.4), z: z2 + dx * side * (r.w / 2 + 1.4), a: Math.atan2(dx, dz) });
    }
  }
  // rows on the forecourt, leaving the main entrance (west, +z) clear
  const lot = (from, count, out, kinds) => {
    for (let i = 0; i < count; i++) {
      const t = from + i / count * TAU * 0.16;
      const A = STAD.facadeA + out;
      const [sx, sz] = ovalPoint(t, A, A - STAD.off);
      const [x, z] = toMap(sx, sz);
      const [cx, cz] = toMap(0, 0);
      list.push({ kind: choose(kinds), x, z, a: Math.atan2(x - cx, z - cz) + (rand() - 0.5) * 0.08 });
    }
  };
  lot(0.03 * TAU, 34, 28, ['car', 'car', 'car', 'auto']);
  lot(0.52 * TAU, 34, 28, ['car', 'car', 'car', 'car']);
  lot(0.76 * TAU, 30, 28, ['auto', 'auto', 'car']);
  lot(0.55 * TAU, 8, 37, ['bus']);
  return list;
}

/* the main roads as measured paths, for the traffic to follow */
function drivingRoutes() {
  return GEO.roads.filter((r) => r.c <= 2).map((r) => {
    const p = r.p, steps = [0];
    for (let i = 1; i < p.length / 2; i++) steps.push(steps[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]));
    const near = p.some((v, i) => i % 2 === 0 && Math.hypot(v - SITE.x, p[i + 1] - SITE.z) < 650);
    return { p, steps, length: steps[steps.length - 1], width: r.w, near };
  }).filter((r) => r.near && r.length > 60);
}

export function buildVehicles() {
  fleet(parkedVehicles(), false);

  const routes = drivingRoutes();
  const total = routes.reduce((sum, r) => sum + r.length, 0);
  const traffic = [];
  const wanted = Math.round(190 * scale);
  for (const route of routes) {
    const share = route.length / total * wanted;
    const count = Math.floor(share) + (rand() < share % 1 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const kind = choose(MIX);
      traffic.push({ kind, route, at: rand() * route.length, way: rand() < 0.5 ? 1 : -1, speed: (kind === 'bus' || kind === 'lorry' ? 6 : 8) + rand() * 4, x: 0, z: 0, a: 0 });
    }
  }
  const drive = (v) => {
    const { p, steps, length, width } = v.route;
    v.at = (v.at + length) % length;
    let i = 1;
    while (i < steps.length - 1 && steps[i] < v.at) i++;
    const span = steps[i] - steps[i - 1] || 1, f = (v.at - steps[i - 1]) / span;
    const x1 = p[i * 2 - 2], z1 = p[i * 2 - 1], x2 = p[i * 2], z2 = p[i * 2 + 1];
    const dx = (x2 - x1) / span * v.way, dz = (z2 - z1) / span * v.way;
    const lane = Math.min(width * 0.26, 3.6);        // traffic keeps left
    v.x = x1 + (x2 - x1) * f + dz * lane;
    v.z = z1 + (z2 - z1) * f - dx * lane;
    v.a = Math.atan2(dx, dz);
  };
  traffic.forEach(drive);
  const write = fleet(traffic, true);

  // head and tail lamps after dark
  const lamps = (colour) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(traffic.length * 3), 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: colour, size: 2.6, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    points.frustumCulled = false;
    detail.add(points);
    return points;
  };
  const head = lamps(0xfff3c4), tail = lamps(0xff3b2f);

  mixerObjects.push({
    update(dt) {
      if (!detail.visible) return;
      for (const v of traffic) { v.at += v.way * v.speed * dt; drive(v); }
      write();
      head.visible = tail.visible = S.night > 0.05;
      if (!head.visible) return;
      for (const [points, end] of [[head, 2.4], [tail, -2.4]]) {
        const at = points.geometry.attributes.position;
        traffic.forEach((v, i) => at.setXYZ(i, v.x + Math.sin(v.a) * end, 0.9, v.z + Math.cos(v.a) * end));
        at.needsUpdate = true;
        points.material.opacity = S.night;
      }
    }
  });
}

/* ------------------------------ stalls and people ------------------------------ */
export function buildPeople() {
  const [cx, cz] = toMap(0, 0);
  const around = (t, out) => {
    const A = STAD.facadeA + out;
    return toMap(...ovalPoint(t, A, A - STAD.off));
  };
  const atEntrance = (t) => Math.abs(t - TAU * 0.25) < 0.22;     // keep the doors clear

  // red-roofed stalls and umbrellas along the foot of the stadium
  const stalls = [];
  for (let i = 0; i < 56; i++) {
    const t = (i + 0.3) / 56 * TAU;
    if (atEntrance(t) || rand() < 0.28) continue;
    const [x, z] = around(t, 9 + rand() * 2.5);
    stalls.push({ x, z, a: Math.atan2(x - cx, z - cz), s: 0.8 + rand() * 0.5, colour: rand() < 0.72 ? 0xc42f28 : choose([0x1f67b5, 0xf2c200, 0x1f8d55, 0xf3f0e6]) });
  }
  scatter(stalls, new THREE.ConeGeometry(2.3, 1.1, 4).rotateY(Math.PI / 4).translate(0, 3, 0), surface({ flatShading: true }), (d, s) => {
    d.position.set(s.x, 0.1, s.z); d.rotation.set(0, s.a, 0); d.scale.setScalar(s.s);
    return s.colour;
  });
  scatter(stalls, mergeGeoms([box(2.6, 1, 1.4, 0, 0.55, 0), box(0.12, 2.5, 0.12, -1.35, 1.25, 1), box(0.12, 2.5, 0.12, 1.35, 1.25, 1)]), surface({ color: 0xb98a55 }), (d, s) => {
    d.position.set(s.x, 0.1, s.z); d.rotation.set(0, s.a, 0); d.scale.setScalar(s.s);
  });

  // people strolling round the forecourt, many of them in yellow
  const people = [];
  const count = Math.round(520 * scale);
  for (let i = 0; i < count; i++) {
    const t = rand() * TAU, out = 6 + Math.pow(rand(), 1.4) * 19;
    people.push({ t, out, speed: (rand() < 0.3 ? 0 : 0.5 + rand() * 0.8) * (rand() < 0.5 ? 1 : -1), size: 0.9 + rand() * 0.18, shirt: rand() < 0.46 ? 0xf5c400 : choose([0xffffff, 0x1f4fa8, 0xc0392b, 0x23262b, 0x2f9a72, 0xe58fb0, 0x7fb3d5]) });
  }
  const parts = [
    { geo: new THREE.CylinderGeometry(0.3, 0.24, 0.85, 6).translate(0, 1.2, 0), colour: (p) => p.shirt },
    { geo: new THREE.CylinderGeometry(0.2, 0.17, 0.8, 5).translate(0, 0.4, 0), colour: () => choose([0x1d2733, 0x2b3a55, 0x45403a, 0xd8d2c0]) },
    { geo: new THREE.IcosahedronGeometry(0.22, 0).translate(0, 1.85, 0), colour: () => choose([0x8a5a3c, 0xa06d4a, 0x6b4330]) }
  ].map(({ geo, colour }) => {
    const mesh = new THREE.InstancedMesh(geo, surface({}), people.length);
    people.forEach((p, i) => mesh.setColorAt(i, tint.setHex(colour(p))));
    mesh.frustumCulled = false;
    detail.add(mesh);
    return mesh;
  });
  const walk = (dt) => {
    people.forEach((p, i) => {
      const A = STAD.facadeA + p.out;
      p.t = (p.t + p.speed * dt / A + TAU) % TAU;
      const [x, z] = around(p.t, p.out);
      dummy.position.set(x, 0.1, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(p.size);
      dummy.updateMatrix();
      for (const m of parts) m.setMatrixAt(i, dummy.matrix);
    });
    for (const m of parts) m.instanceMatrix.needsUpdate = true;
  };
  walk(0);

  /* hide everything outside while the viewer is inside the bowl, where the
     walls and roof cover it */
  let tick = 0, waiting = 0;
  mapGroup.updateMatrixWorld(true);
  mixerObjects.push({
    update(dt) {
      const A = STAD.roofOutA, B = A - STAD.off;
      const { x, y, z } = camera.position;
      const within = y < STAD.roofInY && Math.pow(Math.abs(x) / A, 2.15) + Math.pow(Math.abs(z) / B, 2.15) < 0.92;
      if (detail.visible === within) {
        detail.visible = !within;
        renderer.shadowMap.needsUpdate = true;
      }
      // people move a few times a second, which is plenty at this distance
      waiting += dt;
      if (detail.visible && ++tick % 4 === 0) { walk(waiting); waiting = 0; }
    }
  });
}
