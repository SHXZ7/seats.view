/* =========================================================================
   SOUND — the noise of supporters, made in the browser: a murmur that swells
   and fades, drums, claps and a short chant, and a roar for goals. Nothing is
   recorded or downloaded. It starts only when the visitor switches it on.
   ========================================================================= */

let audio = null, master = null, noise = null;
let on = false, timer = 0, nextBar = 0, bar = 0;

const BAR = 2.4;                    // seconds: boom, boom, boom-boom-boom
const BEATS = [0, 0.6, 1.2, 1.5, 1.8];
const LEVEL = 0.7;

const jitter = (n) => (Math.random() - 0.5) * n;

function node(type, settings) {
  const n = audio[type]();
  for (const [key, value] of Object.entries(settings || {})) {
    if (n[key] instanceof AudioParam) n[key].value = value;
    else n[key] = value;
  }
  return n;
}
const chain = (...nodes) => nodes.reduce((a, b) => { a.connect(b); return b; });

/* rise to `peak`, hold, then die away */
function envelope(at, peak, attack, hold, release) {
  const g = audio.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.setValueAtTime(peak, at + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release);
  return g;
}

function hiss(at, length) {
  const s = node('createBufferSource', { buffer: noise, loop: true });
  s.start(at, Math.random() * 2);
  s.stop(at + length);
  return s;
}

function drum(at, level) {
  const o = node('createOscillator', { type: 'sine' });
  o.frequency.setValueAtTime(130, at);
  o.frequency.exponentialRampToValueAtTime(48, at + 0.22);
  chain(o, envelope(at, level, 0.008, 0, 0.32), master);
  o.start(at);
  o.stop(at + 0.4);
}

/* many hands, none exactly together */
function clap(at, level) {
  for (let i = 0; i < 5; i++) {
    const t = at + Math.random() * 0.05;
    chain(hiss(t, 0.12), node('createBiquadFilter', { type: 'bandpass', frequency: 1300 + jitter(700), Q: 1.1 }),
      envelope(t, level, 0.004, 0, 0.08), master);
  }
}

/* a group of voices on one vowel, shaped by two resonances */
function voices(at, pitch, length, level, count) {
  const mix = envelope(at, level, 0.09, length, 0.35);
  for (const [frequency, Q] of [[640, 4], [1080, 6]]) {
    chain(mix, node('createBiquadFilter', { type: 'bandpass', frequency, Q }), master);
  }
  for (let i = 0; i < count; i++) {
    const o = node('createOscillator', { type: 'sawtooth', frequency: pitch * (1 + jitter(0.05)) });
    const wobble = node('createOscillator', { frequency: 4 + Math.random() * 3 });
    const depth = node('createGain', { gain: pitch * 0.015 });
    chain(wobble, depth).connect(o.frequency);
    o.connect(mix);
    const t = at + Math.random() * 0.08;
    for (const s of [o, wobble]) { s.start(t); s.stop(at + length + 0.6); }
  }
}

/* the steady murmur under everything */
function murmur() {
  for (const [type, frequency, Q, level, rate] of [
    ['bandpass', 420, 0.7, 0.5, 1], ['bandpass', 950, 0.9, 0.16, 1.17], ['highpass', 2600, 0.5, 0.018, 0.9]]) {
    const s = node('createBufferSource', { buffer: noise, loop: true, playbackRate: rate });
    const g = node('createGain', { gain: level });
    const swell = node('createOscillator', { frequency: 0.07 + Math.random() * 0.12 });
    chain(swell, node('createGain', { gain: level * 0.3 })).connect(g.gain);
    chain(s, node('createBiquadFilter', { type, frequency, Q }), g, master);
    s.start(0, Math.random() * 2);
    swell.start();
  }
}

/* queue drums, claps and the chant a little ahead of time */
function schedule() {
  while (nextBar < audio.currentTime + 0.5) {
    const phrase = bar % 12;
    if (phrase < 8) {
      for (const beat of BEATS) {
        drum(nextBar + beat, 0.32);
        if (phrase > 1) clap(nextBar + beat, 0.09);
      }
      if (phrase >= 4) {
        const tune = phrase % 2 ? [196, 220, 196] : [220, 262, 220];
        tune.forEach((pitch, i) => voices(nextBar + i * 0.6, pitch, i === 2 ? 0.7 : 0.35, 0.05, 6));
      }
    }
    nextBar += BAR;
    bar++;
  }
}

function start() {
  audio = new (window.AudioContext || window.webkitAudioContext)();
  master = node('createGain', { gain: 0 });
  chain(master, node('createDynamicsCompressor', { threshold: -16, ratio: 5 }), audio.destination);
  // two and a half seconds of soft noise, the raw material for voices and claps
  noise = audio.createBuffer(1, audio.sampleRate * 2.5, audio.sampleRate);
  const data = noise.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.04 * white) / 1.04;
    data[i] = last * 2.6 + white * 0.12;
  }
  murmur();
  document.addEventListener('visibilitychange', () => {
    if (on) document.hidden ? audio.suspend() : audio.resume();
  });
}

/* switch the supporters on or off; call from a click so browsers allow it */
export function setSound(wanted) {
  on = wanted;
  clearInterval(timer);
  if (!wanted) {
    if (!audio) return;
    master.gain.setTargetAtTime(0, audio.currentTime, 0.08);
    setTimeout(() => { if (!on) audio.suspend(); }, 500);
    return;
  }
  if (!audio) start();
  audio.resume();
  master.gain.setTargetAtTime(LEVEL, audio.currentTime, 0.25);
  nextBar = audio.currentTime + 0.1;
  bar = 0;
  timer = setInterval(schedule, 150);
  schedule();
}

export const soundOn = () => on;

/* the whole ground going up for a goal */
export function roar() {
  if (!on) return;
  const t = audio.currentTime + 0.05;
  for (const [frequency, Q, level] of [[520, 0.6, 1.1], [1150, 0.8, 0.6], [2400, 0.9, 0.16]]) {
    const band = node('createBiquadFilter', { type: 'bandpass', frequency, Q });
    band.frequency.setValueAtTime(frequency * 0.7, t);
    band.frequency.linearRampToValueAtTime(frequency * 1.15, t + 0.8);
    chain(hiss(t, 9), band, envelope(t, level, 0.35, 3.2, 5), master);
  }
  for (const pitch of [196, 247, 294, 370]) voices(t + Math.random() * 0.15, pitch, 2.6, 0.07, 5);
  for (let i = 0; i < 18; i++) {
    drum(t + 1.4 + i * 0.3, 0.4);
    clap(t + 1.55 + i * 0.3, 0.14);
  }
  // two air horns
  for (const [start, pitch] of [[0.5, 233], [1.7, 311]]) {
    const o = node('createOscillator', { type: 'sawtooth', frequency: pitch });
    chain(o, node('createBiquadFilter', { type: 'lowpass', frequency: 1400 }),
      envelope(t + start, 0.09, 0.05, 0.7, 0.3), master);
    o.start(t + start);
    o.stop(t + start + 1.2);
  }
}
