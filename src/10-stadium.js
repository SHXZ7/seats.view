import * as THREE from 'three';
import { TAU, canvasTex, lerp, makeCanvas, mergeGeoms, ovalPoint, rand, world, surface } from './00-core.js';
import { PLAYERS_ENTRY } from './zones.js';

/* =========================================================================
   THE BOWL — stands, seats, aisles and rails
   ========================================================================= */

export const STAD = {
  A_in: 85.5, B_in: 66.5,       // front of the stands (superellipse), from the mapped field
  off: 19,                      // B = A - off everywhere
  // three levels; row counts and step sizes are estimates from photos
  tiers: [
    { level: 'Lower',  A0: 86.5,  y0: 1.4,  rows: 18, depth: 0.85, rise: 0.42 },
    { level: 'Middle', A0: 105,   y0: 11.6, rows: 12, depth: 0.85, rise: 0.52 },
    { level: 'Upper',  A0: 117.5, y0: 20.6, rows: 12, depth: 0.82, rise: 0.62 }
  ],
  seatSpacing: 0.62,            // same on every device, so seat numbers never change
  screens: [1.22, 1.78],        // video screens in the upper level (half turns); no seats there
  backTop: 29.2,
  facadeA: 131,                 // outer wall, from the mapped outline
  roofInA: 108, roofOutA: 138,
  roofInY: 31, roofOutY: 35,
  NSEG: 200
};

export const SEATS = [];               // {x,y,z,yaw,tier,bay,t,row,A}; index = seat instance
/* meshes used to find the seat under the pointer */
export const PICK = { blockers: [] };
const stadiumMats = {};

