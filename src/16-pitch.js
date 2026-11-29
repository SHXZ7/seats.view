import * as THREE from 'three';
import { late } from './late.js';
import { AD_BOARDS, EMISSIVE_NIGHT, LOW_POWER, Q, TAU, canvasTex, makeCanvas, mergeGeoms, ovalPoint, rand, renderer, surface, world } from './00-core.js';
import { STAD } from './10-stadium.js';

/* =========================================================================
   PITCH SIDE — grass and markings, goals, advertising boards, team shelters,
   the players' entrance and the equipment around the field, placed as seen in
   match photos. x runs along the pitch (-x north), +z is the west side.
   ========================================================================= */

const HALF_L = 52.5, HALF_W = 34;

/* the players' entrance comes out of the south-west corner, as on the chart */
const wallPoint = ovalPoint(0.25 * Math.PI, STAD.A_in, STAD.B_in);
const inward = new THREE.Vector2(-wallPoint[0], -wallPoint[1]).normalize();
export const TUNNEL = {
  wall: new THREE.Vector2(wallPoint[0], wallPoint[1]),
  mouth: new THREE.Vector2(wallPoint[0] + inward.x * 9, wallPoint[1] + inward.y * 9),
  inward,
  width: 4.6,
  title: 'PLAYERS’ ENTRANCE'          // header lettering; edit to change it
};

const lit = (color, extra) => surface({ color, ...extra });
const add = (geometry, material, x = 0, y = 0, z = 0, shadow = false) => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  world.add(m);
  return m;
};
const merged = (list, material, shadow = false) => add(mergeGeoms(list), material, 0, 0, 0, shadow);
const box = (w, h, d, x, y, z, turn = 0) => new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y, z);

/* ------------------------------ the ground ------------------------------ */
/* one painted surface from the front wall inwards: grass, stripes, lines */
function groundTexture() {
  const W = STAD.A_in * 2, H = STAD.B_in * 2;
  const px = LOW_POWER ? 2048 : 3072;
  const s = px / W;
  const [c, x] = makeCanvas(px, Math.round(H * s));
  const X = (m) => (m + W / 2) * s, Z = (m) => (m + H / 2) * s;
  const oval = (inset) => {
    x.beginPath();
    for (let i = 0; i <= 240; i++) {
      const [ox, oz] = ovalPoint(i / 240 * TAU, STAD.A_in - inset, STAD.B_in - inset);
      i ? x.lineTo(X(ox), Z(oz)) : x.moveTo(X(ox), Z(oz));
    }
  };

  // sandy, worn strip beside the wall, then the outfield grass
  x.fillStyle = '#8d7b52'; x.fillRect(0, 0, c.width, c.height);
  oval(3.2); x.fillStyle = '#4b8a30'; x.fill();
  for (let i = 0; i < 2600; i++) {
    const t = rand() * TAU, inset = 2.4 + rand() * 2.6;
    const [ox, oz] = ovalPoint(t, STAD.A_in - inset, STAD.B_in - inset);
    x.fillStyle = rand() < 0.5 ? 'rgba(150,128,84,.45)' : 'rgba(70,120,44,.5)';
    x.beginPath(); x.arc(X(ox), Z(oz), (0.15 + rand() * 0.55) * s, 0, TAU); x.fill();
  }

  // mown bands across the pitch and a short way beyond it
  const BAND = (HALF_L * 2) / 18;
  for (let i = -2; i < 20; i++) {
    x.fillStyle = i % 2 ? '#5aa736' : '#478f2a';
    x.fillRect(X(-HALF_L + i * BAND), Z(-HALF_W - 3), BAND * s + 1, (HALF_W * 2 + 6) * s);
  }
  // grain, and wear in front of each goal and around the centre
  for (let i = 0; i < 60000; i++) {
    const v = rand();
    x.fillStyle = v < 0.5 ? 'rgba(20,70,10,.14)' : 'rgba(190,230,120,.10)';
    x.fillRect(rand() * c.width, rand() * c.height, 1 + rand() * 3, 1 + rand() * 2);
  }
  for (const [wx, wz, r, a] of [[-HALF_L + 3, 0, 7, 0.34], [HALF_L - 3, 0, 7, 0.34], [0, 0, 6, 0.14]]) {
    const g = x.createRadialGradient(X(wx), Z(wz), 0, X(wx), Z(wz), r * s);
    g.addColorStop(0, `rgba(168,150,92,${a})`); g.addColorStop(1, 'rgba(168,150,92,0)');
    x.fillStyle = g; x.beginPath(); x.arc(X(wx), Z(wz), r * s, 0, TAU); x.fill();
  }

  // markings to the laws of the game
  x.strokeStyle = x.fillStyle = 'rgba(248,252,246,.95)';
  x.lineWidth = Math.max(2, 0.12 * s);
  const line = (a, b, cx, cy) => { x.beginPath(); x.moveTo(X(a), Z(b)); x.lineTo(X(cx), Z(cy)); x.stroke(); };
  const arc = (cx, cz, r, from, to) => { x.beginPath(); x.arc(X(cx), Z(cz), r * s, from, to); x.stroke(); };
  const spot = (cx, cz) => { x.beginPath(); x.arc(X(cx), Z(cz), 0.18 * s, 0, TAU); x.fill(); };
  x.strokeRect(X(-HALF_L), Z(-HALF_W), HALF_L * 2 * s, HALF_W * 2 * s);
  line(0, -HALF_W, 0, HALF_W);
  arc(0, 0, 9.15, 0, TAU);
  spot(0, 0);
  const D = Math.acos(5.5 / 9.15);                       // penalty arc outside the area
  for (const side of [-1, 1]) {
    const goal = side * HALF_L;
    x.strokeRect(X(Math.min(goal, goal - side * 16.5)), Z(-20.16), 16.5 * s, 40.32 * s);
    x.strokeRect(X(Math.min(goal, goal - side * 5.5)), Z(-9.16), 5.5 * s, 18.32 * s);
    spot(goal - side * 11, 0);
    const facing = side > 0 ? Math.PI : 0;
    arc(goal - side * 11, 0, 9.15, facing - D, facing + D);
  }
  arc(-HALF_L, -HALF_W, 1, 0, Math.PI / 2);
  arc(HALF_L, -HALF_W, 1, Math.PI / 2, Math.PI);
  arc(HALF_L, HALF_W, 1, Math.PI, Math.PI * 1.5);
  arc(-HALF_L, HALF_W, 1, Math.PI * 1.5, TAU);
  // technical areas in front of the team shelters
  x.setLineDash([0.9 * s, 0.6 * s]);
  for (const cx of [-13, 13]) x.strokeRect(X(cx - 6), Z(HALF_W + 1.6), 12 * s, 3.6 * s);
  x.setLineDash([]);

  const t = canvasTex(c);
  t.anisotropy = Math.min(Q.aniso, renderer.capabilities.getMaxAnisotropy());
  t.repeat.set(1 / W, 1 / H);
  t.offset.set(0.5, 0.5);
  return t;
}

