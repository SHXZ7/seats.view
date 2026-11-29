import * as THREE from 'three';
import { EMISSIVE_NIGHT, LOW_POWER, MATS, SITE, TAU, canvasTex, glowTex, lerp, makeCanvas, mergeGeoms, rand, world as scenery, surface } from './00-core.js';
import { GEO } from './geo.js';

/* everything mapped from OpenStreetMap, turned and shifted to fit the stadium */
const world = new THREE.Group();
world.rotation.y = SITE.rot;
world.position.set(-SITE.x, 0, -SITE.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), SITE.rot);
scenery.add(world);

/* buildings, trees, traffic and people. They cannot be seen from inside the
   bowl, so 21-life.js hides this group there to keep seat views quick. */
export const detail = new THREE.Group();
world.add(detail);
export const mapGroup = world;

/* =========================================================================
   REAL KALOOR — built from OpenStreetMap geometry of the stadium's streets
   (roads, buildings, canal, metro line, stations and land use)
   ========================================================================= */

export const nightGlow = [];
export const mixerObjects = [];

/* --------------------------------- ground --------------------------------- */
function groundTexture() {
  const [c, x] = makeCanvas(512, 512);
  x.fillStyle = '#4c6f33'; x.fillRect(0, 0, 512, 512);
  const patch = (n, colour, alpha, size) => {
    for (let i = 0; i < n; i++) {
      x.fillStyle = `rgba(${colour[0] + rand() * 26},${colour[1] + rand() * 26},${colour[2] + rand() * 14},${alpha[0] + rand() * alpha[1]})`;
      x.beginPath();
      x.ellipse(rand() * 512, rand() * 512, size[0] + rand() * size[1], size[0] * 0.6 + rand() * size[1] * 0.6, rand() * TAU, 0, TAU);
      x.fill();
    }
  };
  patch(900, [52, 104, 34], [0.1, 0.24], [6, 38]);     // darker growth
  patch(500, [120, 150, 58], [0.06, 0.18], [4, 28]);   // dry grass
  patch(240, [160, 100, 62], [0.1, 0.28], [5, 30]);    // red laterite soil
  patch(120, [168, 156, 130], [0.06, 0.16], [4, 20]);  // yards and sand
  return canvasTex(c, { repeat: [1, 1] });
}

export function buildGround() {
  const gt = groundTexture();
  gt.repeat.set(90, 90);
  const g = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000),
    surface({ map: gt, roughness: 1, metalness: 0 }));
  g.rotation.x = -Math.PI / 2;
  g.position.y = -0.03;
  g.receiveShadow = true;
  world.add(g);
}

/* ------------------------------ polygon fills ------------------------------ */
function fillPolygons(list, colorFor, y, opts) {
  const pos = [], idx = [], col = [];
  const c = new THREE.Color();
  let base = 0;
  for (const item of list) {
    const p = item.p;
    if (!p || p.length < 6) continue;
    const n = p.length / 2;
    // fan triangulation from centroid (OSM footprints are mostly convex enough)
    let cx = 0, cz = 0;
    for (let i = 0; i < n; i++) { cx += p[i * 2]; cz += p[i * 2 + 1]; }
    cx /= n; cz /= n;
    pos.push(cx, y, cz);
    c.set(colorFor(item));
    col.push(c.r, c.g, c.b);
    for (let i = 0; i < n; i++) {
      pos.push(p[i * 2], y, p[i * 2 + 1]);
      col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < n; i++) {
      idx.push(base, base + 1 + i, base + 1 + ((i + 1) % n));
    }
    base += n + 1;
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, surface({
    vertexColors: true, roughness: 0.95, metalness: 0.0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  }));
  m.receiveShadow = true;
  world.add(m);
  return m;
}

