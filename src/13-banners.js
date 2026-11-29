import * as THREE from 'three';
import { late, provide } from './late.js';
import { EMISSIVE_NIGHT, TAU, canvasTex, makeCanvas, mergeGeoms, ovalPoint, world, surface } from './00-core.js';
import { STAD } from './10-stadium.js';

/* =========================================================================
   BANNERS — everything with writing inside the bowl, placed as seen in
   match-day photos. Edit the lists below to change wording or colours.

   To use real artwork (only with the owner's permission), put the picture in
   public/banners/ and add  image: 'banners/name.png'  to an entry.
   No club crests or company logos are included.
   ========================================================================= */

const STYLE = {
  yellow: { bg: '#ecc400', fg: '#0b1f5c' },
  black:  { bg: '#14151a', fg: '#f5d90f' },
  name:   { bg: '#ece8df', fg: '#a3140c' },
  gcda:   { bg: '#e7b52c', fg: '#6a150f' }
};

/* from / to: half turns (0 south, 0.5 west, 1 north, 1.5 east).
   deck 1 = wall below the middle level, deck 2 = wall below the upper level.
   height: metres, hanging down from the top of that wall (default below).
   lines of text are split with \n. repeat: say the words again along a long banner.
   The north stand follows the match-night photo of the supporters' end. */
const HEIGHT = { 1: 1.9, 2: 1.35 };
const RIBBONS = [
  /* north end (supporters), upper wall */
  { deck: 2, from: 0.76, to: 0.88, style: 'yellow', text: 'THIS IS OUR TIME', height: 2.2 },
  { deck: 2, from: 0.88, to: 1.02, style: 'yellow', text: 'LEAD FROM THE FRONT, WE’VE YOUR BACK', height: 2.2 },
  { deck: 2, from: 1.02, to: 1.13, style: 'yellow', text: 'LOUD • PROUD • LOYAL', height: 2.2 },
  { deck: 2, from: 1.13, to: 1.24, style: 'yellow', text: 'HOME OF 12TH MAN', height: 2.2 },
  /* north end, the long tall banner below the middle level */
  { deck: 1, from: 0.76, to: 0.84, style: 'yellow', text: 'BELIEVE', height: 2.5 },
  { deck: 1, from: 0.84, to: 0.95, style: 'yellow', text: 'ഒന്നിച്ചൊന്നായി മുന്നേറാം', height: 2.5 },
  { deck: 1, from: 0.95, to: 1.05, style: 'yellow', text: 'MANJAPPADA', height: 2.5 },
  { deck: 1, from: 1.05, to: 1.14, style: 'yellow', text: 'ഒന്നായ് പോരാടാം', height: 2.5 },
  { deck: 1, from: 1.14, to: 1.24, style: 'yellow', text: 'FIGHT FOR BADGE', height: 2.5 },

  /* east side: the stadium name in large red letters */
  { deck: 2, from: 1.24, to: 1.40, style: 'yellow', text: 'NEVER GIVE UP', repeat: true },
  { deck: 2, from: 1.40, to: 1.60, style: 'name',   text: 'JAWAHARLAL NEHRU INTERNATIONAL STADIUM', height: 2.4 },
  { deck: 2, from: 1.60, to: 1.76, style: 'yellow', text: 'LOUD  •  PROUD  •  LOYAL', repeat: true },
  { deck: 1, from: 1.24, to: 1.76, style: 'yellow', text: 'BELIEVE  •  മഞ്ഞപ്പട  •  എന്നും യെല്ലോ', height: 1.5, repeat: true },

  /* south end: one very large banner with a football, thinner ribbons beside it */
  { deck: 2, from: 1.76, to: 1.90, style: 'yellow', text: 'HOME OF THE 12TH MAN', repeat: true },
  { deck: 2, from: 1.90, to: 2.00, style: 'yellow', text: 'BLOOD BELIEF', height: 3.1, ball: true },
  { deck: 2, from: 0.00, to: 0.24, style: 'yellow', text: 'WE ARE HERE FOR YOU', repeat: true },
  { deck: 1, from: 1.76, to: 2.00, style: 'black',  text: 'YELLOW ARMY', repeat: true },
  { deck: 1, from: 0.00, to: 0.24, style: 'yellow', text: 'MANJAPPADA', repeat: true },

  /* west side */
  { deck: 2, from: 0.24, to: 0.42, style: 'yellow', text: 'LOUD  •  PROUD  •  LOYAL', repeat: true },
  { deck: 2, from: 0.42, to: 0.58, style: 'gcda',   text: 'GCDA\nSHAPES TOMORROW’S KOCHI', height: 2.6 },
  { deck: 2, from: 0.58, to: 0.76, style: 'yellow', text: 'NEVER GIVE UP', repeat: true },
  { deck: 1, from: 0.24, to: 0.76, style: 'yellow', text: 'FOR EVERY BADGE, FIGHT FOR US', height: 1.5, repeat: true }
];