function buildGroundSurface() {
  const shape = new THREE.Shape();
  for (let i = 0; i <= 220; i++) {
    const [ox, oz] = ovalPoint(i / 220 * TAU, STAD.A_in, STAD.B_in);
    i ? shape.lineTo(ox, oz) : shape.moveTo(ox, oz);
  }
  const map = groundTexture();
  const material = surface({ map, color: 0xaab5a3, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0 });
  // the floodlit grass stays bright after dark
  EMISSIVE_NIGHT.push({ mat: material, max: 0.85, keepColor: true });
  const ground = add(new THREE.ShapeGeometry(shape), material, 0, 0.12, 0);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
}

/* ------------------------------ goals ------------------------------ */
function netTexture() {
  const [c, x] = makeCanvas(128, 128);
  x.strokeStyle = 'rgba(255,255,255,.95)'; x.lineWidth = 4;
  x.strokeRect(0, 0, 128, 128);
  const t = canvasTex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/* a flat piece of netting through four corners */
function netPanel(corners, cols, rows, material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, cols, 0, cols, rows, 0, rows], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  add(g, material);
}
function buildGoals() {
  const white = lit(0xf6f8f6);
  const mesh = new THREE.MeshBasicMaterial({
    map: netTexture(), transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false
  });
  const W = 3.66, H = 2.44, TOP = 0.9, FOOT = 2.1, y0 = 0.12;
  const tube = (a, b, r) => {
    const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const g = new THREE.CylinderGeometry(r, r, d.length(), 8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    return g.translate(a[0] + d.x / 2, a[1] + d.y / 2, a[2] + d.z / 2);
  };
  const posts = [];
  for (const side of [-1, 1]) {
    const gx = side * HALF_L, tx = gx + side * TOP, fx = gx + side * FOOT, top = y0 + H;
    for (const z of [-W, W]) {
      posts.push(tube([gx, y0, z], [gx, top, z], 0.07), tube([gx, top, z], [tx, top, z], 0.03),
        tube([tx, top, z], [fx, y0, z], 0.03), tube([gx, y0 + 0.04, z], [fx, y0 + 0.04, z], 0.03));
    }
    posts.push(tube([gx, top, -W], [gx, top, W], 0.07), tube([fx, y0 + 0.04, -W], [fx, y0 + 0.04, W], 0.03));
    netPanel([[gx, top, -W], [gx, top, W], [tx, top, W], [tx, top, -W]], 56, 7, mesh);
    netPanel([[tx, top, -W], [tx, top, W], [fx, y0, W], [fx, y0, -W]], 56, 21, mesh);
    for (const z of [-W, W]) netPanel([[gx, y0, z], [fx, y0, z], [tx, top, z], [gx, top, z]], 14, 19, mesh);

    // tall ball-stop netting on poles further back
    const back = side * 61.5;
    const pole = lit(0x2f6b45);
    for (const z of [-13, -6.5, 6.5, 13]) add(new THREE.CylinderGeometry(0.04, 0.04, 5.4, 6), pole, back, 2.8, z);
    netPanel([[back, 0.6, -13], [back, 0.6, 13], [back, 5.4, 13], [back, 5.4, -13]], 90, 17,
      new THREE.MeshBasicMaterial({ map: netTexture(), transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }));
  }
  merged(posts, white, true);

  const flag = lit(0xffd100, { side: THREE.DoubleSide });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6), white, sx * HALF_L, 0.87, sz * HALF_W);
      add(new THREE.PlaneGeometry(0.5, 0.34), flag, sx * HALF_L - sx * 0.25, 1.45, sz * HALF_W);
    }
  }
}

