import * as THREE from 'three';
import { LOW_POWER, TAU, rand, world } from './00-core.js';

/* =========================================================================
   CONFETTI — a shower of yellow and white paper over a goal celebration.
   ========================================================================= */

const COUNT = LOW_POWER ? 350 : 800;
const SECONDS = 9;
const SHADES = [0xffd100, 0xffd100, 0xffe45c, 0xffffff, 0x1b3f86];

let mesh = null, left = 0;
const bits = [];
const d = new THREE.Object3D();

function build() {
  mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.13, 0.085),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }),
    COUNT
  );
  mesh.frustumCulled = false;
  const colour = new THREE.Color();
  for (let i = 0; i < COUNT; i++) mesh.setColorAt(i, colour.setHex(SHADES[i % SHADES.length]));
  mesh.visible = false;
  world.add(mesh);
}

/* start a shower above the pitch at (x, z) */
export function dropConfetti(x, z) {
  if (!mesh) build();
  bits.length = 0;
  for (let i = 0; i < COUNT; i++) {
    const r = Math.sqrt(rand()) * 13, a = rand() * TAU;
    bits.push({
      x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, y: 3 + rand() * 13,
      fall: 1 + rand() * 1.4, sway: rand() * TAU, spin: 2 + rand() * 6
    });
  }
  left = SECONDS;
  mesh.visible = true;
}

export function stopConfetti() {
  left = 0;
  if (mesh) mesh.visible = false;
}

export function updateConfetti(dt, t) {
  if (left <= 0) return;
  left -= dt;
  if (left <= 0) { stopConfetti(); return; }
  bits.forEach((b, i) => {
    b.y = Math.max(0.16, b.y - b.fall * dt);
    const lying = b.y <= 0.16;
    d.position.set(
      b.x + (lying ? 0 : Math.sin(t * 2 + b.sway) * 0.35), b.y,
      b.z + (lying ? 0 : Math.cos(t * 1.6 + b.sway) * 0.35));
    d.rotation.set(lying ? -Math.PI / 2 : t * b.spin, b.sway, lying ? 0 : t * b.spin * 0.6);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}
