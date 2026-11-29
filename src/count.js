/* Anonymous usage counts: which pages, stands and features are used. Only the
   names in usage-names.js are accepted, and nothing sent identifies anyone: no
   cookie and no visitor number. The server keeps daily totals only. */

/* set from the stats page, so the owner's own visits are left out */
export const SKIP_KEY = 'seatview-no-count';

function skipped() {
  try { return localStorage.getItem(SKIP_KEY) === '1'; } catch { return false; }
}

/* not on the development server, for automated browsers, or for anyone who has
   asked sites not to track them */
const off = () => import.meta.env.DEV || navigator.webdriver
  || navigator.globalPrivacyControl || navigator.doNotTrack === '1' || skipped();

export function count(...events) {
  if (off()) return;
  // a beacon still arrives when the page is being left; failing is harmless
  try { navigator.sendBeacon(new URL('api/count', location.href), JSON.stringify({ events })); } catch { /* not counted */ }
}

const SITES = [
  ['linkedin', /(^|\.)(linkedin\.com|lnkd\.in)$/], ['instagram', /(^|\.)instagram\.com$/],
  ['whatsapp', /(^|\.)(whatsapp\.com|wa\.me)$/], ['facebook', /(^|\.)(facebook\.com|fb\.me)$/],
  ['x', /(^|\.)(t\.co|x\.com|twitter\.com)$/], ['google', /(^|\.)google(\.[a-z]{2,3}){1,2}$/], ['github', /(^|\.)github\.com$/]
];
/* a link can say where it was posted, for example ?from=linkedin */
const TAGS = ['share', 'linkedin', 'instagram', 'whatsapp'];

/* where this visit came from, or null for a reload or a move within the site */
function arrival() {
  const how = performance.getEntriesByType('navigation')[0]?.type;
  if (how && how !== 'navigate') return null;
  let host = '';
  try { host = new URL(document.referrer).hostname; } catch { /* no referrer */ }
  if (host === location.hostname) return null;
  const tag = new URLSearchParams(location.search).get('from');
  if (TAGS.includes(tag)) return tag;
  if (!host) return 'direct';
  return SITES.find(([, pattern]) => pattern.test(host))?.[0] || 'other';
}

function device() {
  if (!matchMedia('(pointer: coarse)').matches) return 'computer';
  return Math.min(screen.width, screen.height) < 600 ? 'phone' : 'tablet';
}

/* buttons that count each time they are pressed */
const PRESSES = { goal: 'goal', shareSeat: 'share', shareWhatsapp: 'send-whatsapp', shareCopy: 'send-copy', shareMore: 'send-more' };
/* switches that count only when turned on */
const SWITCHES = { crowd: 'crowd', match: 'players', sound: 'sound', daynight: 'night' };

function onClick(event) {
  // clicks made by the page itself (a link switching the crowd on) are not use
  const target = event.isTrusted && event.target.closest?.('a, button');
  if (!target) return;
  const { id } = target;
  if (target.matches('a[href*="district.in"]')) count(['action', 'book']);
  else if (Object.hasOwn(PRESSES, id)) count(['action', PRESSES[id]]);
  // this runs after the button's own handler, so its new state can be read
  else if (Object.hasOwn(SWITCHES, id)) {
    if (target.getAttribute('aria-pressed') === 'true') count(['action', SWITCHES[id]]);
  } else if (id === 'compare' && document.querySelector('#compareView')?.open) count(['action', 'compare']);
}

/* call once on each page */
export function startCounting(page) {
  const events = [['page', page]];
  const source = arrival();
  if (source) events.push(['visit', ''], ['source', source], ['device', device()]);
  count(...events);
  document.addEventListener('click', onClick);
}
