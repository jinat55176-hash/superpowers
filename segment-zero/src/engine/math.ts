// Pure helpers. Nothing here keeps state, so frame N is always the same picture.
export const FPS = 40;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
export const smoother = (x: number) => { const t = clamp(x); return t * t * t * (t * (6 * t - 15) + 10); };
export const mod = (x: number, n: number) => ((x % n) + n) % n;

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Anticipation (-14%) -> action (+8% overshoot) -> settle at exactly 1. Continuous everywhere. */
export function threeBeat(u: number) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < 0.22) return -0.14 * smooth(u / 0.22);
  if (u < 0.68) { const k = (u - 0.22) / 0.46; return lerp(-0.14, 1.08, 1 - Math.pow(1 - k, 3)); }
  return lerp(1.08, 1, smooth((u - 0.68) / 0.32));
}

export type Key = readonly [frame: number, value: number];
/** Value that moves to each key with a three-beat gesture starting on the key's frame. */
export function track(frame: number, keys: readonly Key[], dur = 24) {
  let v = keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [f, target] = keys[i];
    if (frame < f) break;
    const next = keys[i + 1]?.[0] ?? Infinity;
    v = lerp(v, target, threeBeat((frame - f) / Math.min(dur, Math.max(1, next - f))));
  }
  return v;
}

export interface IK { upper: number; fore: number; reach: boolean }
/** Two-bone IK. Returns absolute angles (radians, 0 = +x). bend = +1 or -1 picks the elbow side. */
export function solveIK(sx: number, sy: number, tx: number, ty: number, l1: number, l2: number, bend = 1): IK {
  const dx = tx - sx, dy = ty - sy, dist = Math.hypot(dx, dy);
  const d = clamp(dist, Math.abs(l1 - l2) + 1e-4, (l1 + l2) * 0.9995);
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const base = Math.atan2(dy, dx), upper = base + bend * a;
  const ex = sx + Math.cos(upper) * l1, ey = sy + Math.sin(upper) * l1;
  const gx = sx + Math.cos(base) * d, gy = sy + Math.sin(base) * d;
  return { upper, fore: Math.atan2(gy - ey, gx - ex), reach: dist <= l1 + l2 };
}
