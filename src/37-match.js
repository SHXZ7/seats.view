import * as THREE from 'three';
import { TAU, canvasTex, makeCanvas, ovalPoint, rand, surface, world } from './00-core.js';
import { STAD } from './10-stadium.js';
import { TUNNEL } from './16-pitch.js';
import { DIVE, KICK, createFigureRig, dressFigure, poseFigure } from './34-figures.js';

/* =========================================================================
   MATCH — optional players, officials and pitch-side staff. The teams walk
   out of the entrance, line up, and play a simple continuous game.
   x runs along the pitch; team 0 attacks +x, team 1 attacks -x.
   ========================================================================= */

const HALF_L = 52.5, HALF_W = 34, GROUND = 0.12;
const TEAMS = [
  { name: 'Yellow', shirt: 0xf0bd00, shorts: 0x152a78, socks: 0xf0bd00, trim: 0x16307f, keeper: 0x2ca25f, ink: '#12235c' },
  { name: 'Maroon', shirt: 0x6e1522, shorts: 0x4c0d17, socks: 0xe9e6df, trim: 0xe9e6df, keeper: 0xe8701c, ink: '#ffffff' }
];
/* 4-3-3 for the team attacking +x */
const FORMATION = [[-49, 0], [-31, -22], [-35, -8], [-35, 8], [-31, 22],
  [-18, -13], [-22, 0], [-18, 13], [-5, -21], [-1.2, 0], [-5, 21]];

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dir = (team) => team === 0 ? 1 : -1;

let group = null, rig = null, ball = null, ballShadow = null;
const people = [];          // players first, then match officials, then staff
const players = [];
const officials = [];
const state = { phase: 'off', timer: 0, playing: true, score: [0, 0], owner: null, flight: null, hold: 1, kickTeam: 0 };
let listener = () => {};
export const onMatchChange = (fn) => { listener = fn; };
export const matchInfo = () => ({
  playing: state.playing,
  phase: state.phase,
  score: `${TEAMS[0].name} ${state.score[0]} – ${state.score[1]} ${TEAMS[1].name}`
});

/* ------------------------------ the cast ------------------------------ */
function person(kind, colours, x, z, extra) {
  const p = { kind, colours, x, z, heading: 0, speed: 0, phase: rand() * TAU, kick: 0, sit: 0, dive: null, ...extra };
  dressFigure(p);
  people.push(p);
  return p;
}

function createPeople() {
  TEAMS.forEach((t, team) => {
    FORMATION.forEach((spot, i) => {
      const keeper = i === 0;
      const p = person('player', {
        shirt: keeper ? t.keeper : t.shirt, shorts: keeper ? 0x16181d : t.shorts,
        socks: keeper ? t.keeper : t.socks, trim: keeper ? 0x16181d : t.trim
      }, 0, 0, { team, role: i, keeper, base: spot, number: i + 1, ink: keeper ? '#ffffff' : t.ink });
      players.push(p);
    });
  });
  // referee and two assistants
  for (let i = 0; i < 3; i++) {
    officials.push(person('official', { shirt: 0xa8e05a, shorts: 0x14161a, socks: 0x14161a, trim: 0x14161a }, 0, 0, { job: i }));
  }
  const still = (colours, x, z, heading, sit = 0) =>
    person('staff', colours, x, z, { heading, sit });
  // stewards in orange bibs along the front of the stands, watching them
  const bib = { shirt: 0xf2681a, shorts: 0x20242c, socks: 0x20242c };
  for (let i = 0; i < 26; i++) {
    const t = (i + 0.5) / 26 * TAU;
    if (Math.abs(t - 0.25 * Math.PI) < 0.2) continue;
    const [x, z] = ovalPoint(t, STAD.A_in - 3.6, STAD.B_in - 3.6);
    still(bib, x, z, Math.atan2(x, z));
  }
  // photographers sitting behind both goal lines
  for (const side of [-1, 1]) {
    for (const z of [-24, -19.5, -15, -10.5, 11, 15.5, 20, 24.5]) {
      still({ shirt: 0x2a2f3a, shorts: 0x23262d, socks: 0x23262d }, side * 59.4, z, -side * Math.PI / 2, 0.52);
    }
  }
  // substitutes in the shelters and the coaches in front of them
  TEAMS.forEach((t, team) => {
    const cx = team === 0 ? -13 : 13;
    for (let i = 0; i < 7; i++) {
      still({ shirt: team === 0 ? 0x1d2f7c : 0xd8d5ce, shorts: 0x14161c, socks: 0x14161c }, cx - 3.5 + i * 1.18, 43.15, Math.PI, 0.3);
    }
    still({ shirt: 0xe9e8e3, shorts: 0x1b1d24, socks: 0x1b1d24 }, cx - 2.5, 37.6, Math.PI);
  });
}

