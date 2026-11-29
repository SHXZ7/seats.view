import * as THREE from 'three';
import { late } from './late.js';
import { EMISSIVE_NIGHT, TAU, camera, canvasTex, clamp, floodLights, glowTex, lerp, makeCanvas, mergeGeoms, ovalPoint, scene, world, surface } from './00-core.js';
import { PICK, STAD } from './10-stadium.js';

/* =========================================================================
   OUTSIDE — roof, concrete frame, entrances and floodlights.
   Shapes and colours are matched by eye to match-day and aerial photos.
   ========================================================================= */

const COLOUR = {
  roof: 0xc4663c, roofEdge: 0xc4492f, roofUnder: 0x6f6a63, ridge: 0xa8593b,
  teal: 0x1f9c95, tealDark: 0x17706c, white: 0xe6e3da, wall: 0x35464a,
  grey: 0xa9abaa, brick: 0x8c3b2e, steel: 0xdfe2e3, glass: 0x24557a
};

const mat = (color, extra) => surface({ color, roughness: 0.82, metalness: 0.04, ...extra });
const ringPoint = (t, A, y) => {
  const [x, z] = ovalPoint(t, A, A - STAD.off);
  return new THREE.Vector3(x, y, z);
};

/* a square beam between two points, as a geometry ready for merging */
function beam(from, to, size) {
  const dir = to.clone().sub(from);
  const g = new THREE.BoxGeometry(size, dir.length(), size);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  const mid = from.clone().add(to).multiplyScalar(0.5);
  return g.translate(mid.x, mid.y, mid.z);
}
function addMerged(geos, material, shadow = true) {
  const m = new THREE.Mesh(mergeGeoms(geos), material);
  m.castShadow = shadow;
  m.receiveShadow = true;
  world.add(m);
  return m;
}
/* strip between two rings: positions are given as functions of the angle */
function strip(angles, a, b) {
  const pos = [], uv = [], idx = [];
  angles.forEach((t, i) => {
    const p = a(t, i), q = b(t, i);
    pos.push(p.x, p.y, p.z, q.x, q.y, q.z);
    uv.push(i / (angles.length - 1), 0, i / (angles.length - 1), 1);
  });
  for (let i = 0; i < angles.length - 1; i++) {
    const k = i * 2;
    idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const circle = (n) => Array.from({ length: n + 1 }, (_, i) => i / n * TAU);

/* ------------------------------- roof ------------------------------- */
const BAYS = 20;
const SHAPE = [[0, 0], [0.18, 0], [0.38, 1], [0.82, 1]];      // along one bay: [position, raised]
const roofAngles = [];
const roofRise = [];
for (let b = 0; b < BAYS; b++) {
  for (const [f, h] of SHAPE) { roofAngles.push((b + f) / BAYS * TAU); roofRise.push(h); }
}
roofAngles.push(TAU);
roofRise.push(0);

/* across the roof: [position 0 inner .. 1 outer, base height, extra height when raised] */
const SECTION = [
  [0, STAD.roofInY, 1.1],
  [0.55, (STAD.roofInY + STAD.roofOutY) / 2 + 1.1, 1.7],
  [1, STAD.roofOutY, 2.6]
];
const roofVertex = (i, j, drop = 0) => {
  const [u, y, lift] = SECTION[j];
  return ringPoint(roofAngles[i], lerp(STAD.roofInA, STAD.roofOutA, u), y + lift * roofRise[i] - drop);
};

export function buildRoof() {
  const sheet = (drop, material) => {
    const parts = [0, 1].map(j => strip(roofAngles, (t, i) => roofVertex(i, j, drop), (t, i) => roofVertex(i, j + 1, drop)));
    const m = new THREE.Mesh(mergeGeoms(parts), material);
    m.receiveShadow = true;
    world.add(m);
    return m;
  };
  const top = sheet(0, mat(COLOUR.roof, { flatShading: true, side: THREE.DoubleSide, roughness: 0.65 }));
  top.castShadow = true;
  const under = sheet(0.35, mat(COLOUR.roofUnder, {
    flatShading: true, side: THREE.DoubleSide, emissive: 0x4a4640, emissiveIntensity: 0.25
  }));
  PICK.blockers.push(top);
  EMISSIVE_NIGHT.push({ mat: under.material, max: 0.55, color: 0x6d675c });

  // joints between the panels
  const joints = [];
  for (let i = 0; i < roofAngles.length - 1; i++) {
    if (i % SHAPE.length) continue;
    for (let j = 0; j < 2; j++) joints.push(beam(roofVertex(i, j, -0.12), roofVertex(i, j + 1, -0.12), 0.28));
  }
  addMerged(joints, mat(COLOUR.ridge), false);

  // shaded structure between the top row and the roof, with slim posts
  const backA = STAD.facadeA - 2.6;
  const back = new THREE.Mesh(
    strip(circle(160), (t) => ringPoint(t, backA, 28.2), (t) => ringPoint(t, backA, 33.6)),
    mat(0x2b3133, { side: THREE.DoubleSide }));
  world.add(back);
  PICK.blockers.push(back);
  addMerged(Array.from({ length: 80 }, (_, i) =>
    beam(ringPoint(i / 80 * TAU, backA - 0.15, 28.2), ringPoint(i / 80 * TAU, backA - 0.15, 33.4), 0.22)),
    mat(0x7f8a8a), false);

  // red edge outside, orange-brown edge inside
  const edge = (j, height, color) => {
    const m = new THREE.Mesh(
      strip(roofAngles, (t, i) => roofVertex(i, j, -0.05), (t, i) => roofVertex(i, j, height)),
      mat(color, { side: THREE.DoubleSide }));
    world.add(m);
  };
  edge(2, 1.3, COLOUR.roofEdge);
  edge(0, 1.5, 0xb06a3c);

  // steel space frame hanging under the roof
  const lines = [];
  const STEPS = 160, ACROSS = 5, DEPTH = 1.6;
  const rise = (t) => {
    const f = (t / TAU * BAYS) % 1;
    if (f < 0.18) return 0;
    if (f < 0.38) return (f - 0.18) / 0.2;
    if (f < 0.82) return 1;
    return (1 - f) / 0.18;
  };
  const node = (i, k, low) => {
    const t = i / STEPS * TAU, u = k / ACROSS;
    const a = u <= 0.55 ? SECTION[0] : SECTION[1], b = u <= 0.55 ? SECTION[1] : SECTION[2];
    const s = (u - a[0]) / (b[0] - a[0]);
    const y = lerp(a[1], b[1], s) + lerp(a[2], b[2], s) * rise(t);
    return ringPoint(t, lerp(STAD.roofInA + 0.5, STAD.roofOutA - 0.5, u), y - 0.45 - (low ? DEPTH * Math.sin(Math.PI * (0.12 + 0.76 * u)) : 0));
  };
  const line = (p, q) => lines.push(p.x, p.y, p.z, q.x, q.y, q.z);
  for (let i = 0; i < STEPS; i++) {
    for (let k = 0; k <= ACROSS; k++) {
      line(node(i, k, true), node(i + 1, k, true));
      line(node(i, k, true), node(i, k, false));
      line(node(i, k, true), node(i + 1, k, false));
      if (k < ACROSS) {
        line(node(i, k, true), node(i, k + 1, true));
        line(node(i, k, false), node(i, k + 1, true));
      }
    }
  }
  const frame = new THREE.BufferGeometry();
  frame.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  world.add(new THREE.LineSegments(frame, new THREE.LineBasicMaterial({ color: 0xb9b1a2 })));
}

/* --------------------------- concrete frame --------------------------- */
function windowTexture() {
  const [c, x] = makeCanvas(256, 256);
  x.fillStyle = '#e6e3da'; x.fillRect(0, 0, 256, 256);
  for (const y of [34, 150]) {
    for (let i = 0; i < 4; i++) {
      x.fillStyle = '#2e5870'; x.fillRect(i * 64 + 10, y, 44, 66);
      x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(i * 64 + 30, y, 3, 66);
    }
  }
  const t = canvasTex(c, { repeat: [1, 1] });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(36, 1);
  return t;
}

export function buildFacade() {
  const A = STAD.facadeA;
  const angles = circle(240);
  const wallRing = (radius, y0, y1, material) => {
    const m = new THREE.Mesh(strip(angles, (t) => ringPoint(t, radius, y0), (t) => ringPoint(t, radius, y1)), material);
    m.receiveShadow = true;
    world.add(m);
    return m;
  };

  // shaded inner wall behind the open frame, then the windowed lower floors
  PICK.blockers.push(wallRing(A - 2.4, 0, 28.4, mat(COLOUR.wall, { side: THREE.DoubleSide })));
  const lower = mat(0xffffff, { map: windowTexture(), side: THREE.DoubleSide });
  const lowerWall = wallRing(A - 0.9, 0, 9, lower);
  lowerWall.castShadow = true;
  PICK.blockers.push(lowerWall);
  EMISSIVE_NIGHT.push({ mat: lower, max: 0.18, color: 0xffd9a0 });

  // floor slabs: a front face and the deck behind it
  const teal = mat(COLOUR.teal, { side: THREE.DoubleSide });
  const white = mat(COLOUR.white, { side: THREE.DoubleSide });
  for (const [y, m] of [[4.4, white], [9, teal], [14, teal], [19, teal], [24, teal]]) {
    wallRing(A, y - 0.45, y + 0.45, m).castShadow = true;
    world.add(new THREE.Mesh(strip(angles, (t) => ringPoint(t, A - 2.4, y + 0.45), (t) => ringPoint(t, A, y + 0.45)), m));
    if (y > 9) wallRing(A + 0.15, y + 1.35, y + 1.5, white);     // balcony rail
  }

  const tealPosts = [], whitePosts = [], braces = [];
  const POSTS = 60;
  for (let i = 0; i < POSTS; i++) {
    const t = i / POSTS * TAU;
    whitePosts.push(beam(ringPoint(t, A - 0.35, 0), ringPoint(t, A - 0.35, 9), 0.75));
    tealPosts.push(beam(ringPoint(t, A - 0.25, 9), ringPoint(t, A - 0.25, 24.4), 0.7));
  }
  // forked arms that carry the roof, two to each panel
  for (let i = 0; i < BAYS * 2; i++) {
    const t = (i + 0.5) / (BAYS * 2) * TAU;
    const foot = ringPoint(t, A + 0.2, 19);
    const knee = ringPoint(t, A + 1.6, 26.5);
    braces.push(beam(foot, knee, 1.0));
    braces.push(beam(knee, ringPoint(t, STAD.roofOutA - 1.2, STAD.roofOutY - 0.6), 0.75));
    braces.push(beam(knee, ringPoint(t, A - 2.2, STAD.roofOutY - 1.8), 0.6));
    // short arm over the back rows, high enough to stay above spectators' eyes
    braces.push(beam(ringPoint(t, A - 2.2, 29.6), ringPoint(t, 119, 31.2), 0.4));
    braces.push(beam(ringPoint(t, A - 2.2, 27), ringPoint(t, A - 2.2, 33.2), 0.55));
  }
  addMerged(tealPosts, mat(COLOUR.teal));
  addMerged(whitePosts, mat(COLOUR.white));
  addMerged(braces, mat(COLOUR.teal));

  // cream wall panels on some upper floors, and brick-red piers below
  const panels = [], piers = [];
  for (let i = 0; i < 12; i++) {
    const k = i * 5 + 2;
    const t0 = k / POSTS * TAU, t1 = (k + 1) / POSTS * TAU;
    panels.push(strip([t0, t1], (t) => ringPoint(t, A - 0.5, 14.5), (t) => ringPoint(t, A - 0.5, 18.5)));
    const p = (k + 2) / POSTS * TAU;
    piers.push(beam(ringPoint(p, A, 0), ringPoint(p, A, 9.4), 1.5));
  }
  addMerged(panels, white, false);
  addMerged(piers, mat(COLOUR.brick));

  // paved ring around the walls
  const plinth = new THREE.Mesh(
    strip(angles, (t) => ringPoint(t, A + 19, 0.09), (t) => ringPoint(t, A - 0.5, 0.09)),
    mat(0x8f8d84, { side: THREE.DoubleSide }));
  plinth.receiveShadow = true;
  world.add(plinth);

  buildMainEntrance(0.5 * Math.PI);
  [0, Math.PI, 1.5 * Math.PI].forEach((t, i) => buildGate(t, i + 2));
  makeSign('JAWAHARLAL NEHRU INTERNATIONAL STADIUM', 1.5 * Math.PI, 21.5);
}

/* ------------------------------ entrances ------------------------------ */
function textPanel(text, w, h, bg, fg) {
  const [c, x] = makeCanvas(1024, Math.round(1024 * h / w));
  x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = fg;
  x.font = `700 ${c.height * 0.52}px ${late.F_DISPLAY}`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, c.width / 2, c.height / 2, c.width * 0.92);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: canvasTex(c), toneMapped: false }));
}
function entranceGroup(t, out) {
  const g = new THREE.Group();
  g.position.copy(ringPoint(t, STAD.facadeA + out, 0));
  g.rotation.y = Math.atan2(g.position.x, g.position.z);      // local +z faces outwards
  world.add(g);
  return g;
}
function box(g, w, h, d, x, y, z, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  g.add(m);
  return m;
}

