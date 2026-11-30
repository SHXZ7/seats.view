/* =========================================================================
   SHARING — a link that opens the stadium in one exact seat, with the same
   day or night, crowd and players. Nothing is sent from here: the visitor
   chooses WhatsApp, another app or copying, and who it goes to.
   ========================================================================= */

const $ = (s) => document.querySelector(s);

/* a seat as the settings in an address; `scene` says what is switched on,
   `view` whether to sit in it or only choose it */
export function seatQuery(seat, scene, view) {
  const q = new URLSearchParams({ stand: seat.zone.id });
  if (seat.zone.tiers.length > 1) q.set('level', seat.level.toLowerCase());
  q.set('row', seat.row);
  q.set('seat', seat.num);
  if (view) q.set('view', 'seat');
  if (scene.night) q.set('time', 'night');
  if (scene.crowd) q.set('crowd', 'on');
  if (scene.players) q.set('players', 'on');
  return q;
}

/* the address to send someone, to open this seat */
export function seatLink(seat, scene) {
  const url = new URL('stadium.html', location.href);
  url.search = seatQuery(seat, scene, true);
  url.searchParams.set('from', 'share');   // counted as a visit from a shared link
  return url.href;
}

/* an address on this computer or home network cannot be opened from elsewhere */
function reach(host) {
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
    return 'For now this link only works on this computer. It will work for friends once the site is online.';
  }
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) {
    return 'For now this link only works on the same Wi-Fi, while the computer running the site is on.';
  }
  return 'Row and seat numbers are estimates, not ticket numbers. Check your seat when you book.';
}

let message = '';

export function openShare(seat, name, scene) {
  const link = seatLink(seat, scene);
  message = `My view from ${name} at Kaloor stadium (approximate 3D view, not a ticket seat number)`;
  $('#shareName').textContent = name;
  $('#shareLink').value = link;
  $('#shareWhatsapp').href = `https://wa.me/?text=${encodeURIComponent(`${message}: ${link}`)}`;
  $('#shareNote').textContent = reach(location.hostname);
  $('#shareCopy').textContent = 'Copy link';
  $('#share').showModal();
  // keyboards start on Copy; on a touch screen a highlighted button only looks odd
  if (matchMedia('(pointer: coarse)').matches) document.activeElement?.blur();
  else $('#shareCopy').focus();
}

async function copyLink() {
  const field = $('#shareLink');
  let done = false;
  try {
    await navigator.clipboard.writeText(field.value);
    done = true;
  } catch {
    // browsers only offer the clipboard on secure pages; fall back to selecting
    field.select();
    done = document.execCommand('copy');
  }
  $('#shareCopy').textContent = done ? 'Copied ✓' : 'Press Ctrl+C';
}

export function initShare() {
  const box = $('#share');
  $('#shareClose').addEventListener('click', () => box.close());
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  $('#shareCopy').addEventListener('click', copyLink);
  $('#shareLink').addEventListener('focus', (e) => e.target.select());
  // the phone's own share menu, where there is one
  const more = $('#shareMore');
  more.hidden = !navigator.share;
  more.addEventListener('click', () => {
    navigator.share({ title: 'seat.view', text: message, url: $('#shareLink').value }).catch(() => {});
  });
}
