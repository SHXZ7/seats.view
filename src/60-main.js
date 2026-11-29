import { AD_BOARDS, DPR_CAP, S, camera, cloudGroup, floodLights, renderer, scene, sun, updateSky } from './00-core.js';
import { buildBowl } from './10-stadium.js';
import { buildPitchSide } from './16-pitch.js';
import { updateMatch } from './37-match.js';
import { updateConfetti } from './38-confetti.js';
import { buildBanners } from './13-banners.js';
import { buildFacade, buildFloodlights, buildRoof, updateSigns } from './12-shell.js';
import { buildBuildings, buildForecourt, buildGround, buildHorizon, buildLand, buildMetro, buildRoadSigns, buildRoads, buildStreetLamps, buildWater, mixerObjects } from './20-surroundings.js';
import { buildGreenery, buildPeople, buildVehicles } from './21-life.js';
import { buildMarkers, buildSeatCatalog, updateMarkers } from './35-seats.js';
import { updateCrowd } from './36-crowd.js';
import { resetCamera, updateCamera } from './40-controls.js';
import { $, initUI, setHour, setLoad } from './50-ui.js';
import { registerFonts } from './fonts.js';
import { loadGeo } from './geo.js';

/* =========================================================================
   BOOT + RENDER LOOP
   ========================================================================= */

const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

const BUILD_STEPS = [
  ['Preparing the ground', () => buildGround()],
  ['Drawing the roads', () => { buildLand(); buildWater(); buildRoads(); }],
  ['Adding the neighbourhood', () => buildBuildings()],
  ['Adding the metro line', () => buildMetro()],
  ['Planting trees', () => buildGreenery()],
  ['Placing street details', () => { buildStreetLamps(); buildRoadSigns(); }],
  ['Starting the traffic', () => { buildVehicles(); buildPeople(); }],
  ['Laying the forecourt', () => { buildForecourt(); buildHorizon(); }],
  ['Building the stands', () => buildBowl()],
  ['Adding the outer walls', () => buildFacade()],
  ['Raising the roof', () => buildRoof()],
  ['Setting up floodlights', () => buildFloodlights()],
  ['Preparing the pitch', () => buildPitchSide()],
  ['Hanging the banners', () => buildBanners()],
  ['Numbering the seats', () => { buildSeatCatalog(); buildMarkers(); }],
  ['Setting the sky', () => updateSky(S.hour)]
];

async function boot() {
  setLoad(2, 'Loading fonts');
  try { await registerFonts(); } catch (e) { console.warn('fonts', e); }
  await loadGeo();
  const total = BUILD_STEPS.length;
  for (let i = 0; i < total; i++) {
    const [label, fn] = BUILD_STEPS[i];
    setLoad(Math.round((i / total) * 100), label);
    await nextFrame();
    fn();
  }
  setLoad(100, 'Ready');
  await nextFrame();

  // panels must be laid out before the camera frames the stadium around them
  document.body.classList.add('ready');
  resetCamera();
  initUI();
  setHour(S.hour);
  S.ready = true;
  $('#loader').classList.add('hide');
  requestAnimationFrame(loop);
}

/* --------------------------- adaptive quality --------------------------- */
/* sharpness steps, best first; steps above the screen's own limit are skipped */
const RATIOS = [DPR_CAP, ...[1.25, 1, 0.85, 0.72].filter(r => r < DPR_CAP)];
const perf = { frames: 0, time: 0, level: 0, quick: 0, raises: 2 };
function adaptQuality(seconds) {
  if (seconds > 0.5) return;                 // the tab was hidden or paused
  perf.frames++; perf.time += seconds;
  if (perf.time < 1.5) return;
  const fps = perf.frames / perf.time;
  perf.frames = 0; perf.time = 0;
  if (fps < 28) {
    perf.quick = 0;
    if (perf.level < RATIOS.length - 1) {
      perf.level = Math.min(RATIOS.length - 1, perf.level + (fps < 15 ? 2 : 1));
      renderer.setPixelRatio(RATIOS[perf.level]);
    } else if (renderer.shadowMap.enabled && fps < 22) {
      renderer.shadowMap.enabled = false;
      sun.castShadow = false;
      scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
    }
  } else if (fps > 55 && perf.level > 0 && perf.raises > 0 && ++perf.quick >= 4) {
    // sharpen again after a steady run, only a couple of times to avoid flicker
    perf.quick = 0; perf.raises--;
    renderer.setPixelRatio(RATIOS[--perf.level]);
  }
}

/* ------------------------------- loop ------------------------------- */
let prevT = 0;

function loop(now) {
  requestAnimationFrame(loop);
  const elapsed = (now - prevT) / 1000;
  const dt = Math.min(0.05, elapsed || 0.016);
  prevT = now;
  S.t += dt;
  const t = S.t;

  updateCamera(dt);
  updateMarkers(t);
  updateCrowd(t, camera.position);
  updateMatch(dt);
  updateConfetti(dt, t);
  updateSigns();
  for (const m of mixerObjects) m.update(dt);

  // scrolling LED boards
  for (const tex of AD_BOARDS) tex.offset.x = (tex.offset.x + dt * 0.012) % 1;

  // drifting clouds
  cloudGroup.rotation.y += dt * 0.0035;

  // subtle floodlight shimmer
  if (S.flood > 0.02) {
    for (let i = 0; i < floodLights.length; i++) {
      floodLights[i].glow.material.opacity = (0.72 + Math.sin(t * 11 + i * 2.1) * 0.03) * S.flood;
    }
  }

  adaptQuality(elapsed);
  renderer.render(scene, camera);
}

boot().catch(err => {
  console.error(err);
  const s = $('#loadStep');
  s.textContent = 'Could not load the stadium: ' + err.message;
  s.style.color = '#ff9a9a';
  $('#loadBar').style.background = '#c0392b';
});