export function buildLand() {
  const lands = GEO.land.map(l => ({ ...l, p: l.p }));
  fillPolygons(lands, (l) => {
    switch (l.t) {
      case 'retail': return 0xa8987f;
      case 'commercial': return 0xa39c8c;
      case 'industrial': return 0x8f8a74;
      case 'cemetery': return 0x5f8248;
      default: return 0x55743c;
    }
  }, 0.02);
  fillPolygons(GEO.green.map(g => ({ ...g, p: g.p })), (g) => (g.t === 0 ? 0x3f8f30 : 0x55a23a), 0.06);
}

export function buildWater() {
  const polys = GEO.water.filter(w => w.k === 1);
  fillPolygons(polys, () => 0x2f7480, 0.05);
  // canals as ribbons
  const pos = [], idx = [], uv = [];
  let base = 0;
  for (const w of GEO.water.filter(w => w.k === 0)) {
    const p = w.p;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[i * 2 + 2], z2 = p[i * 2 + 3];
      const dx = x2 - x1, dz = z2 - z1;
      const l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l * 5, nz = dx / l * 5;
      pos.push(x1 + nx, 0.04, z1 + nz, x2 + nx, 0.04, z2 + nz,
        x2 - nx, 0.04, z2 - nz, x1 - nx, 0.04, z1 - nz);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      base += 4;
    }
  }
  if (idx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const mat = surface({
      color: 0x34808c, roughness: 0.22, metalness: 0.35,
      transparent: true, opacity: 0.94
    });
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    world.add(m);
  }
}

/* ---------------------------------- roads --------------------------------- */
const ROAD_COL = [0x2c2e33, 0x313339, 0x393b41, 0x46484d, 0x55565a, 0x8d7660];

/* paved footpaths showing either side of the main roads */
function buildFootpaths() {
  const pos = [], idx = [];
  let base = 0;
  for (const road of GEO.roads) {
    if (road.c > 2) continue;
    const p = road.p, hw = road.w * 0.5 + 2.4;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[i * 2 + 2], z2 = p[i * 2 + 3];
      const l = Math.hypot(x2 - x1, z2 - z1);
      if (l < 0.01) continue;
      const nx = -(z2 - z1) / l * hw, nz = (x2 - x1) / l * hw;
      pos.push(x1 + nx, 0.045, z1 + nz, x2 + nx, 0.045, z2 + nz, x2 - nx, 0.045, z2 - nz, x1 - nx, 0.045, z1 - nz);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      base += 4;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, surface({
    color: 0xb7a58c, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5
  }));
  m.receiveShadow = true;
  world.add(m);
}

export function buildRoads() {
  buildFootpaths();
  const byClass = {};
  for (const r of GEO.roads) (byClass[r.c] ||= []).push(r);

  for (const cls of Object.keys(byClass)) {
    const pos = [], uv = [], idx = [];
    let base = 0;
    for (const road of byClass[cls]) {
      const p = road.p;
      const hw = road.w * 0.5;
      for (let i = 0; i < p.length / 2 - 1; i++) {
        const x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[i * 2 + 2], z2 = p[i * 2 + 3];
        const dx = x2 - x1, dz = z2 - z1;
        const l = Math.hypot(dx, dz);
        if (l < 0.01) continue;
        const nx = -dz / l * hw, nz = dx / l * hw;
        pos.push(
          x1 + nx, 0.05, z1 + nz,
          x2 + nx, 0.05, z2 + nz,
          x2 - nx, 0.05, z2 - nz,
          x1 - nx, 0.05, z1 - nz
        );
        uv.push(0, 0, 0, l / 8, 1, l / 8, 1, 0);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        base += 4;
      }
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, surface({
      color: ROAD_COL[cls] || 0x54585d, roughness: 0.78, metalness: 0.05,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    }));
    m.receiveShadow = true;
    world.add(m);
  }

  // lane markings on the arterial roads
  const pos = [], idx = [];
  let base = 0;
  for (const r of GEO.roads) {
    if (r.c > 2) continue;
    const p = r.p;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[i * 2 + 2], z2 = p[i * 2 + 3];
      const dx = x2 - x1, dz = z2 - z1;
      const l = Math.hypot(dx, dz);
      if (l < 3) continue;
      const ux = dx / l, uz = dz / l;
      const dash = Math.min(2.6, l * 0.4);
      const xm = x1 + ux * l * 0.5, zm = z1 + uz * l * 0.5;
      const ax = xm - ux * dash, az = zm - uz * dash;
      const bx = xm + ux * dash, bz = zm + uz * dash;
      const nx = -uz * 0.16, nz = ux * 0.16;
      pos.push(ax + nx, 0.075, az + nz, bx + nx, 0.075, bz + nz,
        bx - nx, 0.075, bz - nz, ax - nx, 0.075, az - nz);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      base += 4;
    }
  }
  if (idx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color: 0xf4d35e, transparent: true, opacity: 0.85,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
    }));
    world.add(m);
  }
}

