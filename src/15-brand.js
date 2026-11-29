import { provide } from './late.js';
import { MARK } from './logo-shape.js';

/* =========================================================================
   BRAND — seat.view name, colours, logo and in-stadium artwork.
   Change the identity here (page text lives in the .html files, colours in theme.css).
   ========================================================================= */

export const BRAND = {
  name: 'seat.view',
  tagline: 'See the view before you sit',
  black: '#0b0b0d',
  yellow: '#ffd100',
  white: '#ffffff'
};
export const F_DISPLAY = '"Sora Variable", system-ui, sans-serif';
export const F_ML = '"NotoMal", "Nirmala UI", "Noto Sans Malayalam", sans-serif';

/* the logo, drawn from the same shapes as public/logo.svg */
export function drawLogo(x, cx, cy, size) {
  x.save();
  x.translate(cx - size / 2, cy - size / 2);
  x.scale(size / 64, size / 64);
  const gold = x.createLinearGradient(0, 0, 64, 64);
  gold.addColorStop(0, '#ffe647'); gold.addColorStop(1, '#ffb800');
  const dot = (r, fill) => { x.fillStyle = fill; x.beginPath(); x.arc(...MARK.centre, r, 0, Math.PI * 2); x.fill(); };
  x.fillStyle = BRAND.black;
  x.beginPath(); x.roundRect(0, 0, 64, 64, 16); x.fill();
  x.fillStyle = gold; x.fill(new Path2D(MARK.bowl));
  x.fillStyle = BRAND.white; x.fill(new Path2D(MARK.view));
  dot(MARK.ring, BRAND.black);
  dot(MARK.ball, gold);
  x.restore();
}

/* big screen inside the bowl */
function drawScreenArt(x, W, H) {
  x.fillStyle = BRAND.yellow; x.fillRect(0, 0, W, H);
  drawLogo(x, W / 2, H * 0.34, H * 0.46);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = BRAND.black;
  x.font = `800 ${H * 0.17}px ${F_DISPLAY}`;
  x.fillText(BRAND.name, W / 2, H * 0.71, W * 0.9);
  x.font = `600 ${H * 0.07}px ${F_DISPLAY}`;
  x.fillText(BRAND.tagline, W / 2, H * 0.88, W * 0.9);
}

provide('F_DISPLAY', () => F_DISPLAY);
provide('F_ML', () => F_ML);
provide('drawScreenArt', () => drawScreenArt);
