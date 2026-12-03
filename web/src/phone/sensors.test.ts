import { startSensors } from './sensors';

type Behavior = 'reading' | { error: string } | { throws: string };

function fakeSensor(behavior: Behavior, reading: Record<string, unknown>) {
  return class extends EventTarget {
    [k: string]: unknown;
    constructor(public opts: unknown) {
      super();
      if (typeof behavior === 'object' && 'throws' in behavior) {
        throw new DOMException('blocked', behavior.throws);
      }
    }
    start() {
      queueMicrotask(() => {
        if (behavior === 'reading') {
          Object.assign(this, reading);
          this.dispatchEvent(new Event('reading'));
        } else if ('error' in behavior) {
          const e = new Event('error');
          Object.assign(e, { error: { name: behavior.error } });
          this.dispatchEvent(e);
        }
      });
    }
    stop() {}
  };
}

function makeWin() {
  const win = new EventTarget() as any;
  win.Magnetometer = fakeSensor({ throws: 'SecurityError' }, {});
  win.Accelerometer = fakeSensor({ error: 'NotReadableError' }, {});
  win.RelativeOrientationSensor = fakeSensor('reading', { quaternion: [0, 0, 0, 1] });
  win.AmbientLightSensor = fakeSensor('reading', { illuminance: 12 });
  return win;
}

afterEach(() => vi.useRealTimers());

test('missing or failing sensors are unavailable; others keep working', async () => {
  vi.useFakeTimers();
  const p = startSensors(makeWin(), () => {});
  await vi.advanceTimersByTimeAsync(1000);
  const { caps, latest } = await p;
  expect(caps.sensors.gyro).toMatchObject({ available: false, reason: 'not supported' });
  expect(caps.sensors.mag).toMatchObject({ available: false, reason: 'SecurityError' });
  expect(caps.sensors.accel).toMatchObject({ available: false, reason: 'NotReadableError' });
  expect(caps.sensors.relQuat).toMatchObject({ available: true, hz: 60 });
  expect(caps.sensors.light.available).toBe(true);
  expect(caps.sensors.ori).toMatchObject({ available: false, reason: 'no events' });
  expect(latest.relQuat).toEqual([0, 0, 0, 1]);
  expect(latest.light).toBe(12);
});

test('event sources become available on first event and update latest', async () => {
  vi.useFakeTimers();
  const win = makeWin();
  const updates: string[] = [];
  const p = startSensors(win, n => updates.push(n));
  win.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: 10, beta: 20, gamma: 30 }));
  win.dispatchEvent(Object.assign(new Event('devicemotion'), {
    acceleration: { x: 1, y: 2, z: 3 },
    accelerationIncludingGravity: { x: 4, y: 5, z: 6 },
    rotationRate: { alpha: 7, beta: 8, gamma: 9 },
    interval: 16,
  }));
  await vi.advanceTimersByTimeAsync(1000);
  const { caps, latest } = await p;
  expect(caps.sensors.ori.available).toBe(true);
  expect(caps.sensors.motion.available).toBe(true);
  expect(latest.ori).toEqual({ a: 10, b: 20, g: 30 });
  expect(latest.motion).toEqual({ acc: [1, 2, 3], accG: [4, 5, 6], rot: [7, 8, 9], interval: 16 });
  expect(updates).toContain('ori');
  expect(updates).toContain('motion');
});

test('null orientation events (no sensor hardware) do not count as available', async () => {
  vi.useFakeTimers();
  const win = makeWin();
  const p = startSensors(win, () => {});
  win.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: null, beta: null, gamma: null }));
  await vi.advanceTimersByTimeAsync(1000);
  const { caps } = await p;
  expect(caps.sensors.ori.available).toBe(false);
});
