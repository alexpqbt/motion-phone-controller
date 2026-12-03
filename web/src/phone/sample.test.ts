import { buildSample } from './sample';

test('omits unavailable sensors', () => {
  const s = buildSample(7, 100, {
    ori: { a: 1, b: 2, g: 3 },
    gyro: undefined,
    motion: { acc: null as any, accG: null as any, rot: null as any },
  });
  expect(s).toEqual({ type: 'sample', seq: 7, t: 100, ori: { a: 1, b: 2, g: 3 } });
});

test('keeps present motion sub-fields only', () => {
  const s = buildSample(1, 2, { motion: { acc: [1, 2, 3], accG: null as any, interval: 16 } });
  expect(s.motion).toEqual({ acc: [1, 2, 3], interval: 16 });
});