/* -------------------------------- buildings -------------------------------- */
/* Footprints and heights come from the map. Colours and roofs are chosen to
   look like the neighbourhood: small houses with tiled roofs, painted blocks
   with water tanks, and glass fronts on the tall ones. */
function windowTile() {
  const [c, x] = makeCanvas(128, 128);
  x.fillStyle = '#f6f3ec'; x.fillRect(0, 0, 128, 128);
  for (const wx of [18, 74]) {
    x.fillStyle = '#7d6a55'; x.fillRect(wx - 3, 31, 42, 50);     // frame
    x.fillStyle = '#33505e'; x.fillRect(wx, 34, 36, 44);
    x.fillStyle = 'rgba(190,225,240,.45)'; x.fillRect(wx, 34, 16, 44);
    x.fillStyle = '#7d6a55'; x.fillRect(wx + 17, 34, 3, 44);
    x.fillStyle = 'rgba(90,80,66,.5)'; x.fillRect(wx - 8, 24, 52, 6);   // sunshade
  }
  x.fillStyle = 'rgba(120,105,85,.45)'; x.fillRect(0, 108, 128, 8);     // floor slab
  x.fillStyle = 'rgba(255,255,255,.6)'; x.fillRect(0, 101, 128, 5);
  return canvasTex(c, { repeat: [1, 1] });
}
function glassTile() {
  const [c, x] = makeCanvas(128, 128);
  const g = x.createLinearGradient(0, 0, 128, 128);
  g.addColorStop(0, '#e9f8ff'); g.addColorStop(0.5, '#8fb9cc'); g.addColorStop(1, '#c4e3ee');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#eef2f2';
  for (let i = 0; i <= 4; i++) x.fillRect(i * 32 - 1, 0, 3, 128);
  x.fillRect(0, 0, 128, 10); x.fillRect(0, 64, 128, 3);
  return canvasTex(c, { repeat: [1, 1] });
}

const WALLS = [0xece8de, 0xece8de, 0xece8de, 0xe6d9ba, 0xe6d9ba, 0xe3bd9c, 0xb3cbd8, 0xc0d6b8, 0xdbb766, 0xd8aca8, 0xcdc9be, 0xc5856a, 0x95bdb6];
const TILES = [0x9c452c, 0x883624, 0xa85634, 0x943f2b, 0x783426, 0x676b70, 0x386381, 0x436c4d];
const FLATS = [0xbdb8ac, 0xd9d6ca, 0xa8604a, 0x9d9a92, 0xc9bda4];
const GLASS = [0x7fc4d4, 0x69a9c9, 0x9ed0c4, 0xb4cfe0];
const SIGNS = [0xd92e2e, 0x1f5fc4, 0xf2c200, 0x1e9a58, 0xf57c1f, 0xffffff, 0x7b2d8e, 0x12a4b8];
const choose = (list) => list[Math.floor(rand() * list.length)];

