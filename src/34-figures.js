import * as THREE from 'three';
import { LOW_POWER, S, TAU, canvasTex, makeCanvas, mergeGeoms, rand, surface } from './00-core.js';

/* =========================================================================
   FIGURES — jointed people for the pitch: shaped limbs, kit with trim and
   numbers, faces and hair, and movement for running, kicking, diving,
   sitting and celebrating. Each body part is one instanced mesh shared by
   everyone, so a full pitch costs only a few dozen draw calls.
   ========================================================================= */

const GROUND = 0.12;
const ROUND = LOW_POWER ? 7 : 12;                 // sides around a limb
const SKINS = [0xc08457, 0xa56d44, 0x8a5632, 0x6d4128, 0xd09a70, 0x96603c];
const HAIRS = [0x0d0a08, 0x15100c, 0x1d140e, 0x0a0908];

/* ------------------------------ shapes ------------------------------ */
/* a limb turned from [height, radius] pairs, listed from top to bottom */
function limb(profile, depth = 1, sides = ROUND) {
  const points = [...profile].reverse().map(([y, r]) => new THREE.Vector2(r, y));
  points.unshift(new THREE.Vector2(0.001, points[0].y));
  points.push(new THREE.Vector2(0.001, points[points.length - 1].y));
  return new THREE.LatheGeometry(points, sides).scale(1, 1, depth);
}
const ball = (r, sx, sy, sz, x = 0, y = 0, z = 0) =>
  new THREE.SphereGeometry(r, ROUND, Math.ceil(ROUND * 0.7)).scale(sx, sy, sz).translate(x, y, z);
/* one geometry from several (all given an index so they can be joined) */
const join = (...list) => mergeGeoms(list.map(g => g.index ? g : g.setIndex([...Array(g.attributes.position.count).keys()])));
const cap = (from, sweep, r, y, z) =>
  new THREE.SphereGeometry(r, ROUND, 8, 0, TAU, from, sweep).scale(0.95, 1.12, 1.04).translate(0, y, z);

const TORSO = [[0.50, 0.05], [0.465, 0.12], [0.42, 0.178], [0.35, 0.182], [0.24, 0.155],
  [0.12, 0.132], [0.02, 0.14], [-0.02, 0.138]];
/* a narrow band of shirt just proud of the torso, down one side */
const sideStripe = (angle) => new THREE.LatheGeometry(
  [...TORSO].slice(1).reverse().map(([y, r]) => new THREE.Vector2(r * 1.02, y)), 3, angle - 0.16, 0.32).scale(1, 1, 0.62);

