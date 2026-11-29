/* Stands and blocks as grouped on the stadium's seating plan, used by the
   stadium and the home page map. Where each block starts and ends is read from
   that plan by eye.
   from / to are in half turns around the bowl:
   0 = south end, 0.5 = west side, 1 = north end, 1.5 = east side.
   only: the first and last row of the level that belong to the zone. */
const gallery = (id, name, short, from, to) => ({ id, name, short, kind: 'gallery', tiers: [1, 2], from, to });
const lower = (id, name, short, from, to, more = {}) => ({ id, name, short, kind: 'block', tiers: [0], from, to, ...more });

export const ZONES = [
  gallery('east', 'East Gallery', 'East', 1.232, 1.768),
  gallery('south', 'South Gallery', 'South', 1.768, 0.25),
  gallery('west', 'AVT West Gallery', 'West', 0.25, 0.761),
  gallery('north', 'North Gallery', 'North', 0.761, 1.232),
  lower('a', 'Block A', 'A', 0.610, 0.775),
  lower('b1', 'Block B1', 'B1', 0.775, 0.915),
  lower('b2', 'Block B2', 'B2', 0.915, 1.089),
  lower('b3', 'Block B3', 'B3', 1.089, 1.232),
  lower('c1', 'Block C1', 'C1', 1.232, 1.389),
  lower('c2', 'Block C2', 'C2', 1.389, 1.603),
  lower('c3', 'Block C3', 'C3', 1.603, 1.767),
  lower('d1', 'Block D1', 'D1', 1.767, 1.909),
  lower('d2', 'Block D2', 'D2', 1.909, 0.087),
  lower('d3', 'Away Stand (D3)', 'D3', 0.087, 0.232, { kind: 'away' }),
  lower('e', 'Block E', 'E', 0.268, 0.440),
  lower('vip', 'VIP', 'VIP', 0.440, 0.610, { kind: 'vip', only: [1, 13], depth: [0, 0.66] }),
  lower('owners', 'Owners Box', 'Owners', 0.440, 0.610, { kind: 'owners', only: [14, 18], depth: [0.69, 1] })
];

/* the way in for the players, a gap in the lower level (half turns) */
export const PLAYERS_ENTRY = [0.232, 0.268];

/* draw the stands as sectors of a 320 x 232 SVG */
const point = (rx, ry, half) => [160 + rx * Math.cos(half * Math.PI), 116 + ry * Math.sin(half * Math.PI)];
function sector(from, to, [irx, iry], [orx, ory]) {
  const span = (to - from + 2) % 2;
  const outer = [], inner = [];
  for (let i = 0; i <= 24; i++) {
    const h = from + span * i / 24;
    outer.push(point(orx, ory, h));
    inner.unshift(point(irx, iry, h));
  }
  return 'M' + [...outer, ...inner].map(p => p.map(v => v.toFixed(1)).join(' ')).join('L') + 'Z';
}
const RING = { gallery: [[100, 77], [138, 110]], lower: [[63, 47], [100, 77]] };
const between = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

/* shape and label position of one stand on that map */
export function mapShape(z) {
  const isGallery = z.kind === 'gallery';
  const [near, far] = isGallery ? RING.gallery : RING.lower;
  const [from, to] = z.depth || [0, 1];
  const inner = between(near, far, from), outer = between(near, far, to);
  const middle = z.from + ((z.to - z.from + 2) % 2) / 2;
  const [x, y] = point((inner[0] + outer[0]) / 2, (inner[1] + outer[1]) / 2, middle);
  return { d: sector(z.from, z.to, inner, outer), gallery: isGallery, x: x.toFixed(1), y: (y + 3.5).toFixed(1) };
}

/* the players' entry, drawn across the rings */
export function entryShape() {
  return sector(PLAYERS_ENTRY[0], PLAYERS_ENTRY[1], RING.lower[0], [144, 115]);
}
