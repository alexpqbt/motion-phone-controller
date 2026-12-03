export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type Euler = { a: number; b: number; g: number };

export interface Sample {
  type: 'sample';
  seq: number;
  t: number;
  ori?: Euler;
  oriAbs?: Euler;
  motion?: { acc?: Vec3; accG?: Vec3; rot?: Vec3; interval?: number };
  accel?: Vec3;
  linAccel?: Vec3;
  gravity?: Vec3;
  gyro?: Vec3;
  absQuat?: Quat;
  relQuat?: Quat;
  mag?: Vec3;
  light?: number;
}

export type SensorName =
  | 'ori' | 'oriAbs' | 'motion' | 'accel' | 'linAccel' | 'gravity'
  | 'gyro' | 'absQuat' | 'relQuat' | 'mag' | 'light';

export const SENSOR_NAMES: SensorName[] = [
  'ori', 'oriAbs', 'motion', 'accel', 'linAccel', 'gravity',
  'gyro', 'absQuat', 'relQuat', 'mag', 'light',
];

export interface SensorCap { available: boolean; reason?: string; hz?: number }
export interface Caps { type: 'caps'; sensors: Record<SensorName, SensorCap> }
export interface Stats {
  type: 'stats';
  rates: Partial<Record<SensorName, number>>;
  rttP50: number;
  rttP95: number;
}
export interface Ping { type: 'ping'; t: number }
export interface Pong { type: 'pong'; t: number }
export interface PhoneStatus { type: 'phone'; connected: boolean }

export type Msg = Sample | Caps | Stats | Ping | Pong | PhoneStatus;
