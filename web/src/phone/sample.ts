import type { Sample } from '../shared/protocol';

export type Latest = Partial<Omit<Sample, 'type' | 'seq' | 't'>>;

const present = (v: unknown) => v !== undefined && v !== null;

/** Builds a sample message, omitting sensors that have no value. */
export function buildSample(seq: number, t: number, latest: Latest): Sample {
  const s: Sample = { type: 'sample', seq, t };
  for (const [k, v] of Object.entries(latest)) {
    if (!present(v)) continue;
    if (k === 'motion') {
      const m = Object.fromEntries(Object.entries(v as object).filter(([, x]) => present(x)));
      if (Object.keys(m).length) s.motion = m;
      continue;
    }
    (s as any)[k] = v;
  }
  return s;
}
