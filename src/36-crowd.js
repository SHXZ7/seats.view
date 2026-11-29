import * as THREE from 'three';
import { TAU, mergeGeoms, rand, world } from './00-core.js';
import { SEATS } from './10-stadium.js';
import { clearTifosFor, setTifos } from './14-tifos.js';

/* =========================================================================
   CROWD — optional match-day spectators, built the first time it is shown.
   Figures are very simple so that tens of thousands stay affordable, and
   are split into sectors so the ones behind the camera are not drawn.
   ========================================================================= */

const SECTORS = 16;
/* shirt colours: the supporters' north end is almost solid yellow */
const YELLOWS = [0xe2b400, 0xe2b400, 0xcf9c00, 0xeec408];
const OTHERS = [0x15171c, 0xf3f1e8, 0x16306e, 0x1b3f86, 0xb52a22, 0x2b2e36];
const isNorth = (s) => Math.abs(s.t / Math.PI - 1) < 0.27;
const SKINS = [0xc98d5f, 0xa9703f, 0x8a5730, 0x6f4224];

const time = { value: 0 };
const cheer = { value: 0 };     // 0 sitting and swaying, 1 on their feet celebrating
let cheerGoal = 0;
export const setCheer = (on) => { cheerGoal = on ? 1 : 0; };
let group = null;
let hidden = [];
let viewer = -1;
const people = new Map();   // seat index -> where that spectator is drawn

