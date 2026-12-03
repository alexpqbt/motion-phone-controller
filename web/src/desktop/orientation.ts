import type { Euler, Quat, Sample, Vec3 } from '../shared/protocol';

const DEG = Math.PI / 180;

const axis = (x: number, y: number, z: number, rad: number): Quat => {
  const s = Math.sin(rad / 2);
  return [x * s, y * s, z * s, Math.cos(rad / 2)];
};

/** Hamilton product a·b (apply b, then a). Quaternions are [x, y, z, w]. */
export function multiply(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** W3C device→Earth rotation: intrinsic Z-X'-Y'' (alpha, beta, gamma in degrees). Earth frame: x east, y north, z up. */
export function eulerToDeviceQuat(e: Euler): Quat {
  return multiply(multiply(axis(0, 0, 1, e.a * DEG), axis(1, 0, 0, e.b * DEG)), axis(0, 1, 0, e.g * DEG));
}

/** Basis change Earth (x east, y north, z up) → three.js (x right, y up, z toward viewer). */
export function earthToThree(q: Quat): Quat {
  const [x, y, z, w] = q;
  return [x, z, -y, w];
}

export type OrientationSource = 'relQuat' | 'ori' | 'oriAbs' | 'tilt';

/** Gravity-like reading for tilt: GravitySensor, then devicemotion, then raw Accelerometer. */
function upVector(s: Sample): Vec3 | null {
  const v = s.gravity ?? s.motion?.accG ?? s.accel;
  if (!v || Math.hypot(v[0], v[1], v[2]) === 0) return null;
  return v;
}

/**
 * Tilt-only Euler (alpha = 0) from the up vector measured in device axes.
 * At rest an accelerometer reads +g along "up", so with R = Rz(a)Rx(b)Ry(g):
 * up = (-cos b sin g, sin b, cos b cos g). Yaw is unobservable without a gyroscope or compass.
 */
function tiltFromUp([x, y, z]: Vec3): Euler {
  return {
    a: 0,
    b: Math.atan2(y, Math.hypot(x, z)) / DEG,
    g: Math.atan2(-x, z) / DEG,
  };
}

/** Which input drives the cube: relQuat, ori, oriAbs, then tilt from gravity (phones without a gyroscope). */
export function orientationSource(s: Sample): OrientationSource | null {
  if (s.relQuat) return 'relQuat';
  if (s.ori) return 'ori';
  if (s.oriAbs) return 'oriAbs';
  if (upVector(s)) return 'tilt';
  return null;
}

/** Cube orientation for a sample, following the priority of orientationSource. */
export function sampleToQuat(s: Sample): Quat | null {
  switch (orientationSource(s)) {
    case 'relQuat': return earthToThree(s.relQuat!);
    case 'ori': return earthToThree(eulerToDeviceQuat(s.ori!));
    case 'oriAbs': return earthToThree(eulerToDeviceQuat(s.oriAbs!));
    case 'tilt': return earthToThree(eulerToDeviceQuat(tiltFromUp(upVector(s)!)));
    default: return null;
  }
}

/** Rotates vector v by quaternion q. */
function rotateVec(q: Quat, v: Vec3): Vec3 {
  const p = multiply(multiply(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
  return [p[0], p[1], p[2]];
}

/**
 * Yaw-only offset that turns the phone's heading into the screen. The heading
 * is the phone's top edge projected on the floor, or its back when the phone
 * is held upright (top edge near vertical). Tilt is left as measured, because
 * the orientation sensors fix "up" from gravity but their heading is arbitrary.
 */
export function headingOffset(q: Quat): Quat {
  let f = rotateVec(q, [0, 0, -1]); // box top edge (phone top)
  if (Math.hypot(f[0], f[2]) < 0.5) f = rotateVec(q, [0, -1, 0]); // box back (phone back)
  const phi = Math.atan2(f[0], -f[2]);
  return axis(0, 1, 0, phi);
}

/** Displayed pose: the world-frame yaw offset applied to the raw pose. */
export function applyOffset(offset: Quat, q: Quat): Quat {
  return multiply(offset, q);
}