function build() {
  group = new THREE.Group();
  createPeople();
  rig = createFigureRig(people);
  group.add(rig.group);
  const shade = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });
  const [c, x] = makeCanvas(128, 64);
  x.fillStyle = '#f7f7f4'; x.fillRect(0, 0, 128, 64);
  x.fillStyle = '#17181c';
  for (let i = 0; i < 14; i++) { x.beginPath(); x.arc((i % 7) * 19 + (i > 6 ? 10 : 0), i > 6 ? 44 : 18, 5, 0, TAU); x.fill(); }
  ball = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10), surface({ map: canvasTex(c), emissive: 0x2a2a2a }));
  ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12).rotateX(-Math.PI / 2), shade);
  group.add(ball, ballShadow);
  world.add(group);
}

/* --------------------------------- match --------------------------------- */
const keeperOf = (team) => players[team * 11];
const ballAt = (x, y, z) => ball.position.set(x, y, z);

function kickoffSpot(p) {
  const d = dir(p.team);
  if (p.role === 9 && p.team === state.kickTeam) return { x: -0.6 * d, z: 0 };
  if (p.role === 8 && p.team === state.kickTeam) return { x: -1.4 * d, z: -4 };
  const x = p.keeper ? p.base[0] : Math.min(p.base[0], p.team === state.kickTeam ? -2 : -10.5);
  return { x: x * d, z: p.base[1] * d };
}

function startKickoff(team) {
  state.phase = 'set';
  state.kickTeam = team;
  state.timer = 0;
  state.owner = null;
  state.flight = null;
}

/* players come out of the entrance in two lines and stand facing the main stand */
export function walkOut() {
  if (!group) return;
  for (const p of players) Object.assign(p, { cheer: false, kneel: false, sad: false });
  state.phase = 'enter';
  state.timer = 0;
  state.playing = true;
  state.score = [0, 0];
  state.owner = null;
  state.flight = null;
  const { wall, mouth, inward, width } = TUNNEL;
  const across = { x: -inward.y, z: inward.x };
  const queue = [...players, ...officials];
  queue.forEach((p) => {
    const official = p.kind === 'official';
    const order = official ? p.job * 0.8 : 3 + p.role * 1.5;
    const lane = official ? 0 : (p.team === 0 ? -1 : 1) * width * 0.22;
    p.x = wall.x + inward.x * 0.4 + across.x * lane;
    p.z = wall.y + inward.y * 0.4 + across.z * lane;
    p.wait = order * 0.4;
    const line = official ? { x: (p.job - 1) * 1.6, z: 27 } : { x: (p.team === 0 ? -1 : 1) * (3.4 + p.role * 1.45), z: 27 };
    p.path = [
      { x: mouth.x + across.x * lane, z: mouth.y + across.z * lane },
      { x: 54.6 + lane * 0.5, z: 37.4 },        // through the gap in the corner boards
      { x: 49.5 + lane * 0.5, z: 31.5 },
      line
    ];
  });
  ballAt(0, GROUND + 0.19, 0);
  listener();
}

