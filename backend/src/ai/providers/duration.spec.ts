import { parseDurationMs } from './duration.js';

it.each([
  ['2m59.56s', 179560],
  ['7.66s', 7660],
  ['1h2m3s', 3723000],
  ['250ms', 250],
  ['2', 2000],
  ['', undefined],
  [null, undefined],
  ['domani', undefined],
  ['5x', undefined],
])('parseDurationMs(%s) = %s', (input, expected) => {
  expect(parseDurationMs(input)).toBe(expected);
});