/* the players' entrance: two round grey towers with a windowed block between */
function buildMainEntrance(t) {
  const g = entranceGroup(t, 2.6);
  const grey = mat(COLOUR.grey), glass = mat(COLOUR.glass, { roughness: 0.25, metalness: 0.4 }), white = mat(COLOUR.white);
  for (const side of [-1, 1]) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 18.6, 28), grey);
    tower.position.set(side * 9.4, 9.3, 0);
    tower.castShadow = true;
    g.add(tower);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 0.5, 28), white);
    cap.position.set(side * 9.4, 18.8, 0);
    g.add(cap);
    for (const a of [-0.45, 0.45]) {
      for (const y of [4.2, 9.4, 14.6]) {
        const slot = new THREE.Mesh(new THREE.CylinderGeometry(3.63, 3.63, 3.4, 6, 1, true, a - 0.11, 0.22), glass);
        slot.position.set(side * 9.4, y, 0);
        g.add(slot);
      }
    }
  }
  box(g, 12, 15, 2.4, 0, 7.5, -1.6, white);
  for (const y of [9, 12.6]) for (let i = -2; i <= 2; i++) box(g, 1.7, 2.1, 0.12, i * 2.15, y, -0.36, glass);
  box(g, 15.4, 0.5, 4.6, 0, 6.6, 0.6, white);
  box(g, 9.6, 4.4, 0.3, 0, 2.2, -0.3, mat(0x16211f));
  const sign = textPanel('KALOOR STADIUM', 12.4, 1.5, '#0b0b0d', '#ffd100');
  sign.position.set(0, 5.6, 2.95);
  g.add(sign);
}

