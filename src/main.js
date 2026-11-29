import '@fontsource-variable/sora';
import '@fontsource/oswald/700.css';
import './style.css';

// Order matters: each file builds on the ones above it.
import './00-core.js';
import './10-stadium.js';
import './12-shell.js';
import './13-banners.js';
import './14-tifos.js';
import './16-pitch.js';
import './15-brand.js';
import './20-surroundings.js';
import './21-life.js';
import './34-figures.js';
import './35-seats.js';
import './36-crowd.js';
import './37-match.js';
import './38-confetti.js';
import './39-sound.js';
import './40-controls.js';
import './50-ui.js';
import './60-main.js';
import { startCounting } from './count.js';

startCounting('stadium');