function batch() { return { pos: [], uv: [], col: [] }; }
function addTri(b, points, c, uvs) {
  for (let i = 0; i < 3; i++) {
    b.pos.push(...points[i]);
    b.col.push(c.r, c.g, c.b);
    b.uv.push(...(uvs ? uvs[i] : [0, 0]));
  }
}
function addQuad(b, a, p2, p3, p4, c, u = 1, v = 1) {
  addTri(b, [a, p2, p3], c, [[0, 0], [u, 0], [u, v]]);
  addTri(b, [a, p3, p4], c, [[0, 0], [u, v], [0, v]]);
}
function batchMesh(b, material) {
  if (!b.pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.castShadow = true;
  m.receiveShadow = true;
  detail.add(m);
  return m;
}

/* map squares within reach of a main road, where ground floors carry shop signs */
function mainRoadSquares() {
  const near = new Set();
  for (const r of GEO.roads) {
    if (r.c > 2) continue;
    const p = r.p;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[i * 2 + 2], z2 = p[i * 2 + 3];
      const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 20));
      for (let s = 0; s <= steps; s++) {
        const gx = Math.round((x1 + (x2 - x1) * s / steps) / 30), gz = Math.round((z1 + (z2 - z1) * s / steps) / 30);
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) near.add(`${gx + dx},${gz + dz}`);
      }
    }
  }
  return near;
}