function buildGate(t, number) {
  const g = entranceGroup(t, 1.4);
  const white = mat(COLOUR.white), red = mat(COLOUR.roofEdge);
  box(g, 11, 5.6, 2.6, 0, 2.8, 0, white);
  box(g, 6.4, 4, 0.2, 0, 2, 1.35, mat(0x16211f));
  // small pitched canopy
  for (const side of [-1, 1]) {
    const slope = box(g, 6.6, 0.28, 4.2, side * 3.05, 6.9, 1.4, red);
    slope.rotation.z = -side * 0.36;
  }
  const sign = textPanel(`GATE ${number}`, 5, 1.1, '#0b0b0d', '#ffd100');
  sign.position.set(0, 4.7, 1.47);
  g.add(sign);
}

/* ------------------------------ name sign ------------------------------ */
const nameSigns = [];
function makeSign(text, t, y) {
  const [c, x] = makeCanvas(2048, 128);
  x.fillStyle = '#f6f3ea';
  x.font = `700 66px ${late.F_DISPLAY}`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 1024, 66, 2000);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(56, 3.5),
    new THREE.MeshBasicMaterial({ map: canvasTex(c), transparent: true, toneMapped: false }));
  m.position.copy(ringPoint(t, STAD.facadeA + 2.2, y));
  m.rotation.y = Math.atan2(m.position.x, m.position.z);
  nameSigns.push(m);
  world.add(m);
}

