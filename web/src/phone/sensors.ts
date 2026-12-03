import type { Caps, SensorCap, SensorName, Vec3 } from '../shared/protocol';
import { SENSOR_NAMES } from '../shared/protocol';
import type { Latest } from './sample';

const FREQUENCY = 60;
const EVENT_WAIT_MS = 1000;

type GenericSpec = {
  name: SensorName;
  ctor: string;
  opts?: Record<string, unknown>;
  read: (s: any) => unknown;
};

const xyz = (s: any): Vec3 => [s.x, s.y, s.z];

const GENERIC: GenericSpec[] = [
  { name: 'accel', ctor: 'Accelerometer', read: xyz },
  { name: 'linAccel', ctor: 'LinearAccelerationSensor', read: xyz },
  { name: 'gravity', ctor: 'GravitySensor', read: xyz },
  { name: 'gyro', ctor: 'Gyroscope', read: xyz },
  { name: 'absQuat', ctor: 'AbsoluteOrientationSensor', opts: { referenceFrame: 'device' }, read: s => [...s.quaternion] },
  { name: 'relQuat', ctor: 'RelativeOrientationSensor', opts: { referenceFrame: 'device' }, read: s => [...s.quaternion] },
  { name: 'mag', ctor: 'Magnetometer', read: xyz },
  { name: 'light', ctor: 'AmbientLightSensor', read: s => s.illuminance },
];

const vec = (o: any): Vec3 | undefined =>
  o && o.x != null && o.y != null && o.z != null ? [o.x, o.y, o.z] : undefined;

/**
 * Starts every motion source the browser offers. Resolves once every source
 * has settled (first reading or error) or EVENT_WAIT_MS has passed.
 * Sensors keep updating `latest` after the promise resolves.
 */
export function startSensors(
  win: Window,
  onUpdate: (name: SensorName) => void,
): Promise<{ caps: Caps; latest: Latest }> {
  const sensors = {} as Record<SensorName, SensorCap>;
  const latest: Latest = {};
  const settled = new Set<SensorName>();
  let resolve!: () => void;
  const done = new Promise<void>(r => (resolve = r));

  const settle = (name: SensorName, cap: SensorCap) => {
    if (settled.has(name)) return;
    sensors[name] = cap;
    settled.add(name);
    if (settled.size === SENSOR_NAMES.length) resolve();
  };

  // Event-based sources.
  const onOri = (name: 'ori' | 'oriAbs') => (e: any) => {
    if (e.alpha == null && e.beta == null && e.gamma == null) return;
    latest[name] = { a: e.alpha ?? 0, b: e.beta ?? 0, g: e.gamma ?? 0 };
    settle(name, { available: true });
    onUpdate(name);
  };
  win.addEventListener('deviceorientation', onOri('ori'));
  win.addEventListener('deviceorientationabsolute', onOri('oriAbs'));
  win.addEventListener('devicemotion', (e: any) => {
    const m = {
      acc: vec(e.acceleration),
      accG: vec(e.accelerationIncludingGravity),
      rot: e.rotationRate && e.rotationRate.alpha != null
        ? ([e.rotationRate.alpha, e.rotationRate.beta, e.rotationRate.gamma] as Vec3)
        : undefined,
      interval: e.interval ?? undefined,
    };
    if (!m.acc && !m.accG && !m.rot) return;
    latest.motion = m;
    settle('motion', { available: true });
    onUpdate('motion');
  });

  // Generic Sensor API sources.
  for (const spec of GENERIC) {
    const Ctor = (win as any)[spec.ctor];
    if (typeof Ctor !== 'function') {
      settle(spec.name, { available: false, reason: 'not supported' });
      continue;
    }
    let sensor: any;
    try {
      sensor = new Ctor({ frequency: FREQUENCY, ...spec.opts });
    } catch (err: any) {
      settle(spec.name, { available: false, reason: err?.name ?? 'Error' });
      continue;
    }
    sensor.addEventListener('reading', () => {
      (latest as any)[spec.name] = spec.read(sensor);
      settle(spec.name, { available: true, hz: FREQUENCY });
      onUpdate(spec.name);
    });
    sensor.addEventListener('error', (e: any) => {
      settle(spec.name, { available: false, reason: e?.error?.name ?? 'Error' });
    });
    try {
      sensor.start();
    } catch (err: any) {
      settle(spec.name, { available: false, reason: err?.name ?? 'Error' });
    }
  }

  const timer = setTimeout(resolve, EVENT_WAIT_MS);
  return done.then(() => {
    clearTimeout(timer);
    for (const name of SENSOR_NAMES) {
      if (!settled.has(name)) {
        sensors[name] = { available: false, reason: name === 'ori' || name === 'oriAbs' || name === 'motion' ? 'no events' : 'no reading' };
      }
    }
    return { caps: { type: 'caps', sensors }, latest };
  });
}