export function buildBuildings() {
  const walls = batch(), glass = batch(), pitched = batch(), flat = batch(), signs = batch();
  const tanks = [];
  const shopStreets = mainRoadSquares();
  const col = new THREE.Color(), roofCol = new THREE.Color(), signCol = new THREE.Color();

  for (const b of GEO.buildings) {
    const p = b.p;
    const n = p.length / 2;
    if (n < 3) continue;
    const h = b.h;
    let cx = 0, cz = 0, twice = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      cx += p[i * 2]; cz += p[i * 2 + 1];
      twice += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
    }
    cx /= n; cz /= n;
    const area = Math.abs(twice) / 2, turn = Math.sign(twice) || 1;
    const tall = h >= 17;
    const house = !tall && h <= 10 && area < 420 && n <= 8;

    const isGlass = tall && rand() < 0.7;
    col.setHex(isGlass ? choose(GLASS) : choose(WALLS)).multiplyScalar(0.9 + rand() * 0.18);
    const shops = shopStreets.has(`${Math.round(cx / 30)},${Math.round(cz / 30)}`);

    // walls
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[j * 2], z2 = p[j * 2 + 1];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.2) continue;
      addQuad(isGlass ? glass : walls, [x1, 0.02, z1], [x2, 0.02, z2], [x2, h, z2], [x1, h, z1], col, len / 6, h / 3.3);
      if (shops && len > 5 && rand() < 0.75) {
        const ox = (z2 - z1) / len * 0.18 * turn, oz = -(x2 - x1) / len * 0.18 * turn;
        const ax = x1 + (x2 - x1) * 0.08 + ox, az = z1 + (z2 - z1) * 0.08 + oz;
        const bx = x1 + (x2 - x1) * 0.92 + ox, bz = z1 + (z2 - z1) * 0.92 + oz;
        signCol.setHex(choose(SIGNS));
        addQuad(signs, [ax, 2.5, az], [bx, 2.5, bz], [bx, 3.7, bz], [ax, 3.7, az], signCol);
      }
    }

    const corner = (i, y, grow = 1) => [cx + (p[(i % n) * 2] - cx) * grow, y, cz + (p[(i % n) * 2 + 1] - cz) * grow];
    if (house) {
      // tiled roof with eaves that overhang the walls
      roofCol.setHex(choose(TILES)).multiplyScalar(0.88 + rand() * 0.22);
      const rise = 1.5 + Math.min(2.2, Math.sqrt(area) * 0.12) + rand() * 0.5;
      const grow = 1 + 1.1 / Math.max(4, Math.sqrt(area));
      if (n === 4) {
        // a ridge along the longer side
        const len = (i) => Math.hypot(p[((i + 1) % 4) * 2] - p[i * 2], p[((i + 1) % 4) * 2 + 1] - p[i * 2 + 1]);
        const s = len(0) >= len(1) ? 0 : 1;
        const [a, c2, d, e] = [0, 1, 2, 3].map((k) => corner(s + k, h, grow));
        const end = (u, v) => [cx + ((u[0] + v[0]) / 2 - cx) * 0.62, h + rise, cz + ((u[2] + v[2]) / 2 - cz) * 0.62];
        const r1 = end(c2, d), r2 = end(e, a);
        addQuad(pitched, a, c2, r1, r2, roofCol);
        addTri(pitched, [c2, d, r1], roofCol);
        addQuad(pitched, d, e, r2, r1, roofCol);
        addTri(pitched, [e, a, r2], roofCol);
      } else {
        for (let i = 0; i < n; i++) addTri(pitched, [corner(i, h, grow), corner(i + 1, h, grow), [cx, h + rise, cz]], roofCol);
      }
    } else {
      roofCol.setHex(choose(FLATS)).multiplyScalar(0.9 + rand() * 0.16);
      for (let i = 0; i < n; i++) addTri(flat, [[cx, h, cz], corner(i, h), corner(i + 1, h)], roofCol);
      // a low parapet in the wall colour
      for (let i = 0; i < n; i++) addQuad(flat, corner(i, h), corner(i + 1, h), corner(i + 1, h + 0.8), corner(i, h + 0.8), col);
      if (area > 90 && rand() < 0.65) tanks.push({ x: cx + (rand() - 0.5) * 3, y: h, z: cz + (rand() - 0.5) * 3, s: 0.8 + rand() * 0.6 });
    }
  }

  const lit = (map, glow) => {
    const material = surface({
      map, vertexColors: true, side: THREE.DoubleSide,
      emissive: 0xffe4ad, emissiveMap: map, emissiveIntensity: 0
    });
    EMISSIVE_NIGHT.push({ mat: material, max: glow, color: 0xffe4ad, keepColor: true });
    return material;
  };
  const wallMat = lit(windowTile(), 0.34);
  MATS.city = wallMat;
  batchMesh(walls, wallMat);
  batchMesh(glass, lit(glassTile(), 0.28));
  batchMesh(pitched, surface({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }));
  batchMesh(flat, surface({ vertexColors: true, side: THREE.DoubleSide }));
  const signMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: 0xd0d0d0 });
  batchMesh(signs, signMat);

  // water tanks on the flat roofs
  const tankMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.85, 0.85, 1.6, 8).translate(0, 0.8, 0), surface({}), tanks.length);
  const d = new THREE.Object3D();
  tanks.forEach((t, i) => {
    d.position.set(t.x, t.y, t.z); d.scale.setScalar(t.s); d.updateMatrix();
    tankMesh.setMatrixAt(i, d.matrix);
    tankMesh.setColorAt(i, col.setHex(rand() < 0.62 ? 0x1b1d20 : 0x1f63ad));
  });
  detail.add(tankMesh);
}