/* the sign only makes sense from outside the bowl */
export function updateSigns() {
  const A = late.ovalRadiusAt(camera.position.x, camera.position.z);
  const fade = clamp((A - STAD.facadeA - 6) / 16, 0, 1);
  for (const m of nameSigns) {
    m.material.opacity = fade;
    m.visible = fade > 0.03;
  }
}

/* ------------------------ floodlights on the roof ------------------------ */
export function buildFloodlights() {
  const headMat = mat(0x8f969a, { roughness: 0.45, metalness: 0.55, emissive: 0xfff2cd, emissiveIntensity: 0.12 });
  const steel = mat(COLOUR.steel, { roughness: 0.5, metalness: 0.35 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff7e0, toneMapped: false });
  const v = (x, y, z) => new THREE.Vector3(x, y, z);

  for (let k = 0; k < 4; k++) {
    const base = ringPoint(Math.PI / 4 + k * Math.PI / 2, 124, STAD.roofOutY - 0.6);
    const g = new THREE.Group();
    g.position.copy(base);
    g.rotation.y = Math.atan2(-base.x, -base.z);               // local +z faces the pitch

    // two leaning legs with cross bars
    const legs = [];
    for (const s of [-1, 1]) {
      legs.push(beam(v(s * 6.4, 0, 0), v(s * 4.2, 15, 0), 0.85));
      legs.push(beam(v(s * 6.4, 0, -5), v(s * 4.6, 11, -0.2), 0.45));
    }
    for (const y of [5, 10, 14.6]) legs.push(beam(v(-6.4 + y * 0.147, y, 0), v(6.4 - y * 0.147, y, 0), 0.35));
    legs.push(beam(v(-5.7, 5, 0), v(5.0, 10, 0), 0.22), beam(v(5.7, 5, 0), v(-5.0, 10, 0), 0.22));
    const frameMesh = new THREE.Mesh(mergeGeoms(legs), steel);
    g.add(frameMesh);

    const head = new THREE.Group();
    head.position.set(0, 17.2, 0);
    head.rotation.x = 0.24;
    head.add(new THREE.Mesh(new THREE.BoxGeometry(18, 4.8, 0.6), headMat));
    const lamps = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 11; c++) {
        lamps.push(new THREE.BoxGeometry(1.2, 1.1, 0.25).translate(-7.75 + c * 1.55, 1.45 - r * 1.45, 0.42));
      }
    }
    head.add(new THREE.Mesh(mergeGeoms(lamps), lampMat));
    g.add(head);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xfff0c0, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    glow.scale.set(34, 34, 1);
    glow.position.set(0, 17.2, 1);
    g.add(glow);

    const beamLen = 230;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(34, beamLen, 20, 1, true).translate(0, -beamLen / 2, 0),
      new THREE.MeshBasicMaterial({
        color: 0xffeec2, transparent: true, opacity: 0, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      }));
    cone.position.set(0, 16.8, 0.5);
    // in the group's own frame the pitch is straight ahead and below
    cone.quaternion.setFromUnitVectors(v(0, -1, 0), v(0, -(base.y + 17), Math.hypot(base.x, base.z)).normalize());
    g.add(cone);
    world.add(g);

    const spot = new THREE.SpotLight(0xfff3d0, 0, 620, 0.55, 0.8, 0.0);
    spot.position.set(base.x * 0.97, base.y + 17, base.z * 0.97);
    const target = new THREE.Object3D();
    target.position.set(base.x * 0.08, 0, base.z * 0.08);
    scene.add(target);
    spot.target = target;
    scene.add(spot);

    floodLights.push({ spot, panelMat: headMat, cone, glow });
  }
}
