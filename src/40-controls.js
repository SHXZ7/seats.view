import * as THREE from 'three';
import { provide } from './late.js';
import { baseFov, camera, canvas, clamp, damp, easeIO } from './00-core.js';
import { STAD } from './10-stadium.js';

/* =========================================================================
   CAMERA — two modes:
     orbit  circle around the stadium (browsing)
     look   stay at one point and turn your head (seat and pitch views)
   Moving between them is a short flight.
   ========================================================================= */

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LOOK_K = 0.0028;

export const VIEWS = {
  overview: { theta: 1.15, phi: 1.15, dist: 340, tx: 0, ty: 10, tz: 0 },
  above: { theta: Math.PI / 2, phi: 0.12, dist: 410, tx: 0, ty: 0, tz: 0 },
  pitch: { eye: [0, 1.9, 46], target: [0, 1.4, 0] },
  tunnel: { eye: [41, 2.6, 30], target: [58, 2, 45] }
};

export const CAM = {
  mode: 'orbit',
  orbit: { ...VIEWS.overview },     // shown
  goal: { ...VIEWS.overview },      // moving towards
  look: { pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 62 },
  flight: null,
  fix: new THREE.Vector3(),         // moves the orbit camera clear of the roof and stands
  frame: { x: 0, y: 0, gx: 0, gy: 0 }   // screen shift that keeps panels from covering the subject
};

const portraitFactor = () => clamp(0.8 / (innerWidth / innerHeight), 1, 1.35);

/* how close the orbit view may come to the point it circles */
const NEAREST = 22, FARTHEST = 620;
const CLEAR_Y = 42;                 // above this height nothing is in the way

const orbitPoint = (o, phi, out, back = 1) => {
  const d = o.dist * portraitFactor() * back;
  return out.set(
    o.tx + Math.cos(o.theta) * Math.sin(phi) * d,
    o.ty + Math.cos(phi) * d,
    o.tz + Math.sin(o.theta) * Math.sin(phi) * d
  );
};

/* height of the stands (or outer wall) at a distance out from the middle */
function standHeight(a) {
  if (a > STAD.facadeA) return 0;
  const top = STAD.tiers[STAD.tiers.length - 1];
  if (a > top.A0 + top.rows * top.depth) return STAD.roofInY - 1;
  let y = 0;
  for (const t of STAD.tiers) {
    if (a < t.A0) break;
    y = t.y0 + Math.min(t.rows, (a - t.A0) / t.depth) * t.rise;
  }
  return y;
}

/* open sky, the open middle of the bowl, or well outside the walls */
function isClear(p) {
  if (p.y >= CLEAR_Y) return true;
  const a = ovalRadiusAt(p.x, p.z);
  if (a < STAD.roofInA - 3) return p.y > standHeight(a) + 3.5;
  return a > STAD.roofOutA + 3 && p.y > 6;
}

/* nothing of the roof, stands or wall between the camera and the place it looks at */
const sight = new THREE.Vector3(), aim = new THREE.Vector3();
function inView(from, o) {
  aim.set(o.tx, o.ty, o.tz);
  for (let i = 1; i <= 14; i++) {
    sight.lerpVectors(from, aim, i / 16);
    if (sight.y >= CLEAR_Y) continue;
    const a = ovalRadiusAt(sight.x, sight.z);
    const roof = a > STAD.roofInA && a < STAD.roofOutA && sight.y > STAD.roofInY - 0.5 && sight.y < STAD.roofOutY + 1;
    if (roof || sight.y < standHeight(a) - 0.8) return false;
  }
  return true;
}

/* If a close-up would put the camera inside the building, or hide the place
   being looked at, tilt up or down to the nearest good angle, backing away only
   if no angle works. Returns how far to move from the wanted position. */
const CLOSE = 150;
function clearance(o) {
  const wanted = orbitPoint(o, o.phi, new THREE.Vector3());
  const p = new THREE.Vector3();
  const good = () => isClear(p) && (o.dist >= CLOSE || inView(p, o));
  for (const back of [1, 1.6, 2.6, 4]) {
    for (let i = 0; i <= 20; i++) {
      for (const side of i ? [-1, 1] : [0]) {
        const phi = o.phi + side * i * 0.07;
        if (phi < 0.12 || phi > 1.5) continue;
        orbitPoint(o, phi, p, back);
        if (good()) return p.sub(wanted);
      }
    }
  }
  orbitPoint(o, 0.12, p, 4);
  p.y = Math.max(p.y, CLEAR_Y);
  return p.sub(wanted);
}

function orbitPose(o, pos, quat) {
  orbitPoint(o, o.phi, pos).add(CAM.fix);
  const m = new THREE.Matrix4().lookAt(pos, new THREE.Vector3(o.tx, o.ty, o.tz), camera.up);
  quat.setFromRotationMatrix(m);
}