/* name: [bone, per side?, colour, shape] */
const PARTS = {
  /* trunk */
  torso: ['spine', false, 'shirt', () => limb(TORSO, 0.62)],
  waist: ['pelvis', false, 'shorts', () => limb([[0.09, 0.138], [0.03, 0.148], [-0.05, 0.142], [-0.11, 0.095]], 0.74)],
  collar: ['spine', false, 'trim', () => new THREE.TorusGeometry(0.058, 0.012, 6, ROUND).rotateX(Math.PI / 2).translate(0, 0.492, 0.004)],
  stripes: ['spine', false, 'trim', () => join(sideStripe(Math.PI / 2), sideStripe(-Math.PI / 2))],
  neck: ['spine', false, 'skin', () => limb([[0.565, 0.052], [0.515, 0.054], [0.465, 0.07]], 0.95)],
  /* head */
  head: ['head', false, 'skin', () => join(
    ball(0.105, 0.92, 1.14, 1),
    ball(0.055, 1.25, 0.8, 1, 0, -0.07, 0.035),                       // jaw
    ball(0.02, 0.8, 1.1, 1.1, 0, -0.012, 0.106),                      // nose
    ball(0.024, 0.45, 1.1, 0.8, -0.098, 0, 0), ball(0.024, 0.45, 1.1, 0.8, 0.098, 0, 0))],
  face: ['head', false, 'hair', () => join(
    ball(0.011, 1.3, 0.8, 0.6, -0.036, 0.018, 0.097), ball(0.011, 1.3, 0.8, 0.6, 0.036, 0.018, 0.097),
    new THREE.BoxGeometry(0.036, 0.007, 0.008).translate(-0.036, 0.042, 0.099),
    new THREE.BoxGeometry(0.036, 0.007, 0.008).translate(0.036, 0.042, 0.099),
    new THREE.BoxGeometry(0.034, 0.008, 0.008).translate(0, -0.05, 0.097))],
  hairShort: ['head', false, 'hair', () => join(cap(0, 0.95, 0.11, 0.006, -0.006), cap(0, 1.75, 0.108, 0.002, -0.012).rotateX(-0.68))],
  hairFull: ['head', false, 'hair', () => join(cap(0, 0.98, 0.118, 0.016, -0.004), cap(0, 1.8, 0.114, 0.006, -0.014).rotateX(-0.7),
    ball(0.058, 1.25, 0.6, 1.1, 0, 0.12, 0.012))],
  hairCrop: ['head', false, 'hair', () => cap(0, 1.15, 0.107, 0.004, -0.006).rotateX(-0.38)],
  beard: ['head', false, 'hair', () => new THREE.SphereGeometry(0.062, ROUND, 6, 0, TAU, 1.9, 1.2).scale(1.3, 0.9, 1.04).translate(0, -0.062, 0.038)],
  /* arms: shoulder bone, then elbow bone */
  sleeve: ['shoulders', true, 'shirt', () => limb([[0.044, 0.012], [0.024, 0.048], [-0.03, 0.056], [-0.16, 0.049]])],
  cuff: ['shoulders', true, 'trim', () => limb([[-0.15, 0.053], [-0.175, 0.051]])],
  upperArm: ['shoulders', true, 'skin', () => limb([[-0.12, 0.047], [-0.2, 0.043], [-0.3, 0.032]])],
  forearm: ['elbows', true, 'skin', () => join(ball(0.033, 1, 1, 1),
    limb([[0, 0.033], [-0.07, 0.04], [-0.18, 0.029], [-0.25, 0.021]]))],
  hand: ['elbows', true, 'hands', () => join(ball(0.032, 0.75, 1.5, 1, 0, -0.285, 0.004),
    ball(0.013, 0.9, 1.6, 0.9, 0, -0.265, 0.032))],
  /* legs: hip bone, knee bone, ankle bone */
  shortsLeg: ['hips', true, 'shorts', () => limb([[0.05, 0.075], [-0.03, 0.098], [-0.14, 0.088], [-0.235, 0.076]])],
  thigh: ['hips', true, 'legs', () => limb([[-0.18, 0.074], [-0.28, 0.066], [-0.39, 0.052], [-0.45, 0.047]])],
  knee: ['knees', true, 'knees', () => join(ball(0.05, 0.96, 1.05, 1.04), limb([[0, 0.048], [-0.085, 0.05]]))],
  sock: ['knees', true, 'socks', () => limb([[-0.065, 0.055], [-0.13, 0.062], [-0.23, 0.052], [-0.34, 0.035], [-0.43, 0.034]])],
  band: ['knees', true, 'trim', () => limb([[-0.075, 0.059], [-0.1, 0.0615]])],
  boot: ['ankles', true, 'boots', () => join(ball(0.052, 1, 0.82, 1.15, 0, -0.018, 0.006),
    ball(0.047, 1.02, 0.62, 1.75, 0, -0.036, 0.062))],
  sole: ['ankles', true, 'soles', () => new THREE.BoxGeometry(0.088, 0.016, 0.2).translate(0, -0.066, 0.045)]
};

/* ------------------------------ skeleton ------------------------------ */
function makeSkeleton() {
  const root = new THREE.Object3D();
  root.rotation.order = 'YXZ';
  const bone = (parent, x, y, z) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const pelvis = bone(root, 0, 0.95, 0);
  const spine = bone(pelvis, 0, 0.06, 0);
  const head = bone(spine, 0, 0.645, 0.008);
  const shoulders = [-1, 1].map(s => bone(spine, s * 0.2, 0.4, 0));
  const elbows = shoulders.map(a => bone(a, 0, -0.3, 0));
  const hips = [-1, 1].map(s => bone(pelvis, s * 0.092, -0.03, 0));
  const knees = hips.map(h => bone(h, 0, -0.44, 0));
  const ankles = knees.map(k => bone(k, 0, -0.42, 0));
  return { root, pelvis, spine, head, shoulders, elbows, hips, knees, ankles };
}