function giveBall(p, hold) {
  state.owner = p;
  state.flight = null;
  state.hold = hold ?? 0.5 + rand() * 1.6;
}

function pass(from) {
  const d = dir(from.team);
  let best = null, bestScore = -Infinity;
  for (const q of players) {
    if (q.team !== from.team || q === from || q.keeper) continue;
    const length = dist(from, q);
    if (length < 5 || length > 45) continue;
    let space = 12;
    for (const o of players) if (o.team !== from.team) space = Math.min(space, dist(o, q));
    const score = (q.x - from.x) * d * 0.55 + space * 0.9 - length * 0.1 + rand() * 7;
    if (score > bestScore) { bestScore = score; best = q; }
  }
  if (!best) best = players[from.team * 11 + 6];
  const length = dist(from, best);
  const to = { x: clamp(best.x + d * 2, -HALF_L + 1, HALF_L - 1), z: clamp(best.z, -HALF_W + 1, HALF_W - 1) };
  kick(from, { to, receiver: best, duration: 0.25 + length / 19, loft: length > 24 ? length * 0.14 : 0.15, height: 0.19, shot: false });
}

function shoot(from) {
  const d = dir(from.team);
  const aim = (rand() - 0.5) * 9, high = 0.2 + rand() * 2.5;
  const onTarget = Math.abs(aim) < 3.5 && high < 2.3;
  const saved = onTarget && rand() < 0.45;
  const to = { x: d * (saved ? HALF_L - 0.8 : HALF_L + (onTarget ? 1.4 : 5)), z: aim };
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  kick(from, { to, duration: 0.2 + length / 27, loft: 0.5, height: onTarget ? Math.min(high, 1.9) : high + 0.6, shot: true, onTarget, saved });
}

function kick(from, flight) {
  from.kick = KICK;
  state.flight = { ...flight, from: { x: ball.position.x, z: ball.position.z }, team: from.team, t: 0 };
  state.owner = null;
}

/* move a person towards a point; returns true on arrival */
function approach(p, tx, tz, top, dt) {
  const dx = tx - p.x, dz = tz - p.z;
  const gap = Math.hypot(dx, dz);
  const wanted = gap < 0.15 ? 0 : Math.min(top, gap * 1.8 + 0.6);
  p.speed += (wanted - p.speed) * Math.min(1, dt * 6);
  if (gap > 0.15) {
    const step = Math.min(gap, p.speed * dt);
    p.x += dx / gap * step;
    p.z += dz / gap * step;
    turn(p, Math.atan2(dx, dz), dt);
  }
  return gap < 0.4;
}
function turn(p, angle, dt) {
  const delta = Math.atan2(Math.sin(angle - p.heading), Math.cos(angle - p.heading));
  p.heading += delta * Math.min(1, dt * 9);
}
const face = (p, x, z, dt) => turn(p, Math.atan2(x - p.x, z - p.z), dt);

function runEntrance(dt) {
  let ready = true;
  for (const p of [...players, ...officials]) {
    if (state.timer < p.wait) { p.speed = 0; ready = false; continue; }
    if (p.path.length) {
      const next = p.path[0];
      const speed = p.path.length === 1 ? 7 : 4.4;
      if (approach(p, next.x, next.z, speed, dt)) p.path.shift();
      ready = false;
    } else {
      p.speed *= 0.8;
      face(p, p.x, 60, dt);
    }
  }
  if (ready) {
    state.phase = 'lineup';
    state.timer = 0;
    listener();
  }
}

function runSet(dt) {
  let ready = true;
  for (const p of players) {
    const s = kickoffSpot(p);
    if (!approach(p, s.x, s.z, 7.5, dt)) ready = false;
    else face(p, 0, 0, dt);
  }
  ballAt(0, GROUND + 0.19, 0);
  if ((ready && state.timer > 1.2) || state.timer > 14) {
    state.phase = 'play';
    giveBall(players[state.kickTeam * 11 + 9], 0.4);
    listener();
  }
}