function gentleMotion(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uCheer = cheer;
    shader.vertexShader = 'uniform float uTime;\nuniform float uCheer;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float phase = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7;
       transformed.y += max(0.0, sin(uTime * 3.0 + phase)) * 0.05;
       // after a goal everyone jumps; those next to the viewer less, to keep the pitch in sight
       float room = smoothstep(3.0, 14.0, distance(cameraPosition.xz, instanceMatrix[3].xz));
       transformed.y += uCheer * mix(0.1, 0.36, room) * (0.45 + abs(sin(uTime * 5.5 + phase * 2.3)));`);
  };
  material.customProgramCacheKey = () => 'crowd';
  return material;
}

const NEAR = 9;             // metres around the viewer drawn with rounder figures
const NEAR_LIMIT = 700;
const FAR = 95;             // sectors farther away than this use the simplest figures
const levels = [];          // per sector: { simple, normal, centre }
const FLAG_CLEAR = 15;      // flags closer than this would hide the pitch
let nearby = null;

/* a seated body and a head, coloured per vertex so one mesh draws both */
function figure(detail) {
  // detail: 0 far away, 1 across the pitch, 2 beside the viewer
  const body = new THREE.CylinderGeometry(...[[0.17, 0.23, 0.56, 3, 1, true],
    [0.15, 0.21, 0.56, 5, 1, true], [0.13, 0.2, 0.56, 12, 1]][detail]).translate(0, 0.72, 0.04);
  const head = (detail === 2 ? new THREE.SphereGeometry(0.12, 12, 9)
    : detail === 1 ? new THREE.OctahedronGeometry(0.135, 0) : new THREE.TetrahedronGeometry(0.19, 0))
    .translate(0, 1.1, 0.03);
  const parts = [body, head].map(g => (g.index ? g : g.setIndex([...Array(g.attributes.position.count).keys()])));
  const merged = mergeGeoms(parts);
  const isHead = new Float32Array(merged.attributes.position.count);
  isHead.fill(1, parts[0].attributes.position.count);
  const p = merged.attributes.position;
  for (let i = parts[0].attributes.position.count; i < p.count; i++) {
    if (p.getY(i) > 1.16) isHead[i] = 2;          // top of the head: hair
  }
  merged.setAttribute('aHead', new THREE.BufferAttribute(isHead, 1));
  return merged;
}

function build() {
  group = new THREE.Group();
  const geo = figure(1);
  const farGeo = figure(0);
  const material = gentleMotion(new THREE.MeshLambertMaterial({ flatShading: true }));
  // heads take a skin tone; bodies take the shirt colour of each person
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    compile(shader);
    shader.vertexShader = 'attribute float aHead;\n' + shader.vertexShader.replace(
      '#include <color_vertex>',
      `#include <color_vertex>
       float skin = fract(instanceMatrix[3].x * 7.3 + instanceMatrix[3].z * 5.9);
       vec3 tone = mix(vec3(0.42, 0.22, 0.11), vec3(0.16, 0.07, 0.03), skin);
       if (aHead > 1.5) tone = vec3(0.012, 0.008, 0.006);
       vColor.rgb = mix(vColor.rgb, tone, min(aHead, 1.0));`);
  };

  material.customProgramCacheKey = () => 'crowd-figure';

  const bySector = Array.from({ length: SECTORS }, () => []);
  SEATS.forEach((s, index) => {
    if (rand() > (isNorth(s) ? 0.97 : 0.86)) return;
    bySector[Math.floor(s.t / TAU * SECTORS) % SECTORS].push(index);
  });

  const d = new THREE.Object3D();
  const colour = new THREE.Color();
  const flagSeats = [];
  for (const list of bySector) {
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach((index, i) => {
      const s = SEATS[index];
      d.position.set(s.x, s.y, s.z);
      d.rotation.set(0, s.yaw + (rand() - 0.5) * 0.35, 0);
      const k = 0.9 + rand() * 0.18;
      d.scale.set(k, k, k);
      d.updateMatrix();
      const seated = d.matrix.clone();
      // many supporters are on their feet; those beside a viewer stay seated
      if (rand() < (isNorth(s) ? 0.45 : 0.12)) {
        d.scale.y = k * 1.22;
        d.updateMatrix();
      }
      mesh.setMatrixAt(i, d.matrix);
      const pool = rand() < (isNorth(s) ? 0.9 : 0.68) ? YELLOWS : OTHERS;
      colour.setHex(pool[Math.floor(rand() * pool.length)]);
      mesh.setColorAt(i, colour);
      people.set(index, { mesh, i, matrix: d.matrix.clone(), seated, colour: colour.clone() });
      if (rand() < (isNorth(s) ? 0.075 : 0.03)) flagSeats.push(index);
    });
    mesh.computeBoundingSphere();
    // the simple version shares positions and colours with the normal one
    const simple = new THREE.InstancedMesh(farGeo, material, list.length);
    simple.instanceMatrix = mesh.instanceMatrix;
    simple.instanceColor = mesh.instanceColor;
    simple.boundingSphere = mesh.boundingSphere;
    simple.visible = false;
    levels.push({ simple, normal: mesh, centre: mesh.boundingSphere.center });
    group.add(mesh, simple);
  }

  /* supporters' flags held overhead */
  const flagGeo = new THREE.PlaneGeometry(0.8, 0.5).translate(0, 1.65, 0);
  const flags = new THREE.InstancedMesh(flagGeo,
    gentleMotion(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })), flagSeats.length);
  flagSeats.forEach((index, i) => {
    const s = SEATS[index];
    d.position.set(s.x, s.y, s.z);
    d.rotation.set(0, s.yaw, (rand() - 0.5) * 0.5);
    d.scale.set(1, 1, 1);
    d.updateMatrix();
    flags.setMatrixAt(i, d.matrix);
    colour.setHex(rand() < 0.75 ? 0xf4d21c : rand() < 0.5 ? 0x1b3f86 : 0xf3f1e8);
    flags.setColorAt(i, colour);
    const p = people.get(index);
    if (p) p.flag = { mesh: flags, i, matrix: d.matrix.clone() };
  });
  flags.computeBoundingSphere();
  group.add(flags);

  const smooth = material.clone();
  smooth.flatShading = false;
  smooth.onBeforeCompile = material.onBeforeCompile;
  smooth.customProgramCacheKey = () => 'crowd-figure-near';
  nearby = new THREE.InstancedMesh(figure(2), smooth, NEAR_LIMIT);
  nearby.setColorAt(0, colour);
  nearby.count = 0;
  nearby.frustumCulled = false;
  group.add(nearby);
  world.add(group);
}

const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0);
function setDrawn(part, drawn) {
  part.mesh.setMatrixAt(part.i, drawn ? part.matrix : NOTHING);
  part.mesh.instanceMatrix.needsUpdate = true;
}

/* Around the viewer: nobody sits in their seat or right at their shoulder,
   people close by are drawn rounder, and flags are lowered. */
function clearAroundViewer() {
  for (const part of hidden) setDrawn(part, true);
  hidden = [];
  if (!group) return;
  nearby.count = 0;
  if (viewer < 0) return;
  const v = SEATS[viewer];
  const hide = (part) => { setDrawn(part, false); hidden.push(part); };
  people.forEach((p, index) => {
    const s = SEATS[index];
    const flat = Math.hypot(s.x - v.x, s.z - v.z);
    if (flat > FLAG_CLEAR) return;
    if (p.flag) hide(p.flag);
    if (flat > NEAR || Math.abs(s.y - v.y) > 6) return;
    const shoulder = Math.abs(s.y - v.y) < 0.1 && flat < 0.9;
    hide(p);
    if (shoulder || nearby.count >= NEAR_LIMIT) return;
    nearby.setMatrixAt(nearby.count, p.seated);
    nearby.setColorAt(nearby.count, p.colour);
    nearby.count++;
  });
  nearby.instanceMatrix.needsUpdate = true;
  nearby.instanceColor.needsUpdate = true;
}

export function setCrowd(on) {
  if (on && !group) build();
  if (group) group.visible = on;
  setTifos(on);
  clearAroundViewer();
  clearTifosFor(viewer);
}

/* seat index being viewed from, or -1 */
export function setViewer(index) {
  if (index === viewer) return;
  viewer = index;
  clearAroundViewer();
  clearTifosFor(viewer);
}

export function updateCrowd(t, eye) {
  cheer.value += (cheerGoal - cheer.value) * Math.min(1, Math.max(0, t - time.value) * 4);
  time.value = t;
  for (const l of levels) {
    const far = eye.distanceTo(l.centre) > FAR;
    l.simple.visible = far;
    l.normal.visible = !far;
  }
}