/* ---------------------------------- metro ---------------------------------- */
export function buildMetro() {
  const pts = GEO.metro;
  if (!pts || pts.length < 4) return;
  const curve = [];
  for (let i = 0; i < pts.length; i += 1) curve.push(new THREE.Vector2(pts[i][0], pts[i][1]));
  const DECK_Y = 11.4;
  const conc = surface({ color: 0xcac8bf, roughness: 0.86, metalness: 0.05 });

  // deck: ribbon
  const pos = [], uv = [], idx = [];
  let base = 0, run = 0;
  for (let i = 0; i < curve.length - 1; i++) {
    const a = curve[i], b = curve[i + 1];
    const dx = b.x - a.x, dz = b.y - a.y;
    const l = Math.hypot(dx, dz);
    if (l < 0.5) continue;
    const nx = -dz / l * 4.6, nz = dx / l * 4.6;
    pos.push(
      a.x + nx, DECK_Y, a.y + nz,
      b.x + nx, DECK_Y, b.y + nz,
      b.x - nx, DECK_Y, b.y + nz,
      a.x - nx, DECK_Y, a.y + nz
    );
    uv.push(0, run / 12, 0, (run + l) / 12, 1, (run + l) / 12, 1, run / 12);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4; run += l;
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  dg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  dg.setIndex(idx); dg.computeVertexNormals();
  const deck = new THREE.Mesh(dg, conc);
  deck.castShadow = true; deck.receiveShadow = true;
  world.add(deck);

  // parapets + rails merged
  const railGeos = [];
  for (const side of [-1, 1]) {
    const rp = [], ri = [];
    let rb = 0, rr = 0;
    for (let i = 0; i < curve.length - 1; i++) {
      const a = curve[i], b = curve[i + 1];
      const dx = b.x - a.x, dz = b.y - a.y;
      const l = Math.hypot(dx, dz);
      if (l < 0.5) continue;
      const nx = -dz / l * 4.3 * side, nz = dx / l * 4.3 * side;
      rp.push(a.x + nx, DECK_Y + 0.75, a.y + nz, b.x + nx, DECK_Y + 0.75, b.y + nz,
        b.x + nx, DECK_Y + 1.15, b.y + nz, a.x + nx, DECK_Y + 1.15, a.y + nz);
      ri.push(rb, rb + 1, rb + 2, rb, rb + 2, rb + 3);
      rb += 4; rr += l;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    g.setIndex(ri); g.computeVertexNormals();
    railGeos.push(g);
  }
  const rails = new THREE.Mesh(mergeGeoms(railGeos), conc);
  world.add(rails);

  // piers
  const pierGeo = new THREE.CylinderGeometry(0.95, 1.25, DECK_Y, 8).translate(0, DECK_Y / 2, 0);
  const mats = [];
  const dummy = new THREE.Object3D();
  let acc = 0;
  for (let i = 0; i < curve.length - 1; i++) {
    const a = curve[i], b = curve[i + 1];
    const dx = b.x - a.x, dz = b.y - a.y;
    const l = Math.hypot(dx, dz);
    acc += l;
    if (acc < 30) continue;
    acc = 0;
    dummy.position.set(b.x, 0, b.y);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mats.push(dummy.matrix.clone());
  }
  if (mats.length) {
    const piers = new THREE.InstancedMesh(pierGeo, conc, mats.length);
    mats.forEach((m, i) => piers.setMatrixAt(i, m));
    piers.instanceMatrix.needsUpdate = true;
    piers.castShadow = true;
    world.add(piers);
  }

  // stations
  for (const st of GEO.stations) {
    const g = new THREE.Group();
    g.position.set(st.x, DECK_Y, st.z);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(22, 0.8, 60), conc);
    slab.position.y = 0.4;
    g.add(slab);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(19, 0.6, 60),
      surface({ color: 0xe9e7de, roughness: 0.7 }));
    roof.position.y = 8.2;
    roof.castShadow = true;
    g.add(roof);
    const colM = surface({ color: 0xb9b7ae, roughness: 0.65, metalness: 0.25 });
    for (let z = -26; z <= 26; z += 13) for (const x of [-8.5, 8.5]) {
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.8, 0.7), colM);
      c2.position.set(x, 4.3, z);
      g.add(c2);
    }
    const glass = surface({
      color: 0x8fb6c4, roughness: 0.2, metalness: 0.5, transparent: true, opacity: 0.4,
      emissive: 0x1d3d4a, emissiveIntensity: 0.6
    });
    for (const x of [-9.6, 9.6]) {
      const gl = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.6, 58), glass);
      gl.position.set(x, 3.4, 0);
      g.add(gl);
    }
    // name board (Malayalam + English)
    const [nc, nx] = makeCanvas(1024, 256);
    nx.fillStyle = '#0c2a48'; nx.fillRect(0, 0, 1024, 256);
    nx.fillStyle = '#eef4f7';
    nx.font = '700 78px Oswald, system-ui, sans-serif';
    nx.textAlign = 'center'; nx.textBaseline = 'middle';
    nx.fillText(st.n.toUpperCase(), 512, 92);
    nx.fillStyle = '#7fc9e8';
    nx.font = '700 58px NotoMal, sans-serif';
    nx.fillText(st.ml || '', 512, 180);
    const bmat = new THREE.MeshBasicMaterial({ map: canvasTex(nc), toneMapped: false, side: THREE.DoubleSide });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(23, 5.7), bmat);
    board.position.set(-11, 6.4, 0);
    board.rotation.y = -Math.PI / 2;
    g.add(board);
    world.add(g);
  }

  // a train that runs along the line
  const train = new THREE.Group();
  const bodyMat = surface({ color: 0xd9dde0, roughness: 0.38, metalness: 0.35 });
  const winMat = surface({
    color: 0x22333c, roughness: 0.15, metalness: 0.55,
    emissive: 0xffe7b0, emissiveIntensity: 0
  });
  const accent = surface({ color: 0x2b7fbf, roughness: 0.4, metalness: 0.3 });
  for (let i = 0; i < 3; i++) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.9, 21), bodyMat);
    body.castShadow = true; car.add(body);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.08, 0.5, 21), accent);
    stripe.position.y = -0.5; car.add(stripe);
    for (let w = -1; w <= 1; w++) for (const sx of [-1.55, 1.55]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 5.4), winMat);
      win.position.set(sx, 0.42, w * 6.6); car.add(win);
    }
    car.position.z = i * 22.6;
    train.add(car);
  }
  train.position.y = DECK_Y + 2.3;
  world.add(train);
  MATS.metroWindow = winMat;

  // build a cumulative length table to animate the train along the polyline
  const table = [];
  let total = 0;
  for (let i = 0; i < curve.length - 1; i++) {
    total += curve[i].distanceTo(curve[i + 1]);
    table.push(total);
  }
  const state = { s: total * 0.15, speed: 16 };
  function pointAt(s) {
    s = ((s % total) + total) % total;
    let lo = 0, hi = table.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (table[mid] < s) lo = mid + 1; else hi = mid;
    }
    const i = Math.max(0, lo - 1);
    const seg = (table[i] - (i > 0 ? table[i - 1] : 0)) || 1;
    const f = (s - (i > 0 ? table[i - 1] : 0)) / seg;
    const a = curve[i], b = curve[i + 1] || curve[i];
    return {
      x: lerp(a.x, b.x, f), z: lerp(a.y, b.y, f),
      ang: Math.atan2(b.x - a.x, b.y - a.y)
    };
  }
  mixerObjects.push({
    update(dt) {
      state.s += state.speed * dt;
      const p = pointAt(state.s);
      train.position.x = p.x;
      train.position.z = p.z;
      train.rotation.y = p.ang;
    }
  });
}