/* pitch-side advertising boards: placeholder sponsors in match-day colours */
const PITCH_BOARDS = {
  side: [
    { bg: '#1c2b8c', fg: '#ffffff', text: 'KALOOR STADIUM' },
    { bg: '#1c2b8c', fg: '#ffffff', text: 'YOUR BRAND HERE' },
    { bg: '#1c2b8c', fg: '#f5d90f', text: 'GROWING FOOTBALL IN KERALA' },
    { bg: '#1c2b8c', fg: '#ffffff', text: 'SPONSOR SPACE' },
    { bg: '#1c2b8c', fg: '#ffffff', text: 'കൊച്ചി' },
    { bg: '#0b0b0d', fg: '#ffd100', text: 'seat.view' }
  ],
  end: [
    { bg: '#f2f1ee', fg: '#a3141c', text: 'YOUR BRAND HERE' },
    { bg: '#f2f1ee', fg: '#14206b', text: 'KALOOR • KOCHI' },
    { bg: '#f2f1ee', fg: '#a3141c', text: 'SPONSOR SPACE' },
    { bg: '#f2f1ee', fg: '#14206b', text: 'കേരളം' }
  ]
};

/* strip along the foot of the lower stand */
const FRONT_WALL = [
  { bg: '#1c2b8c', fg: '#ffffff', text: 'KALOOR  •  KOCHI' },
  { bg: '#1c2b8c', fg: '#ffffff', text: 'YOUR BRAND HERE' },
  { bg: '#1c2b8c', fg: '#f5d90f', text: 'കേരളം' }
];

const font = (px) => `700 ${px}px "Oswald", "NotoMal", sans-serif`;

function drawBall(x, cx, cy, r) {
  x.fillStyle = '#f7f6f0';
  x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill();
  x.fillStyle = '#16181d';
  const patch = (px, py, pr) => {
    x.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * TAU / 5;
      x.lineTo(px + Math.cos(a) * pr, py + Math.sin(a) * pr);
    }
    x.fill();
  };
  patch(cx, cy, r * 0.36);
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + i * TAU / 5;
    patch(cx + Math.cos(a) * r * 0.76, cy + Math.sin(a) * r * 0.76, r * 0.2);
  }
}

function panelTexture(entry, widthM, heightM) {
  if (entry.image) {
    const t = new THREE.TextureLoader().load(import.meta.env.BASE_URL + entry.image);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  // keep the canvas in the banner's real proportions so letters are not squashed
  let H = heightM > 3 ? 256 : 128;
  let W = Math.round(H * widthM / heightM);
  if (W > 4096) { H = Math.round(H * 4096 / W); W = 4096; }
  const [c, x] = makeCanvas(W, H);
  const style = STYLE[entry.style] || entry;
  x.fillStyle = style.bg; x.fillRect(0, 0, W, H);
  x.fillStyle = style.fg;
  x.textAlign = 'center'; x.textBaseline = 'middle';

  const lines = entry.text.split('\n');
  const size = H * (lines.length > 1 ? 0.36 : entry.ball ? 0.3 : 0.7);
  x.font = font(size);
  const longest = Math.max(...lines.map(l => x.measureText(l).width));
  const copies = entry.repeat ? Math.max(1, Math.floor(W / (longest + H))) : 1;
  const slot = W / copies;
  for (let i = 0; i < copies; i++) {
    const cx = slot * (i + 0.5);
    if (entry.ball) drawBall(x, cx, H * 0.36, H * 0.28);
    lines.forEach((line, n) => {
      const y = entry.ball ? H * 0.82 : H * (n + 0.5) / lines.length + H * 0.03;
      x.fillStyle = style.fg;
      x.fillText(line, cx, y, slot * 0.94);
    });
  }
  // thin border and the seam between neighbouring banners
  x.strokeStyle = 'rgba(0,0,0,.4)';
  x.lineWidth = Math.max(3, H * 0.03);
  x.strokeRect(0, 0, W, H);
  return canvasTex(c);
}

/* a banner that follows the curve of the bowl, read from the pitch side */
function curvedBanner(entry, from, to, radius, y0, y1, glow = 0.07) {
  const steps = Math.max(4, Math.round((to - from) * 100));
  const pos = [], uv = [], idx = [];
  let length = 0, last = null;
  for (let i = 0; i <= steps; i++) {
    const [x, z] = ovalPoint((from + (to - from) * i / steps) * Math.PI, radius, radius - STAD.off);
    if (last) length += Math.hypot(x - last[0], z - last[1]);
    last = [x, z];
    pos.push(x, y0, z, x, y1, z);
    uv.push(i / steps, 0, i / steps, 1);
    if (i < steps) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const map = panelTexture(entry, length, y1 - y0);
  const material = surface({
    map, roughness: 0.8, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow
  });
  EMISSIVE_NIGHT.push({ mat: material, max: 0.16, color: 0xffffff, keepColor: true });
  world.add(new THREE.Mesh(g, material));
}

function buildRibbons() {
  for (const r of RIBBONS) {
    const tier = STAD.tiers[r.deck];
    const height = r.height || HEIGHT[r.deck];
    // large banners hang a little further forward and start slightly higher
    const large = height > 2.5;
    // the long banner below the middle level is hung high enough to clear
    // the heads of the people standing in the lower stand
    const top = tier.y0 + (large ? 0.45 : r.deck === 1 && height >= 2.3 ? 0.9 : -0.08);
    curvedBanner(r, r.from, r.to, tier.A0 - (large ? 0.24 : 0.12), top - height, top);
  }
}

function buildFrontWall() {
  const PIECES = 30;
  for (let i = 0; i < PIECES; i++) {
    curvedBanner(FRONT_WALL[i % FRONT_WALL.length], i * 2 / PIECES, (i + 1) * 2 / PIECES,
      STAD.A_in - 0.08, 0.15, STAD.tiers[0].y0 - 0.1);
  }
  // low fence along the front of the lower stand
  const steel = surface({ color: 0x8e2a22, roughness: 0.6, metalness: 0.4 });
  const top = STAD.tiers[0].y0 + 0.55;
  const A = STAD.A_in + 0.12;
  const rail = [];
  const posts = [];
  for (let i = 0; i < 300; i++) {
    const [x, z] = ovalPoint(i / 300 * TAU, A, A - STAD.off);
    rail.push(new THREE.Vector3(x, top, z));
    posts.push(new THREE.BoxGeometry(0.04, 0.55, 0.04).translate(x, top - 0.27, z));
  }
  world.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail, true), 600, 0.028, 5, true), steel));
  world.add(new THREE.Mesh(mergeGeoms(posts), steel));
}