/* ------------------------- advertising boards ------------------------- */
/* lit faces towards the pitch; black frames and props behind, as in photos */
function buildBoards() {
  const dark = [];
  const side = late.ledStripTexture('side'), end = late.ledStripTexture('end');
  const board = (length, x, z, turn, texture) => {
    const t = texture.clone();
    t.needsUpdate = true;
    t.repeat.set(length / 60, 1);
    const m = add(new THREE.PlaneGeometry(length, 0.76), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), x, 0.55, z);
    m.rotation.y = turn;
    AD_BOARDS.push(t);
    // local axes: along the board, and away from the pitch
    const ax = Math.cos(turn), az = -Math.sin(turn);
    const bx = -Math.sin(turn), bz = -Math.cos(turn);
    dark.push(box(length, 0.84, 0.08, x + bx * 0.06, 0.55, z + bz * 0.06, turn));
    for (let d = -length / 2 + 0.4; d < length / 2; d += 1.35) {
      const px = x + ax * d + bx * 0.18, pz = z + az * d + bz * 0.18;
      dark.push(box(0.16, 0.72, 0.14, px, 0.48, pz, turn), box(0.1, 0.08, 0.6, px + bx * 0.2, 0.17, pz + bz * 0.2, turn));
    }
  };
  board(100, 0, -39.5, 0, side);
  board(100, 0, 39.5, Math.PI, side);     // short of the corners, leaving the players a way through
  board(30, -57, -19, Math.PI / 2, end);
  board(30, -57, 19, Math.PI / 2, end);
  board(30, 57, -19, -Math.PI / 2, end);
  board(30, 57, 19, -Math.PI / 2, end);
  merged(dark, lit(0x15171a));
}

/* ------------------------------ team shelters ------------------------------ */
function buildShelters() {
  const glass = surface({ color: 0xbcd6e2, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false });
  const frame = [], seats = [], mats = [];
  for (const cx of [-13, 13]) {
    mats.push(box(9.6, 0.08, 2.8, cx, 0.17, 42.9));
    // clear curved roof from the back wall forward
    const roof = add(new THREE.CylinderGeometry(2.1, 2.1, 9, 20, 1, true, 0, Math.PI / 2), glass, cx, 0.35, 43.9);
    roof.rotation.z = Math.PI / 2;
    for (const e of [-4.5, -1.5, 1.5, 4.5]) {
      frame.push(box(0.09, 2.1, 0.09, cx + e, 1.25, 43.9));
      const rib = new THREE.TorusGeometry(2.1, 0.05, 6, 18, Math.PI / 2).rotateY(Math.PI / 2).translate(cx + e, 0.35, 43.9);
      frame.push(rib);
    }
    frame.push(box(9.1, 0.09, 0.09, cx, 2.44, 43.9), box(9.1, 0.09, 0.09, cx, 0.36, 41.8));
    for (let i = 0; i < 10; i++) {
      const sx = cx - 4 + i * 0.89;
      seats.push(box(0.6, 0.12, 0.55, sx, 0.62, 43.2), box(0.6, 0.72, 0.1, sx, 1.0, 43.5), box(0.08, 0.45, 0.08, sx, 0.4, 43.2));
    }
  }
  merged(frame, lit(0xeef0ee));
  merged(seats, lit(0x17285e));
  merged(mats, lit(0xb3362c));
}