/* give a person bones and their own build, face and hair */
export function dressFigure(p) {
  p.bones = makeSkeleton();
  const tall = 0.95 + rand() * 0.09, wide = 0.94 + rand() * 0.12;
  p.bones.root.scale.set(tall * wide, tall, tall * wide);
  p.look = {
    skin: SKINS[Math.floor(rand() * SKINS.length)],
    hair: HAIRS[Math.floor(rand() * HAIRS.length)],
    style: ['hairShort', 'hairShort', 'hairFull', 'hairCrop'][Math.floor(rand() * 4)],
    beard: rand() < 0.42,
    boots: [0x101114, 0x101114, 0xeef0f2, 0xe6451c, 0x1f9fd0][Math.floor(rand() * 5)]
  };
}

function colourOf(p, key) {
  const c = p.colours, trousers = p.kind === 'staff';
  switch (key) {
    case 'skin': return p.look.skin;
    case 'hair': return p.look.hair;
    case 'shirt': return c.shirt;
    case 'shorts': return c.shorts;
    case 'trim': return c.trim ?? c.shirt;
    case 'socks': return trousers ? c.shorts : c.socks;
    case 'legs': return trousers ? c.shorts : p.look.skin;     // staff wear trousers
    case 'knees': return trousers ? c.shorts : p.look.skin;
    case 'hands': return p.keeper ? 0xf2f2ee : p.look.skin;    // keepers wear gloves
    case 'boots': return trousers ? 0x14151a : p.look.boots;
    default: return 0x2b2d30;
  }
}

/* ------------------------------ movement ------------------------------ */
const ease = (u) => u * u * (3 - 2 * u);

