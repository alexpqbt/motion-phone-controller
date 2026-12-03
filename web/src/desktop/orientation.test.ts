import type { Quat, Sample } from '../shared/protocol';
import { applyOffset, earthToThree, eulerToDeviceQuat, headingOffset, multiply, orientationSource, sampleToQuat } from './orientation';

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

test('no orientation → null', () => expect(sampleToQuat(sample({}))).toBeNull());

describe('headingOffset (Recenter aligns heading only)', () => {
  const rotate = (q: Quat, v: [number, number, number]): number[] => {
    const p = multiply(multiply(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
    return p.slice(0, 3);
  };
  const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 5));
  const pose = (a: number, b: number, g: number) => earthToThree(eulerToDeviceQuat({ a, b, g }));

  test('flat phone at any heading → identity (top edge into the screen)', () =>
    close(applyOffset(headingOffset(pose(70, 0, 0)), pose(70, 0, 0)), [0, 0, 0, 1]));

  test('upright phone → box upright with its screen facing the camera', () => {
    const q = pose(-40, 90, 0);
    const shown = applyOffset(headingOffset(q), q);
    near(rotate(shown, [0, 0, -1]), [0, 1, 0]); // top edge up
    near(rotate(shown, [0, 1, 0]), [0, 0, 1]);  // screen toward camera
  });

  test('offset is a pure yaw, so measured tilt is kept', () => {
    const q = pose(33, 40, -25);
    const o = headingOffset(q);
    expect(o[0]).toBeCloseTo(0, 9);
    expect(o[2]).toBeCloseTo(0, 9);
  });

  test('after aligning, turning the phone left by 90° yaws the box by 90°', () => {
    const before = pose(10, 90, 0);
    const o = headingOffset(before);
    const after = pose(100, 90, 0);
    close(applyOffset(o, after), multiply(axisAngle(0, 1, 0, 90), applyOffset(o, before)));
  });
});

describe('fallback for phones without a gyroscope', () => {
  const G = 9.81;
  const tiltOf = (b: number, g: number) => earthToThree(eulerToDeviceQuat({ a: 0, b, g }));

  test('gravity flat on table → identity', () => close(sampleToQuat(sample({ gravity: [0, 0, G] }))!, [0, 0, 0, 1]));

  test('gravity with phone upright (top up) → beta 90', () =>
    close(sampleToQuat(sample({ gravity: [0, G, 0] }))!, tiltOf(90, 0)));

  test('gravity with phone rolled 30° → gamma 30', () => {
    const r = (30 * Math.PI) / 180;
    close(sampleToQuat(sample({ gravity: [-G * Math.sin(r), 0, G * Math.cos(r)] }))!, tiltOf(0, 30));
  });

  test('combined pitch and roll', () => {
    const b = (40 * Math.PI) / 180, g = (-25 * Math.PI) / 180;
    const u: [number, number, number] = [-Math.cos(b) * Math.sin(g) * G, Math.sin(b) * G, Math.cos(b) * Math.cos(g) * G];
    close(sampleToQuat(sample({ gravity: u }))!, tiltOf(40, -25));
  });

  test('uses devicemotion accelerationIncludingGravity when GravitySensor is absent', () =>
    close(sampleToQuat(sample({ motion: { accG: [0, G, 0] } }))!, tiltOf(90, 0)));

  test('uses Accelerometer when nothing else is present', () =>
    close(sampleToQuat(sample({ accel: [0, G, 0] }))!, tiltOf(90, 0)));

  test('oriAbs used when ori and relQuat are absent', () =>
    close(sampleToQuat(sample({ oriAbs: { a: 90, b: 0, g: 0 }, gravity: [0, 0, G] }))!, axisAngle(0, 1, 0, 90)));

  test('ori still preferred over gravity', () =>
    close(sampleToQuat(sample({ ori: { a: 90, b: 0, g: 0 }, gravity: [0, G, 0] }))!, axisAngle(0, 1, 0, 90)));

  test('zero gravity vector → null', () => expect(sampleToQuat(sample({ gravity: [0, 0, 0] }))).toBeNull());

  test('orientationSource reports which input drove the cube', () => {
    expect(orientationSource(sample({ relQuat: [0, 0, 0, 1] }))).toBe('relQuat');
    expect(orientationSource(sample({ ori: { a: 0, b: 0, g: 0 } }))).toBe('ori');
    expect(orientationSource(sample({ oriAbs: { a: 0, b: 0, g: 0 } }))).toBe('oriAbs');
    expect(orientationSource(sample({ gravity: [0, 0, G] }))).toBe('tilt');
    expect(orientationSource(sample({}))).toBeNull();
  });
});