/* two screens standing in the upper level, in the eastern corners */
function buildScreens() {
  const W = 10.5, H = 5;
  const [canvas, ctx] = makeCanvas(768, 322);
  late.drawScreenArt(ctx, canvas.width, canvas.height);
  const screen = new THREE.MeshBasicMaterial({ map: canvasTex(canvas), toneMapped: false });
  const frame = surface({ color: 0x14181c, roughness: 0.7, metalness: 0.4 });
  const deck = STAD.tiers[2];
  const A = deck.A0 + 0.5, y = deck.y0 + H / 2 + 0.9;
  for (const half of STAD.screens) {
    const [x, z] = ovalPoint(half * Math.PI, A, A - STAD.off);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.lookAt(0, y, 0);
    g.add(new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, H + 0.5, 0.35), frame));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), screen);
    face.position.z = 0.2;
    g.add(face);
    world.add(g);
  }
}

/* white number plates above the back rows, one for each tenth of the bowl */
function buildStandNumbers() {
  for (let i = 0; i < 20; i++) {
    const half = i / 10;
    const number = String(((i + 5) % 20) + 1);        // 16 sits behind the north goal
    curvedBanner({ bg: '#f2f1ec', fg: '#14161c', text: number }, half - 0.0045, half + 0.0045,
      STAD.facadeA - 3.2, 29.1, 30.5, 0.2);
  }
}

function buildStairs() {
  const steel = surface({ color: 0xc7ccd1 });
  const parts = [];
  for (const half of [0.9, 1.1]) {
    const [x, z] = ovalPoint(half * Math.PI, STAD.A_in - 0.5, STAD.A_in - 0.5 - STAD.off);
    const inward = new THREE.Vector2(-x, -z).normalize();
    const along = new THREE.Vector2(-inward.y, inward.x);
    for (let i = 0; i < 9; i++) {
      const px = x + inward.x * 0.5 + along.x * (i - 4) * 0.42, pz = z + inward.y * 0.5 + along.y * (i - 4) * 0.42;
      const y = 0.2 + i * 0.2;
      const turn = Math.atan2(along.x, along.y);
      parts.push(new THREE.BoxGeometry(0.9, 0.08, 0.46).rotateY(turn).translate(px, y, pz));
      parts.push(new THREE.BoxGeometry(0.05, 1.0, 0.05).translate(px + inward.x * 0.45, y + 0.5, pz + inward.y * 0.45));
      parts.push(new THREE.BoxGeometry(0.06, 0.06, 0.5).rotateY(turn).translate(px + inward.x * 0.45, y + 1.0, pz + inward.y * 0.45));
    }
  }
  world.add(new THREE.Mesh(mergeGeoms(parts), steel));
}

export function buildBanners() {
  buildRibbons();
  buildStairs();
  buildFrontWall();
  buildScreens();
  buildStandNumbers();
}

/* texture for the boards around the pitch (used by buildPitchFurniture) */
function ledStripTexture(kind) {
  const boards = PITCH_BOARDS[kind];
  const W = 4096, H = 128;
  const [c, x] = makeCanvas(W, H);
  const slot = W / boards.length;
  boards.forEach((b, i) => {
    x.fillStyle = b.bg; x.fillRect(i * slot, 0, slot, H);
    x.fillStyle = b.fg;
    x.font = font(60);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(b.text, i * slot + slot / 2, H / 2 + 3, slot * 0.9);
  });
  const t = canvasTex(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

provide('ledStripTexture', () => ledStripTexture);
