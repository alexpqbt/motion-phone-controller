import { percentile, RateCounter, RttTracker } from './stats';

test('percentile nearest-rank', () => {
  expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
  expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50)).toBe(5);
  expect(percentile([10, 1, 5], 50)).toBe(5);
  expect(percentile([], 50)).toBeNaN();
});

test('RateCounter counts last second', () => {
  const r = new RateCounter();
  for (let i = 0; i < 60; i++) r.tick(i * 16);
  expect(r.hz(1000)).toBe(60);
  expect(r.hz(3000)).toBe(0);
});

test('RttTracker keeps the last 60 values', () => {
  const t = new RttTracker();
  for (let i = 0; i < 60; i++) t.add(1000);
  for (let i = 0; i < 60; i++) t.add(10);
  expect(t.p95()).toBe(10);
  expect(t.p50()).toBe(10);
});