/* ---------------- procedural textures ---------------- */
function concreteTexture() {
  const [c, x] = makeCanvas(256, 256);
  x.fillStyle = '#cdc9bf'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 175 + Math.floor(rand() * 55);
    x.fillStyle = `rgba(${v},${v - 3},${v - 8},${0.06 + rand() * 0.1})`;
    x.fillRect(rand() * 256, rand() * 256, 1 + rand() * 3, 1 + rand() * 3);
  }
  return canvasTex(c, { repeat: [1, 1] });
}
/* ---------------- bowl (swept staircase) ---------------- */
export function buildBowl() {
  // cross-section: front wall, seat steps, then a walkway and wall below each deck
  const profile = [{ A: STAD.A_in, y: 0.05 }, { A: STAD.A_in, y: STAD.tiers[0].y0 }];
  STAD.tiers.forEach((tier, i) => {
    profile.push({ A: tier.A0, y: tier.y0 });
    for (let r = 0; r < tier.rows; r++) {
      const A = tier.A0 + r * tier.depth, y = tier.y0 + r * tier.rise;
      profile.push({ A, y }, { A: A + tier.depth, y });
    }
    const endA = tier.A0 + tier.rows * tier.depth;
    const walkY = tier.y0 + tier.rows * tier.rise;
    const next = STAD.tiers[i + 1];
    profile.push({ A: endA, y: walkY });
    if (next) profile.push({ A: next.A0, y: walkY });
    else profile.push({ A: endA + 0.4, y: STAD.backTop });
    tier.walkY = walkY;
  });

  const N = STAD.NSEG, J = profile.length;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * TAU;
    for (let j = 0; j < J; j++) {
      const p = profile[j];
      const [x, z] = ovalPoint(t, p.A, p.A - STAD.off);
      pos.push(x, p.y, z);
      uv.push(i / N * 26, j / J * 4);
    }
  }
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < J - 1; j++) {
      const a = i * J + j, b = (i + 1) * J + j, c2 = (i + 1) * J + j + 1, d = i * J + j + 1;
      idx.push(a, b, d, b, c2, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const bowl = new THREE.Mesh(geo, surface({
    color: 0x9d9a90, roughness: 0.96, metalness: 0.02, side: THREE.DoubleSide,
    map: concreteTexture(), flatShading: true
  }));
  bowl.receiveShadow = true;
  bowl.castShadow = true;
  world.add(bowl);
  stadiumMats.bowl = bowl.material;

  /* ---- seats: very light 2-quad geometry, instanced ---- */
  const seatGeo = (() => {
    const g = new THREE.BufferGeometry();
    const v = new Float32Array([
      // pan
      -0.23, 0.44, -0.16, 0.23, 0.44, -0.16, 0.23, 0.44, 0.24, -0.23, 0.44, 0.24,
      // back
      -0.23, 0.44, 0.24, 0.23, 0.44, 0.24, 0.23, 0.98, 0.30, -0.23, 0.98, 0.30
    ]);
    const n = new Float32Array([
      0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
      0, 0.3, -1, 0, 0.3, -1, 0, 0.3, -1, 0, 0.3, -1
    ]);
    const u = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]);
    g.setAttribute('position', new THREE.BufferAttribute(v, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    return g;
  })();

  const rows = [];
  STAD.tiers.forEach((tier, t) => {
    for (let r = 0; r < tier.rows; r++) {
      rows.push({ A: tier.A0 + (r + 0.5) * tier.depth, y: tier.y0 + r * tier.rise, tier: t, n: r + 1 });
    }
  });

  const matrices = [];
  const colors = [];
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const BAYS = 24;

  for (const row of rows) {
    const Arow = row.A, Brow = Arow - STAD.off;
    const SAMP = 420;
    const tabs = new Float32Array(SAMP + 1), sabs = new Float32Array(SAMP + 1);
    let acc = 0, pvx = Arow, pvz = 0;
    for (let i = 0; i <= SAMP; i++) {
      const t = i / SAMP * TAU;
      const [x, z] = ovalPoint(t, Arow, Brow);
      if (i > 0) acc += Math.hypot(x - pvx, z - pvz);
      tabs[i] = t; sabs[i] = acc; pvx = x; pvz = z;
    }
    const perimeter = acc;
    const spacing = STAD.seatSpacing;
    const count = Math.max(40, Math.floor(perimeter / spacing));
    const seg = perimeter / BAYS;
    let cursor = 0;
    for (let k = 0; k < count; k++) {
      const s = (k + 0.5) * (perimeter / count);
      if ((s % seg) < 0.85 || (s % seg) > seg - 0.85) continue;
      while (cursor < SAMP - 1 && sabs[cursor + 1] < s) cursor++;
      const f = (s - sabs[cursor]) / ((sabs[cursor + 1] - sabs[cursor]) || 1);
      const t = lerp(tabs[cursor], tabs[cursor + 1], f);
      if (row.tier === 2 && STAD.screens.some(h => Math.abs(t / Math.PI - h) < 0.019)) continue;
      // the players' way in cuts through the lower level
      if (row.tier === 0 && t / Math.PI > PLAYERS_ENTRY[0] && t / Math.PI < PLAYERS_ENTRY[1]) continue;
      const [x, z] = ovalPoint(t, Arow, Brow);
      const yaw = Math.atan2(x, z);
      dummy.position.set(x, row.y + 0.02, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
      const bay = Math.floor(t / TAU * BAYS) % BAYS;
      SEATS.push({ x, y: row.y + 0.02, z, yaw, tier: row.tier, bay, t, row: row.n, A: row.A });

      // coloured blocks as in match photos: orange in the lower west stand,
      // mixed blocks elsewhere, and a mostly grey top deck
      const palette = [0x138a52, 0xc62f27, 0x1d63b5, 0xf0bd1c];
      const west = row.tier === 0 && t > 0.25 * Math.PI && t < 0.75 * Math.PI;
      // each gallery has a red block at the middle of its middle level
      const centre = row.tier === 1 && Math.abs(((t / Math.PI + 0.25) % 0.5) - 0.25) < 0.062;
      tmpColor.setHex(west ? 0xe4681f : centre ? 0xc62f27 : palette[(bay + row.tier) % palette.length]);
      if (row.tier === 2) tmpColor.lerp(new THREE.Color(0x9a9c98), 0.6);
      tmpColor.multiplyScalar(0.86 + rand() * 0.12);
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  const SECTORS = 16;
  const seatMat = surface({ side: THREE.DoubleSide });
  const sectors = Array.from({ length: SECTORS }, () => []);
  SEATS.forEach((s, i) => sectors[Math.floor(s.t / TAU * SECTORS) % SECTORS].push(i));
  for (const list of sectors) {
    const mesh = new THREE.InstancedMesh(seatGeo, seatMat, list.length);
    list.forEach((index, i) => {
      mesh.setMatrixAt(i, matrices[index]);
      mesh.setColorAt(i, tmpColor.fromArray(colors, index * 3));
    });
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    world.add(mesh);
  }
  stadiumMats.seats = seatMat;
  PICK.blockers.push(bowl);

  /* ---- aisle stairs & tier dividers ---- */
  {
    const stairMat = surface({ color: 0xbfbcb2, roughness: 0.95 });
    const wallMat = surface({ color: 0xb9b6ab, side: THREE.DoubleSide });
    const BAYS = 24;
    const tiers = STAD.tiers;
    const stairs = [], handrails = [];
    for (const tier of tiers) {
      for (let b = 0; b < BAYS; b++) {
        const t = b / BAYS * TAU;
        const A1 = tier.A0 + 0.2, A2 = tier.A0 + tier.rows * tier.depth - 0.1;
        const yTop = tier.y0 + (tier.rows - 1) * tier.rise;
        // stair (a ramp strip in the aisle gap)
        const [x1, z1] = ovalPoint(t, A1, A1 - STAD.off);
        const [x2, z2] = ovalPoint(t, A2, A2 - STAD.off);
        const seg = new THREE.BufferGeometry();
        seg.setAttribute('position', new THREE.Float32BufferAttribute([
          x1 - 0.7, tier.y0, z1, x2 - 0.7, yTop, z2, x2 + 0.7, yTop, z2,
          x1 - 0.7, tier.y0, z1, x2 + 0.7, yTop, z2, x1 + 0.7, tier.y0, z1
        ], 3));
        seg.computeVertexNormals();
        stairs.push(seg);
        // slim handrails that follow the slope at the aisle edges
        for (const sgn of [-1, 1]) {
          const [xa, za] = ovalPoint(t, A1, A1 - STAD.off);
          const [xb, zb] = ovalPoint(t, A2, A2 - STAD.off);
          const dx = xb - xa, dz = zb - za;
          const len = Math.hypot(dx, dz);
          const nx = dz / len * sgn * 0.9, nz = -dx / len * sgn * 0.9;
          const yA = tier.y0, yB = yTop + tier.rise;
          const rail = new THREE.BufferGeometry();
          rail.setAttribute('position', new THREE.Float32BufferAttribute([
            xa + nx, yA + 0.88, za + nz, xb + nx, yB + 0.88, zb + nz, xb + nx, yB + 0.95, zb + nz,
            xa + nx, yA + 0.88, za + nz, xb + nx, yB + 0.95, zb + nz, xa + nx, yA + 0.95, za + nz
          ], 3));
          rail.computeVertexNormals();
          handrails.push(rail);
        }
      }
    }
    const steps = new THREE.Mesh(mergeGeoms(stairs), stairMat);
    steps.receiveShadow = true;
    world.add(steps, new THREE.Mesh(mergeGeoms(handrails), wallMat));
  }

  /* ---- handrails along the front of the middle and upper decks ---- */
  {
    const railMat = surface({ color: 0x2c3237, roughness: 0.6, metalness: 0.5 });
    STAD.tiers.slice(1).forEach((tier) => {
      const railPts = [];
      const NB = 200;
      for (let i = 0; i <= NB; i++) {
        const t = i / NB * TAU;
        const A = tier.A0 - 0.06;
        const [x, z] = ovalPoint(t, A, A - STAD.off);
        railPts.push(new THREE.Vector3(x, tier.y0 + 0.62, z));
      }
      world.add(new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts, true), 300, 0.04, 5, true), railMat));
    });
  }
}