/* ------------------------------ street lamps ------------------------------ */
export function buildStreetLamps() {
  const poleMat = surface({ color: 0x8d918f, roughness: 0.6, metalness: 0.5 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff0c8, toneMapped: false });
  const geo = new THREE.CylinderGeometry(0.13, 0.19, 9, 5).translate(0, 4.5, 0);
  const spots = [];
  // lamps along the ring road and the arterials
  for (const r of GEO.roads) {
    if (r.c > 2) continue;
    const p = r.p;
    let acc = 0;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[i * 2 + 2], z2 = p[i * 2 + 3];
      const l = Math.hypot(x2 - x1, z2 - z1);
      acc += l;
      if (acc < 36) continue;
      acc = 0;
      const rr = Math.hypot(x2, z2);
      if (rr < 90 || rr > 900) continue;
      const dx = (x2 - x1) / (l || 1), dz = (z2 - z1) / (l || 1);
      spots.push({ x: x2 - dz * (r.w / 2 + 1.2), z: z2 + dx * (r.w / 2 + 1.2) });
    }
  }
  const poles = new THREE.InstancedMesh(geo, poleMat, spots.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.4, 6, 5), lampMat, spots.length);
  const d = new THREE.Object3D();
  spots.forEach((s, i) => {
    d.position.set(s.x, 0.05, s.z); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix();
    poles.setMatrixAt(i, d.matrix.clone());
    d.position.set(s.x, 9.05, s.z); d.updateMatrix();
    heads.setMatrixAt(i, d.matrix.clone());
    if (i % 2 === 0) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      sp.position.set(s.x, 9.05, s.z);
      sp.scale.set(13, 13, 1);
      nightGlow.push({ obj: sp, base: 0.34 });
      world.add(sp);
    }
  });
  poles.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  poles.castShadow = true;
  world.add(poles, heads);
}