function runPlay(dt) {
  const bx = ball.position.x, bz = ball.position.z;
  const possession = state.owner ? state.owner.team : state.flight.team;
  // the two nearest opponents close the ball down
  const pressing = players.filter(p => p.team !== possession && !p.keeper)
    .sort((a, b) => dist(a, ball.position) - dist(b, ball.position)).slice(0, 2);

  for (const p of players) {
    const d = dir(p.team);
    if (p === state.owner) {
      if (p.keeper) { p.speed *= 0.85; face(p, 0, 0, dt); continue; }
      const weave = Math.sin(state.timer * 1.7 + p.role) * 7;
      approach(p, clamp(p.x + d * 9, -HALF_L + 4, HALF_L - 4), clamp(p.z + weave - p.z * 0.1, -HALF_W + 2, HALF_W - 2), 5, dt);
    } else if (state.flight?.receiver === p) {
      approach(p, state.flight.to.x, state.flight.to.z, 7.4, dt);
    } else if (p.keeper) {
      let z = clamp(bz * 0.22, -3.2, 3.2);
      if (state.flight?.shot && state.flight.team !== p.team && state.flight.saved) z = state.flight.to.z;
      approach(p, -d * (HALF_L - (Math.abs(bx + d * HALF_L) < 25 ? 1.6 : 4.5)), z, 6.5, dt);
      if (p.speed < 1.5) face(p, bx, bz, dt);
    } else if (pressing.includes(p)) {
      const offset = pressing[0] === p ? 0.4 : 3;
      approach(p, bx - d * offset, bz, 6.4, dt);
    } else {
      const push = p.team === possession ? 12 : -5;
      const tx = clamp(p.base[0] * d + bx * 0.62 + d * push, -HALF_L + 4, HALF_L - 4);
      const tz = clamp(p.base[1] * d * (p.team === possession ? 1.08 : 0.8) + bz * 0.34, -HALF_W + 1.5, HALF_W - 1.5);
      approach(p, tx, tz, dist(p, { x: tx, z: tz }) > 9 ? 6 : 3.4, dt);
      if (p.speed < 1.2) face(p, bx, bz, dt);
    }
  }

  const o = state.owner;
  if (o) {
    const reach = 0.65 + Math.max(0, Math.sin(o.phase * 2)) * 0.25;
    ballAt(o.x + Math.sin(o.heading) * reach, o.keeper ? 1.15 : GROUND + 0.19, o.z + Math.cos(o.heading) * reach);
    state.hold -= dt;
    const tackler = pressing.find(p => dist(p, o) < 1.3);
    if (tackler && !o.keeper && rand() < dt * 0.4) giveBall(tackler);
    else if (state.hold <= 0) {
      const goalGap = HALF_L - o.x * dir(o.team);
      if (!o.keeper && goalGap < 28 && Math.abs(o.z) < 24 && rand() < 0.9) shoot(o);
      else pass(o);
    }
    return;
  }

  const f = state.flight;
  f.t += dt;
  const u = Math.min(1, f.t / f.duration);
  if (f.shot && !f.dived && f.t > f.duration - DIVE * 0.5) {
    f.dived = true;
    const k = keeperOf(1 - f.team);
    // which side of the keeper the ball will arrive, in their own frame
    const side = -Math.sin(k.heading) * (f.to.z - k.z);
    if (Math.abs(f.to.z - k.z) > 0.8 && Math.abs(f.to.z) < 6) k.dive = { side: Math.sign(side) || 1, t: 0 };
  }
  ballAt(f.from.x + (f.to.x - f.from.x) * u,
    GROUND + 0.19 + (f.height - 0.19) * u + f.loft * 4 * u * (1 - u),
    f.from.z + (f.to.z - f.from.z) * u);
  if (!f.shot && u > 0.25 && u < 0.92 && ball.position.y < 1.4) {
    const thief = players.find(p => p.team !== f.team && dist(p, ball.position) < 1);
    if (thief && rand() < dt * 5) { giveBall(thief); return; }
  }
  if (u < 1) return;
  const other = 1 - f.team;
  if (f.shot) {
    if (f.onTarget && !f.saved) {
      state.score[f.team]++;
      state.phase = 'goal';
      state.timer = 0;
      state.scorer = f.team;
      state.flight = null;
      listener();
    } else if (f.saved) {
      giveBall(keeperOf(other), 1.8);
    } else {
      const k = keeperOf(other);
      ballAt(k.x, GROUND + 0.19, k.z);
      giveBall(k, 2.4);
    }
    return;
  }
  const near = dist(f.receiver, ball.position) < 3.5 ? f.receiver
    : players.reduce((a, b) => dist(a, ball.position) < dist(b, ball.position) ? a : b);
  giveBall(near);
}

