/* The seat behind each homepage picture (public/img/views/<key>-day|night.jpg).
   Read from the model when the pictures were rendered, using the same default
   seat the stadium opens for that stand. Render again if the bowl changes.
   [key, stand id, level, row, seat, metres to centre, eye height, under roof] */
export const VIEWS = [
  ['east-middle', 'east', 'Middle', 5, 122, 91, 14.8, true],
  ['east-upper', 'east', 'Upper', 5, 134, 105, 24.2, true],
  ['south-middle', 'south', 'Middle', 5, 98, 110, 14.8, true],
  ['south-upper', 'south', 'Upper', 5, 105, 124, 24.2, true],
  ['west-middle', 'west', 'Middle', 5, 117, 91, 14.8, true],
  ['west-upper', 'west', 'Upper', 5, 132, 105, 24.2, true],
  ['north-middle', 'north', 'Middle', 5, 95, 110, 14.8, true],
  ['north-upper', 'north', 'Upper', 5, 101, 124, 24.2, true],
  ['a', 'a', 'Lower', 8, 30, 82, 5.4, false],
  ['e', 'e', 'Lower', 8, 32, 80, 5.4, false],
  ['vip', 'vip', 'Lower', 6, 36, 72, 4.6, false],
  ['d2', 'd2', 'Lower', 8, 30, 93, 5.4, false],
  ['c2', 'c2', 'Lower', 8, 45, 74, 5.4, false],
  ['b2', 'b2', 'Lower', 8, 30, 93, 5.4, false],
  ['d3', 'd3', 'Lower', 8, 24, 91, 5.4, false]
].map(([key, zone, level, row, seat, distance, height, covered]) =>
  ({ key, zone, level, row, seat, distance, height, covered }));