function startFlight(toPos, toQuat, toFov, lift) {
  if (reducedMotion) { camera.position.copy(toPos); camera.quaternion.copy(toQuat); setFov(toFov); return; }
  const from = camera.position.clone();
  // arc over the roof, so the flight does not pass through the stands
  const mid = from.clone().add(toPos).multiplyScalar(0.5);
  mid.y = Math.max(from.y, toPos.y) + lift;
  CAM.flight = {
    from, mid, to: toPos.clone(),
    fromQ: camera.quaternion.clone(), toQ: toQuat.clone(),
    fromFov: camera.fov, toFov, start: performance.now(),
    // a step to the next seat is quick; longer trips take their time
    dur: from.distanceTo(toPos) < 4 ? 0.25 : clamp(from.distanceTo(toPos) / 160, 0.55, 1.6)
  };
}

function setFov(f) {
  if (Math.abs(camera.fov - f) < 0.01) return;
  camera.fov = f;
  camera.updateProjectionMatrix();
}

/* browse around the stadium; pass only the values that should change */
export function orbitTo(change) {
  const wasLooking = CAM.mode !== 'orbit';
  if (change.theta !== undefined) {
    // turn the short way round
    const cur = wasLooking ? CAM.goal.theta : CAM.orbit.theta;
    change = { ...change, theta: cur + Math.atan2(Math.sin(change.theta - cur), Math.cos(change.theta - cur)) };
  }
  // a named view circles the middle of the ground again
  Object.assign(CAM.goal, { tx: 0, tz: 0 }, change);
  if (wasLooking) {
    CAM.mode = 'orbit';
    Object.assign(CAM.orbit, CAM.goal);
    const p = new THREE.Vector3(), q = new THREE.Quaternion();
    CAM.fix.copy(clearance(CAM.orbit));
    orbitPose(CAM.orbit, p, q);
    startFlight(p, q, baseFov(), 30);
  }
}

/* stand at eye and face target */
export function lookFrom(eye, target) {
  const l = CAM.look;
  CAM.mode = 'look';
  CAM.glance = null;
  l.pos.copy(eye);
  const d = target.clone().sub(eye).normalize();
  l.yaw = Math.atan2(-d.x, -d.z);
  l.pitch = Math.asin(clamp(d.y, -1, 1));
  l.fov = baseFov();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(l.pitch, l.yaw, 0, 'YXZ'));
  startFlight(l.pos, q, l.fov, camera.position.distanceTo(l.pos) > 12 ? 24 : 0);
}

export function setFraming(x, y) { CAM.frame.gx = x; CAM.frame.gy = y; }

/* In a seat view, turn smoothly towards a point and zoom to `fov`.
   endGlance() turns back; dragging or zooming takes over at any time. */
export function glanceAt(point, fov) {
  if (CAM.mode !== 'look') return;
  const l = CAM.look;
  const back = CAM.glance?.back ?? { yaw: l.yaw, pitch: l.pitch, fov: l.fov };
  const d = point.clone().sub(l.pos).normalize();
  CAM.glance = { yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(clamp(d.y, -1, 1)), fov, back, returning: false };
}
export function endGlance() {
  if (CAM.glance) Object.assign(CAM.glance, CAM.glance.back, { returning: true });
}
function followGlance(dt) {
  const g = CAM.glance, l = CAM.look;
  if (!g) return;
  const turnBy = Math.atan2(Math.sin(g.yaw - l.yaw), Math.cos(g.yaw - l.yaw));
  const k = 1 - Math.exp(-3.2 * dt);
  l.yaw += turnBy * k;
  l.pitch += (g.pitch - l.pitch) * k;
  l.fov += (g.fov - l.fov) * k;
  if (g.returning && Math.abs(turnBy) < 0.003 && Math.abs(g.fov - l.fov) < 0.1) CAM.glance = null;
}

function turn(dx, dy) {
  if (CAM.flight) return;
  CAM.glance = null;
  if (CAM.mode === 'orbit') {
    CAM.goal.theta += dx * LOOK_K * 1.2;
    CAM.goal.phi = clamp(CAM.goal.phi - dy * LOOK_K, 0.12, 1.4);
  } else {
    const k = LOOK_K * CAM.look.fov / 62;
    CAM.look.yaw += dx * k;
    CAM.look.pitch = clamp(CAM.look.pitch + dy * k, -1.2, 1.0);
  }
}
/* the first thing the eye meets at a point on the screen: roof, stand or ground */
const ray = new THREE.Raycaster();
function pointUnder(x, y) {
  ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), camera);
  const p = new THREE.Vector3();
  for (let t = 2; t < 900; t += 1.5) {
    ray.ray.at(t, p);
    if (p.y > CLEAR_Y) continue;
    const a = ovalRadiusAt(p.x, p.z);
    const roof = a > STAD.roofInA && a < STAD.roofOutA && p.y > STAD.roofInY - 1 && p.y < STAD.roofOutY + 1;
    if (roof || p.y <= standHeight(a)) return p;
  }
  return null;
}