/* ------------------------------ players' entrance ------------------------------ */
function textTexture(text, w, h, bg, fg) {
  const [c, x] = makeCanvas(w, h);
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  x.fillStyle = fg; x.font = `700 ${h * 0.6}px "Oswald", sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, w / 2, h / 2 + h * 0.03, w * 0.9);
  return canvasTex(c);
}
function buildTunnel() {
  const g = new THREE.Group();
  g.position.set(TUNNEL.wall.x, 0, TUNNEL.wall.y);
  g.rotation.y = Math.atan2(TUNNEL.inward.x, TUNNEL.inward.y);       // local +z towards the pitch
  world.add(g);
  const L = TUNNEL.mouth.distanceTo(TUNNEL.wall), W = TUNNEL.width, H = 3.1;
  const yellow = lit(0xf0b400, { side: THREE.DoubleSide, emissive: 0x3a2a00 });
  const blue = lit(0x2438a8, { emissive: 0x070d2c });
  const white = lit(0xf0eee6);
  const part = (geometry, material, x, y, z) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  // fabric walls and roof on a folding white frame
  for (const s of [-1, 1]) {
    part(new THREE.BoxGeometry(0.1, H, L), yellow, s * W / 2, H / 2 + 0.12, L / 2);
    for (let i = 0; i <= 5; i++) {
      part(new THREE.BoxGeometry(0.1, H, 0.1), white, s * (W / 2 - 0.1), H / 2 + 0.12, 0.3 + i * (L - 0.6) / 5);
      if (i === 5) continue;
      for (const lean of [-1, 1]) {
        const cross = part(new THREE.BoxGeometry(0.05, 2.5, 0.05), white,
          s * (W / 2 - 0.12), H / 2 + 0.1, 0.3 + (i + 0.5) * (L - 0.6) / 5);
        cross.rotation.x = lean * 0.62;
      }
    }
    // blue front posts
    part(new THREE.BoxGeometry(0.55, H + 0.5, 0.35), blue, s * (W / 2 + 0.05), H / 2 + 0.3, L);
  }
  part(new THREE.BoxGeometry(W + 0.1, 0.1, L), yellow, 0, H + 0.14, L / 2);
  part(new THREE.BoxGeometry(W + 0.66, 0.72, 0.36), blue, 0, H + 0.5, L);
  const sign = part(new THREE.PlaneGeometry(W * 0.92, 0.6),
    new THREE.MeshBasicMaterial({ map: textTexture(TUNNEL.title, 1024, 136, '#2438a8', '#ffffff'), toneMapped: false }),
    0, H + 0.5, L + 0.2);
  sign.castShadow = false;
  part(new THREE.PlaneGeometry(W - 0.2, H), new THREE.MeshBasicMaterial({ color: 0x090b10 }), 0, H / 2 + 0.12, 0.15);
  // blue matting from the doorway on to the grass
  const mat = part(new THREE.PlaneGeometry(W - 0.5, L + 5), lit(0x2d5fae), 0, 0.15, (L + 5) / 2);
  mat.rotation.x = -Math.PI / 2;
  mat.castShadow = false;
}

/* --------------------------- loose equipment --------------------------- */
function buildEquipment() {
  // sponsor mat on the grass in front of the west touchline
  const mat = add(new THREE.PlaneGeometry(10, 2.2),
    surface({ map: textTexture('YOUR BRAND HERE', 1024, 226, '#b23a86', '#ffffff') }), 0, 0.14, 36.6);
  mat.rotation.x = -Math.PI / 2;

  // loudspeaker and camera cases near the corners and behind the goals
  const cases = [], stands = [];
  for (const [x, z] of [[59, -38], [-59, -38], [-59, 38], [60, 1.5], [-60, -1.5], [0, -42.5], [30, -42.5], [-30, -42.5]]) {
    cases.push(box(1.1, 1, 0.8, x, 1.1, z, Math.atan2(x, z)));
    stands.push(box(0.12, 0.6, 0.12, x, 0.4, z));
  }
  merged(cases, lit(0x101113), true);
  merged(stands, lit(0x33363a));

  // white plastic chairs, behind the goals and by the entrance
  const chairs = [];
  const chair = (x, z, turn) => {
    const parts = [new THREE.BoxGeometry(0.48, 0.06, 0.46).translate(0, 0.58, 0),
      new THREE.BoxGeometry(0.48, 0.5, 0.06).translate(0, 0.88, -0.22)];
    for (const lx of [-0.2, 0.2]) {
      for (const lz of [-0.19, 0.19]) parts.push(new THREE.BoxGeometry(0.05, 0.46, 0.05).translate(lx, 0.35, lz));
    }
    for (const p of parts) chairs.push(p.rotateY(turn).translate(x, 0, z));
  };
  for (const [x, z] of [[62.5, -9], [62.5, 10.5], [-62.5, -11], [-62.5, 8], [57, 45], [47, 44.5], [2.2, 44], [-2.2, 44]]) {
    chair(x, z, Math.atan2(-x, -z));
  }
  merged(chairs, lit(0xf2efe3));
}

export function buildPitchSide() {
  buildGroundSurface();
  buildGoals();
  buildBoards();
  buildShelters();
  buildTunnel();
  buildEquipment();
}