function runGoal(dt) {
  const team = state.scorer, d = dir(team);
  ball.position.y = Math.max(GROUND + 0.19, ball.position.y - dt * 4);
  for (const p of players) {
    if (p.team === team && !p.keeper) {
      approach(p, d * 46 + (p.role % 4) * -1.3 * d, 28 + (p.role % 3) * 1.4 - 1.4, 6.5, dt);
      p.cheer = true;
    } else p.speed *= 0.92;
  }
  if (state.timer > 5) {
    for (const p of players) p.cheer = false;
    startKickoff(1 - team);
    listener();
  }
}

/* ------------------------- a goal near the viewer ------------------------- */
const PARTY = 11;           // seconds
const SCORER = 9;           // the centre forward of the home side

/* Stage a home goal celebrated as close to this seat as the pitch allows.
   Returns the spot, or null if the players are not on. */
export function celebrate(eye) {
  if (!group) return null;
  const x = clamp(eye.x, -46, 46);
  let z = clamp(eye.z, -30.5, 30.5);
  // behind a goal, gather to one side of it so the frame is not in the way
  if (Math.abs(x) > 40 && Math.abs(z) < 17) z = eye.z < 0 ? -18 : 18;
  const gap = Math.hypot(x - eye.x, z - eye.z) || 1;
  const away = { x: (x - eye.x) / gap, z: (z - eye.z) / gap };     // from the seat into the pitch
  const side = { x: -away.z, z: away.x };
  const at = (back, across) => ({
    x: clamp(x + away.x * back + side.x * across, -HALF_L + 0.8, HALF_L - 0.8),
    z: clamp(z + away.z * back + side.z * across, -HALF_W + 0.8, HALF_W - 0.8)
  });
  const place = (p, spot) => {
    Object.assign(p, spot, { speed: 0, kick: 0, dive: null, path: [], cheer: false, kneel: false, sad: false });
    p.heading = Math.atan2(x - p.x, z - p.z);
  };

  state.phase = 'party';
  state.timer = 0;
  state.playing = true;
  state.owner = null;
  state.flight = null;
  state.score[0]++;
  state.party = { x, z, eye: { x: eye.x, z: eye.z } };

  let mate = 0, other = 0;
  for (const p of players) {
    if (p.keeper) {
      place(p, { x: -dir(p.team) * (HALF_L - 2), z: 0 });
      p.sad = p.team === 1;
    } else if (p.team === 0 && p.role === SCORER) {
      place(p, at(13, 5));
      p.wait = 0;
      p.goal = at(0, 0);
    } else if (p.team === 0) {
      // team-mates arrive one after another and crowd round behind the scorer
      const n = mate++;
      const across = (n % 2 ? -1 : 1) * (1.1 + Math.floor(n / 2) * 0.75);
      place(p, at(16 + n * 2.1, across * 3.2));
      p.wait = 0.5 + n * 0.22;
      p.goal = at(0.7 + (n % 3) * 0.8, across);
    } else {
      const n = other++;
      place(p, at(24 + (n % 3) * 5, (n - 4.5) * 4.2));
      p.sad = true;
    }
  }
  officials.forEach((p, i) => place(p, at(21, (i - 1) * 11)));
  // the ball lies in the net at the nearer end
  const end = x < 0 ? -1 : 1;
  ballAt(end * (HALF_L + 1.3), GROUND + 0.19, 1.2);
  listener();
  return { x, z };
}