export function poseFigure(p, dt) {
  const b = p.bones;
  const run = Math.min(1, p.speed / 5.8);
  const walk = Math.min(1, p.speed / 1.6);
  const moving = p.speed > 0.2;
  p.phase += dt * (moving ? 3.2 + p.speed * 1.35 : 1.1);
  p.kick = Math.max(0, p.kick - dt);
  const ph = p.phase;
  const idle = 1 - walk;

  b.root.position.set(p.x, GROUND, p.z);
  b.root.rotation.set(0, p.heading, 0);
  b.pelvis.position.set(Math.sin(ph * 0.8) * 0.018 * idle, 0.95 + Math.abs(Math.cos(ph)) * 0.055 * run - 0.035 * walk, 0);
  b.pelvis.rotation.set(0, -Math.sin(ph) * 0.13 * walk, Math.sin(ph) * 0.04 * walk);
  b.spine.rotation.set(0.04 + 0.24 * run, Math.sin(ph) * 0.24 * walk, Math.sin(ph * 0.8) * 0.02 * idle);
  b.head.rotation.set(-0.16 * run + Math.sin(ph * 0.5) * 0.04 * idle, Math.sin(ph * 0.37) * 0.25 * idle - Math.sin(ph) * 0.1 * walk, 0);

  // legs: the thigh swings; the knee folds while the foot comes forward
  const stride = walk * (0.34 + 0.55 * run);
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, q = ph + i * Math.PI;
    const forward = Math.sin(q), recover = Math.max(0, Math.cos(q));
    b.hips[i].rotation.set(-forward * stride - 0.1 * run - 0.03, 0, s * 0.025);
    b.knees[i].rotation.set(0.07 + walk * (0.1 + recover * recover * (0.7 + 1.35 * run)), 0, 0);
    b.ankles[i].rotation.set(-0.05 + walk * (Math.sin(q - 0.9) * 0.3), 0, 0);
    // arms swing against the legs, elbows bent more the faster they run
    b.shoulders[i].rotation.set(forward * walk * (0.3 + 0.65 * run) + 0.02, 0, s * (0.09 + 0.07 * run));
    b.elbows[i].rotation.set(-0.16 - walk * (0.25 + 1.15 * run) - Math.max(0, -forward) * 0.3 * run, 0, 0);
  }

  if (p.sit > 0) {
    b.pelvis.position.set(0, 0.95 - p.sit - 0.02, 0);
    b.pelvis.rotation.set(0, 0, 0);
    b.spine.rotation.set(0.1 + Math.sin(ph * 0.4) * 0.03, 0, 0);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      b.hips[i].rotation.set(-1.5, 0, s * 0.1);
      b.knees[i].rotation.set(1.45, 0, 0);
      b.ankles[i].rotation.set(0.05, 0, 0);
      b.shoulders[i].rotation.set(-0.35, 0, s * 0.08);
      b.elbows[i].rotation.set(-1.0, 0, 0);
    }
  }

  if (p.kick > 0) {                 // draw the right leg back, then swing through
    const u = 1 - p.kick / KICK;
    const swing = u < 0.35 ? 0.75 * ease(u / 0.35) : 0.75 - 2.2 * ease(Math.min(1, (u - 0.35) / 0.4));
    b.hips[1].rotation.set(swing, 0, 0.06);
    b.knees[1].rotation.set(u < 0.35 ? 1.5 * ease(u / 0.35) : 1.5 * (1 - ease(Math.min(1, (u - 0.35) / 0.3))), 0, 0);
    b.ankles[1].rotation.set(0.45, 0, 0);
    b.knees[0].rotation.x = 0.3;
    b.spine.rotation.set(0.12, -0.35 * Math.sin(u * Math.PI), -0.14);
    b.shoulders[0].rotation.set(-0.3, 0, -0.9 * Math.sin(u * Math.PI) - 0.1);
    b.shoulders[1].rotation.set(0.5, 0, 0.35);
  }

  if (p.keeper && !moving && !p.dive) {    // goalkeeper's ready stance
    b.pelvis.position.y = 0.86;
    b.spine.rotation.x = 0.3;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      b.hips[i].rotation.set(-0.5, 0, s * 0.2);
      b.knees[i].rotation.x = 0.75;
      b.ankles[i].rotation.x = -0.25;
      b.shoulders[i].rotation.set(-0.45, 0, s * 0.55);
      b.elbows[i].rotation.x = -0.75;
    }
  }

  if (p.dive) {                            // full stretch across the goal
    p.dive.t += dt;
    const u = p.dive.t / DIVE;
    if (u >= 1) p.dive = null;
    else {
      const out = ease(Math.min(1, u / 0.4)) * (u > 0.75 ? 1 - ease((u - 0.75) / 0.25) : 1);
      b.root.rotation.z = -p.dive.side * 1.42 * out;
      b.root.position.y = GROUND + Math.sin(Math.min(1, u / 0.7) * Math.PI) * 0.65;
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1;
        b.shoulders[i].rotation.set(0, 0, s * (0.5 + 2.3 * out));
        b.elbows[i].rotation.x = -0.15;
        b.hips[i].rotation.set(-0.1, 0, s * 0.18);
        b.knees[i].rotation.x = i ? 0.7 * out : 0.15;
      }
    }
  }

  if (p.sad) {                              // head down, hands on hips
    b.spine.rotation.x += 0.22;
    b.head.rotation.set(0.45, 0, 0);
    if (!moving) {
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1;
        b.shoulders[i].rotation.set(0.2, 0, s * 0.55);
        b.elbows[i].rotation.set(-0.9, 0, -s * 0.7);
      }
    }
  }

  if (p.kneel) {                            // sliding on both knees, arms flung wide
    b.pelvis.position.set(0, 0.53, 0);
    b.pelvis.rotation.set(0, 0, 0);
    b.spine.rotation.set(-0.28, 0, 0);
    b.head.rotation.set(-0.3, 0, 0);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      b.hips[i].rotation.set(0.05, 0, s * 0.12);
      b.knees[i].rotation.set(1.6, 0, 0);
      b.ankles[i].rotation.set(0.5, 0, 0);
      b.shoulders[i].rotation.set(0.1, 0, s * (2.0 + Math.sin(ph * 4) * 0.12));
      b.elbows[i].rotation.set(-0.25, 0, 0);
    }
  }

  if (p.cheer) {
    b.root.position.y += Math.max(0, Math.sin(ph * 2.2)) * 0.22;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      b.shoulders[i].rotation.set(Math.sin(ph) * 0.15, 0, s * (2.55 + Math.sin(ph * 3 + i) * 0.2));
      b.elbows[i].rotation.set(-0.35, 0, 0);
    }
  }
  b.root.updateMatrixWorld(true);
}