/* zoom about the place under the pointer (x, y); zooming out drifts back to the middle */
function zoom(factor, x, y) {
  if (CAM.mode !== 'orbit') {
    CAM.glance = null;
    CAM.look.fov = clamp(CAM.look.fov * factor, 14, 85);
    return;
  }
  if (CAM.flight) return;
  const g = CAM.goal, before = g.dist;
  g.dist = clamp(before * factor, NEAREST, FARTHEST);
  if (g.dist < before) {
    const p = pointUnder(x, y);
    if (!p) return;
    const k = 1 - g.dist / before;
    g.tx = clamp(g.tx + (p.x - g.tx) * k, -130, 130);
    g.ty = clamp(g.ty + (p.y - g.ty) * k, 0, 36);
    g.tz = clamp(g.tz + (p.z - g.tz) * k, -110, 110);
  } else if (g.dist > before) {
    const home = VIEWS.overview;
    const k = clamp((g.dist - before) / Math.max(1, home.dist - before), 0, 1);
    g.tx -= g.tx * k;
    g.ty += (home.ty - g.ty) * k;
    g.tz -= g.tz * k;
  }
}

/* ------------------------------- input ------------------------------- */
const pointers = new Map();
let pinch = 0;
const spread = () => {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};
const middle = () => {
  const [a, b] = [...pointers.values()];
  return [(a.x + b.x) / 2, (a.y + b.y) / 2];
};
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (pointers.size === 2) pinch = spread();
  document.body.classList.add('grabbing');
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 1) turn(dx, dy);
  else if (pointers.size === 2) {
    const s = spread();
    if (s > 0 && pinch > 0) zoom(pinch / s, ...middle());
    pinch = s;
  }
});
const release = (e) => {
  pointers.delete(e.pointerId);
  if (!pointers.size) document.body.classList.remove('grabbing');
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  // a wheel notch is one full step; a touchpad sends many small ones
  const notches = clamp(e.deltaY * (e.deltaMode === 1 ? 33 : 1) / 100, -1, 1);
  zoom(Math.exp(notches * 0.13), e.clientX, e.clientY);
}, { passive: false });

/* arrow keys turn the view when no form control has focus */
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, dialog')) return;
  // in a seat view the plain arrows change seat; Shift + arrows turn the head
  if (document.body.classList.contains('viewing') ? !e.shiftKey : e.target.closest?.('button')) return;
  const step = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] }[e.key];
  if (!step) return;
  e.preventDefault();
  turn(step[0], step[1]);
});

/* ------------------------------ updating ------------------------------ */
function applyFraming(dt) {
  const f = CAM.frame;
  f.x = damp(f.x, f.gx, 5, dt);
  f.y = damp(f.y, f.gy, 5, dt);
  camera.setViewOffset(innerWidth, innerHeight, f.x, f.y, innerWidth, innerHeight);
}

export function updateCamera(dt) {
  applyFraming(dt);
  const o = CAM.orbit, g = CAM.goal;
  const f = CAM.flight;
  if (f) {
    // timed by the clock, so a slow device still arrives on time
    const done = Math.min(1, (performance.now() - f.start) / (f.dur * 1000));
    const k = easeIO(done), a = (1 - k) * (1 - k), b = 2 * (1 - k) * k, c = k * k;
    camera.position.set(
      a * f.from.x + b * f.mid.x + c * f.to.x,
      a * f.from.y + b * f.mid.y + c * f.to.y,
      a * f.from.z + b * f.mid.z + c * f.to.z
    );
    camera.quaternion.slerpQuaternions(f.fromQ, f.toQ, k);
    setFov(f.fromFov + (f.toFov - f.fromFov) * k);
    if (done >= 1) CAM.flight = null;
    return;
  }
  if (CAM.mode === 'orbit') {
    for (const key of ['theta', 'phi', 'dist', 'tx', 'ty', 'tz']) o[key] = damp(o[key], g[key], 6, dt);
    CAM.fix.lerp(clearance(o), 1 - Math.exp(-10 * dt));
    orbitPose(o, camera.position, camera.quaternion);
    setFov(baseFov());
  } else {
    followGlance(dt);
    camera.position.copy(CAM.look.pos);
    camera.rotation.set(CAM.look.pitch, CAM.look.yaw, 0, 'YXZ');
    setFov(CAM.look.fov);
  }
}

/* start outside, looking at the stadium */
export function resetCamera() {
  CAM.mode = 'orbit';
  CAM.flight = null;
  Object.assign(CAM.goal, VIEWS.overview);
  Object.assign(CAM.orbit, VIEWS.overview);
  CAM.fix.set(0, 0, 0);
  orbitPose(CAM.orbit, camera.position, camera.quaternion);
}

/* distance-from-centre measure used to fade the outer name signs */
function ovalRadiusAt(x, z) {
  let lo = 20, hi = 400;
  const n = 2.15, off = STAD.off;
  for (let i = 0; i < 34; i++) {
    const mid = (lo + hi) / 2;
    const v = Math.pow(Math.abs(x) / mid, n) + Math.pow(Math.abs(z) / (mid - off), n);
    if (v > 1) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

provide('ovalRadiusAt', () => ovalRadiusAt);