function runParty(dt) {
  const { x, z, eye } = state.party, t = state.timer;
  for (const p of players) {
    if (p.keeper || p.team !== 0) { p.speed *= 0.9; continue; }
    if (t < p.wait) continue;
    if (p.role === SCORER) {
      // sprint to the spot, slide on both knees, then get up to take the applause
      const sliding = t > 2.3 && t < 5.4;
      p.kneel = sliding;
      p.cheer = t >= 5.4;
      if (t <= 2.3) approach(p, p.goal.x, p.goal.z, 8, dt);
      else {
        p.speed = 0;
        if (sliding && t < 3.1) {
          const glide = (3.1 - t) * 3 * dt;
          p.x += Math.sin(p.heading) * glide;
          p.z += Math.cos(p.heading) * glide;
        }
        face(p, eye.x, eye.z, dt);
      }
    } else if (!p.cheer && !approach(p, p.goal.x, p.goal.z, 7.6, dt) && dist(p, p.goal) > 0.7) {
      continue;
    } else {
      p.cheer = true;
      p.speed *= 0.8;
      face(p, t < 5 ? x : eye.x, t < 5 ? z : eye.z, dt);
    }
  }
  if (t > PARTY) {
    for (const p of players) Object.assign(p, { cheer: false, kneel: false, sad: false });
    startKickoff(1);
    listener();
  }
}

function runOfficials(dt) {
  const bx = ball.position.x, bz = ball.position.z;
  approach(officials[0], bx - 7, clamp(bz + (bz > 0 ? -9 : 9), -30, 30), 5, dt);
  if (officials[0].speed < 1.2) face(officials[0], bx, bz, dt);
  [[officials[1], -35.2, 1], [officials[2], 35.2, -1]].forEach(([p, z, half]) => {
    approach(p, clamp(bx, half > 0 ? 0 : -HALF_L, half > 0 ? HALF_L : 0), z, 4.5, dt);
    if (p.speed < 1) face(p, p.x, 0, dt);
  });
}

/* ------------------------------- drawing ------------------------------- */
let drawnStill = false;
export function updateMatch(dt) {
  if (!group || !group.visible) return;
  const moving = state.playing;
  if (moving) {
    state.timer += dt;
    if (state.phase === 'enter') runEntrance(dt);
    else if (state.phase === 'lineup') {
      for (const p of [...players, ...officials]) { p.speed *= 0.85; face(p, p.x, 60, dt); }
      if (state.timer > 4) { startKickoff(0); listener(); }
    } else if (state.phase === 'set') runSet(dt);
    else if (state.phase === 'play') runPlay(dt);
    else if (state.phase === 'goal') runGoal(dt);
    else if (state.phase === 'party') runParty(dt);
    if (state.phase === 'set' || state.phase === 'play' || state.phase === 'goal') runOfficials(dt);
    ball.rotation.x += dt * 6;
    ball.rotation.z += dt * 3;
  } else if (drawnStill) return;
  people.forEach((p, i) => {
    if (p.kind === 'staff' && drawnStill) return;       // staff never move
    poseFigure(p, moving ? dt : 0);
    rig.draw(i);
  });
  drawnStill = true;
  rig.commit();
  ballShadow.position.set(ball.position.x, GROUND + 0.05, ball.position.z);
}

export function setMatch(on) {
  if (on && !group) {
    build();
    group.visible = true;
    walkOut();
  }
  if (group) group.visible = on;
  listener();
}

export function setPlaying(on) {
  state.playing = on;
  listener();
}