export const KICK = 0.45;
export const DIVE = 1.1;

/* ------------------------------- drawing ------------------------------- */
function numberTexture(n, ink) {
  const [c, x] = makeCanvas(128, 128);
  x.fillStyle = ink;
  x.font = '700 104px "Oswald", sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(String(n), 64, 70);
  return canvasTex(c);
}

/* meshes for a fixed cast; call draw(index) after posing, then commit() */
export function createFigureRig(people) {
  const group = new THREE.Group();
  const material = surface({});
  const colour = new THREE.Color();
  const meshes = [];
  for (const [name, [bone, paired, key, shape]] of Object.entries(PARTS)) {
    // hair styles and beards are only needed by some
    const wanted = people.map((p, i) => i).filter(i => {
      const look = people[i].look;
      if (name.startsWith('hair')) return look.style === name;
      if (name === 'beard') return look.beard;
      return true;
    });
    if (!wanted.length) continue;
    const mesh = new THREE.InstancedMesh(shape(), material, wanted.length * (paired ? 2 : 1));
    mesh.frustumCulled = false;
    const slot = new Map(wanted.map((personIndex, k) => [personIndex, paired ? k * 2 : k]));
    for (const [i, at] of slot) {
      colour.setHex(colourOf(people[i], key));
      mesh.setColorAt(at, colour);
      if (paired) mesh.setColorAt(at + 1, colour);
    }
    meshes.push({ mesh, bone, paired, slot });
    group.add(mesh);
  }

  // numbers on the back and a small one on the chest
  const plates = people.map((p) => {
    if (p.number === undefined) return null;
    const map = numberTexture(p.number, p.ink);
    const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
    return [[0.2, 0.28, -0.128, Math.PI], [0.085, 0.34, 0.123, 0]].map(([size, y, z, turn]) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
      mesh.matrixAutoUpdate = false;
      const local = new THREE.Matrix4().makeRotationY(turn).setPosition(turn ? 0 : 0.07, y, z);
      group.add(mesh);
      return { mesh, local };
    });
  });

  // floodlit players throw four faint shadows; by day there is one
  const shade = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
  const disc = new THREE.CircleGeometry(0.34, 14).rotateX(-Math.PI / 2);
  const shadows = new THREE.InstancedMesh(disc, shade, people.length * 4);
  shadows.frustumCulled = false;
  group.add(shadows);
  const q = new THREE.Quaternion(), pos = new THREE.Vector3(), size = new THREE.Vector3(), m4 = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);

  function shadowFor(i, p) {
    const night = S.night > 0.5;
    const lift = Math.max(0, p.bones.root.position.y - GROUND);
    for (let k = 0; k < 4; k++) {
      const angle = night ? Math.PI / 4 + k * Math.PI / 2 : 1.15;
      const length = night ? 1.5 : k ? 0 : 1.9;
      const reach = length * 0.3 + lift * 0.5;
      pos.set(p.x + Math.cos(angle) * reach, GROUND + 0.025 + k * 0.002, p.z + Math.sin(angle) * reach);
      q.setFromAxisAngle(up, -angle);
      size.set(length, 1, length ? 0.55 : 0);
      shadows.setMatrixAt(i * 4 + k, m4.compose(pos, q, size));
    }
  }

  return {
    group,
    draw(i) {
      const p = people[i];
      for (const { mesh, bone, paired, slot } of meshes) {
        const at = slot.get(i);
        if (at === undefined) continue;
        if (paired) {
          mesh.setMatrixAt(at, p.bones[bone][0].matrixWorld);
          mesh.setMatrixAt(at + 1, p.bones[bone][1].matrixWorld);
        } else mesh.setMatrixAt(at, p.bones[bone].matrixWorld);
      }
      if (plates[i]) {
        for (const { mesh, local } of plates[i]) {
          mesh.matrix.multiplyMatrices(p.bones.spine.matrixWorld, local);
          mesh.matrixWorldNeedsUpdate = true;
        }
      }
      shadowFor(i, p);
    },
    commit() {
      for (const { mesh } of meshes) mesh.instanceMatrix.needsUpdate = true;
      shadows.instanceMatrix.needsUpdate = true;
    }
  };
}
