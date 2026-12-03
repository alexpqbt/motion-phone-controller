import { flattenSample, SeqGapCounter } from './panels';

test('flattenSample lists present fields only', () => {
  const rows = flattenSample({ type: 'sample', seq: 1, t: 0, gyro: [0.1, 0.2, 0.3], light: 12 });
  expect(rows).toEqual([['gyro', '0.10, 0.20, 0.30'], ['light', '12.00']]);
});

test('flattenSample expands orientation and motion', () => {
  const rows = flattenSample({
    type: 'sample', seq: 1, t: 0,
    ori: { a: 1, b: 2, g: 3 },
    motion: { acc: [1, 2, 3], interval: 16 },
  });
  expect(rows).toEqual([
    ['ori', '1.00, 2.00, 3.00'],
    ['motion.acc', '1.00, 2.00, 3.00'],
    ['motion.interval', '16.00'],
  ]);
});

test('SeqGapCounter counts gaps and resets on phone reconnect', () => {
  const g = new SeqGapCounter();
  [1, 2, 5, 6].forEach(s => g.push(s));
  expect(g.gaps).toBe(2);
  g.push(0);
  g.push(1);
  expect(g.gaps).toBe(2);
});