/* ------------------------------- road signs ------------------------------- */
export function buildRoadSigns() {
  const font = '700 52px Oswald, system-ui, sans-serif';
  for (const lab of GEO.labels) {
    const [c, x] = makeCanvas(1024, 128);
    x.clearRect(0, 0, 1024, 128);
    x.fillStyle = 'rgba(10,18,24,.82)';
    const w = Math.min(1000, 60 + lab.t.length * 30);
    x.fillRect(512 - w / 2, 18, w, 92);
    x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 3;
    x.strokeRect(512 - w / 2, 18, w, 92);
    x.fillStyle = '#f2f5f6';
    x.font = font;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(lab.t.toUpperCase(), 512, 66, w - 30);
    const tex = canvasTex(c);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.25), mat);
    mesh.position.set(lab.x, 6.4, lab.z);
    mesh.rotation.y = Math.atan2(lab.x, lab.z);
    world.add(mesh);
  }
}

/* -------------------------------- horizon -------------------------------- */
export function buildHorizon() {
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mat = surface({ color: 0x8fa688, roughness: 1, flatShading: true });
  const n = LOW_POWER ? 120 : 190;
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  const d = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU;
    const r = 1450 + rand() * 1500;
    const s = 24 + rand() * 52;
    d.position.set(Math.cos(a) * r, s * 0.12, Math.sin(a) * r * 0.95);
    d.rotation.set(0, rand() * TAU, 0);
    d.scale.set(s * 1.8, s * (0.07 + rand() * 0.09), s * 1.8);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix.clone());
    col.setHSL(0.33 + rand() * 0.1, 0.18 + rand() * 0.1, 0.28 + rand() * 0.1);
    mesh.setColorAt(i, col);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  world.add(mesh);
}

/* ---------------------------- stadium forecourt ---------------------------- */
export function buildForecourt() {
  // paved apron in the real plot shape, plus the four gates from buildEntrances()
  const p = GEO.plot;
  if (!p) return;
  const shape = new THREE.Shape();
  const n = p.length / 2;
  const K = 1.18;   // grow the plot polygon so paving surrounds the walls
  for (let i = 0; i < n; i++) {
    const x = p[i * 2] * K, z = p[i * 2 + 1] * K;
    if (i === 0) shape.moveTo(x, z); else shape.lineTo(x, z);
  }
  const geo = new THREE.ShapeGeometry(shape, 8);
  const [c, x] = makeCanvas(256, 256);
  x.fillStyle = '#9d9c94'; x.fillRect(0, 0, 256, 256);
  for (let gy = 0; gy < 8; gy++) for (let gx = 0; gx < 8; gx++) {
    const v = 148 + Math.floor(rand() * 22);
    x.fillStyle = `rgb(${v},${v - 2},${v - 9})`;
    x.fillRect(gx * 32 + 1, gy * 32 + 1, 30, 30);
  }
  const tex = canvasTex(c, { repeat: [1, 1] });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  const m = new THREE.Mesh(geo, surface({
    map: tex, roughness: 0.93, metalness: 0.02, side: THREE.DoubleSide
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.08;
  m.receiveShadow = true;
  world.add(m);
}
