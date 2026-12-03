import type { Quat, Sample } from '../shared/protocol';
import { applyOffset, earthToThree, eulerToDeviceQuat, multiply, recenter, sampleToQuat } from './orientation';

// q and -q are the same rotation.
const close = (a: Quat, b: Quat) => {
  const d = Math.abs(a.reduce((s, v, i) => s + v * b[i], 0));
  expect(d).toBeCloseTo(1, 6);
};
const axisAngle = (x: number, y: number, z: number, deg: number): Quat => {
  const h = (deg * Math.PI) / 360;
  return [x * Math.sin(h), y * Math.sin(h), z * Math.sin(h), Math.cos(h)];
};
const sample = (extra: Partial<Sample>): Sample => ({ type: 'sample', seq: 0, t: 0, ...extra });

test('flat, facing north → identity', () => close(sampleToQuat(sample({ ori: { a: 0, b: 0, g: 0 } }))!, [0, 0, 0, 1]));
test('alpha 90 → +90° about three Y', () => close(earthToThree(eulerToDeviceQuat({ a: 90, b: 0, g: 0 })), axisAngle(0, 1, 0, 90)));
test('beta 90 → +90° about three X', () => close(earthToThree(eulerToDeviceQuat({ a: 0, b: 90, g: 0 })), axisAngle(1, 0, 0, 90)));
test('gamma 90 → −90° about three Z', () => close(earthToThree(eulerToDeviceQuat({ a: 0, b: 0, g: 90 })), axisAngle(0, 0, 1, -90)));
test('combined Euler matches Z·X·Y composition', () => {
  const q = eulerToDeviceQuat({ a: 30, b: 40, g: 50 });
  close(q, multiply(multiply(axisAngle(0, 0, 1, 30), axisAngle(1, 0, 0, 40)), axisAngle(0, 1, 0, 50)));
});
test('relQuat preferred over ori', () => {
  const q = axisAngle(1, 0, 0, 30);
  close(sampleToQuat(sample({ relQuat: q, ori: { a: 50, b: 0, g: 0 } }))!, earthToThree(q));
});
test('recenter makes current pose identity', () => {
  const cur = earthToThree(eulerToDeviceQuat({ a: 20, b: 35, g: -10 }));
  close(multiply(recenter(cur), cur), [0, 0, 0, 1]);
});
test('no orientation → null', () => expect(sampleToQuat(sample({}))).toBeNull());

test('after recentering upright, turning left yaws the cube (world-frame offset)', () => {
  const upright = earthToThree(eulerToDeviceQuat({ a: 0, b: 90, g: 0 }));
  const turned = earthToThree(eulerToDeviceQuat({ a: 90, b: 90, g: 0 }));
  close(applyOffset(recenter(upright), turned), axisAngle(0, 1, 0, 90));
});
