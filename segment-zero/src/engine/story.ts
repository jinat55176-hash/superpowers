// The performance. Every value is a pure function of (frame, timing), and every key sits on a
// word cue, so replacing the voice moves the whole film.
import { clamp, FPS, lerp, mod, mulberry32, smooth, track, type Key } from './math.ts';
import { cueFrame, cues, lineStart, mixMouth, mouthAt, MOUTHS, toFrame, type Mouth, type Timing } from './timing.ts';

export const R = 0.3; // head radius in metres; every proportion of the hero is a multiple of it
export const SEAT = { hipX: -0.42, hipY: 0.56, backTopY: 1.2, footplateY: 0.0 };
export const HIP_TO_HEAD = 2.9 * R; // hip -> head centre when sitting upright
export const ARM = { upper: 0.33, fore: 0.33, shoulderX: 0.2, shoulderY: 1.5 * R };
/** World positions the right hand can hold. Unit tests check that the arm really reaches them. */
export const HOLD = {
  rest:     [-0.04, 0.72] as const,
  throttle: [0.16, 0.99] as const,
  horn:     [0.12, 1.5] as const,
  button:   [0.36, 1.02] as const,
};

export interface Pose {
  turn: number; lean: number; nod: number; breath: number; sway: number;
  lidL: number; lidR: number; eyeX: number; eyeY: number; browL: number; browR: number; browY: number;
  mouth: Mouth; hand: { x: number; y: number }; grip: number; headBob: number;
}
export interface ClockState { mood: number; ring: number; hop: number; blink: number; mouth: Mouth }
export interface World {
  frame: number; line: number; speed: number; dist: number; throttle: number; horn: number; button: number;
  light: number; flash: number; alarm: number; brake: number; gauge: number; sign: string; signSwing: number; endCard: number; shake: number; awake: number;
}

export function makeStory(t: Timing) {
  const L = (n: number) => lineStart(t, n);
  const C = (n: number, type: string) => cueFrame(t, n, type);
  const look = C(2, 'look'), pull = C(10, 'throttle'), horn = C(11, 'horn'), slowBlink = C(12, 'slow_blink');
  const sleep = C(13, 'sleep'), wake = C(15, 'wake'), press = C(15, 'button'), calm8 = C(8, 'calm');
  const alarms = [[C(6, 'alarm_on'), calm8], [C(14, 'alarm_on'), press + 6]] as const;
  const lights = [[C(5, 'light_on'), calm8], [C(14, 'light_on'), press + 6]] as const;
  const brakes = [[C(7, 'brake'), calm8], [C(14, 'brake'), press + 10]] as const;
  const signs = cues(t, 'sign').map((c) => ({ f: toFrame(c.start), text: String(c.value) }));
  const within = (f: number, spans: readonly (readonly [number, number])[]) => spans.some(([a, b]) => f >= a && f < b);

  // -- hero tracks. dur = 24 frames unless noted
  const K = {
    turn: [[0, 0.55], [look, -0.05], [L(3), 0.9], [L(5), 0.55], [C(6, 'alarm_on'), 1], [L(8), 0.2], [L(9), -0.35], [pull - 14, 0.9], [L(11), 0.4], [L(12), 0.05], [L(13), 0.35], [sleep, 0.15], [wake, 0.1], [press - 14, 0.9], [L(16) + 10, 0.65]],
    lean: [[0, 0.03], [look, -0.03], [C(6, 'alarm_on'), -0.1], [L(8), 0.02], [pull - 12, -0.1], [pull + 40, 0], [horn - 10, 0.05], [horn + 44, 0], [sleep, 0.1], [C(14, 'alarm_on'), 0.04], [press - 16, -0.12], [L(16), -0.02]],
    nod:  [[0, 0], [look, -0.02], [L(4), 0.02], [sleep, -0.16], [wake, -0.03], [press - 14, 0.03], [L(16), 0]],
    lidL: [[0, 0.8], [look, 1], [C(6, 'alarm_on'), 1.2], [L(8), 0.75], [L(13), 0.5], [sleep - 26, 0.3], [sleep, 0], [wake, 0], [press + 14, 0.85]],
    lidR: [[0, 0.8], [look, 1], [C(6, 'alarm_on'), 1.2], [L(8), 0.75], [L(13), 0.5], [sleep - 26, 0.3], [sleep, 0], [wake, 0.95], [press + 14, 0.85]],
    browL: [[0, 0.05], [look, -0.16], [L(3), 0.24], [C(6, 'alarm_on'), 0.4], [L(8), -0.12], [L(10), -0.2], [L(11), 0.05], [sleep, 0.12], [wake, -0.1], [L(16), 0.3]],
    browR: [[0, 0.05], [look, 0.12], [L(3), 0.24], [C(6, 'alarm_on'), 0.4], [L(8), -0.12], [L(10), -0.2], [L(11), 0.05], [sleep, 0.12], [wake, 0.35], [L(16), 0.3]],
    browY: [[0, 0], [look, 0.05], [C(6, 'alarm_on'), 0.13], [L(8), 0], [sleep, -0.03], [wake, 0.06], [L(16), 0.08]],
    eyeX: [[0, 0.3], [look, 0], [L(3), 0.8], [L(8), -0.3], [L(9), 0], [L(10), 0.8], [L(11), 0.2], [L(12), 0], [press - 20, 0.9]],
    eyeY: [[0, -0.2], [look, 0], [L(8), 0.2], [L(10), -0.5], [horn - 14, 0.8], [L(12), 0], [L(13), -0.2], [press - 20, -0.5], [L(16), 0.1]],
    reachT: [[0, 0], [pull - 26, 1], [pull + 46, 0], [press - 30, 0]],
    reachH: [[0, 0], [horn - 26, 1], [horn + 48, 0]],
    reachB: [[0, 0], [press - 22, 1], [press + 34, 0]],
    grip: [[0, 0.35], [pull - 22, 0], [pull - 4, 1], [pull + 44, 0.3], [horn - 24, 0], [horn - 4, 1], [horn + 46, 0.3], [press - 20, 0.75], [press + 34, 0.35]],
    mood: [[0, 0.35], [C(3, 'clock'), 1], [L(4), 0.6], [C(6, 'alarm_on'), 1], [L(8), 0.5], [C(10, 'sign'), -0.8], [L(11), 0.2], [C(11, 'sign'), -0.8], [L(12), 0.7], [L(13), 0.3], [C(14, 'alarm_on'), 1], [press + 10, -0.4], [L(16) + 40, 0.5]],
  } satisfies Record<string, Key[]>;
  const throttleKeys: Key[] = [[0, 0], [pull, 1]];
  const hornKeys: Key[] = [[0, 0], [horn, 1], [horn + 36, 0]];
  const buttonKeys: Key[] = [[0, 0], [press, 1], [press + 16, 0]];
  const gaugeKeys: Key[] = [[0, -12], [C(13, 'gauge') - 6, -40]];

  // -- distance: integrate speed once for every frame, then only look it up
  const speedAt = (f: number) => {
    let v = 11;
    for (const [a, b] of brakes) v *= f < a ? 1 : f < b ? lerp(1, 0.12, smooth((f - a) / 70)) : lerp(0.12, 1, smooth((f - b) / 90));
    return v;
  };
  const N = t.frames + 200, dist = new Float64Array(N);
  for (let f = 1; f < N; f++) dist[f] = dist[f - 1] + speedAt(f) / FPS;
  const distAt = (f: number) => dist[clamp(Math.round(f), 0, N - 1)];

  // -- automatic blinks every 90-150 frames, moved onto word gaps where the mouth is shut
  const rnd = mulberry32(12), blinks: number[] = [];
  for (let f = 60; f < t.frames; f = blinks.at(-1)! + 90 + Math.floor(rnd() * 48)) {
    let b = f; for (let d = 0; d < 12; d++) if (!t.words.some((w) => (f + d) / FPS >= w.start && (f + d) / FPS < w.end)) { b = f + d; break; }
    blinks.push(b);
  }
  const blinkAt = (f: number) => {
    let k = 1;
    for (const b of blinks) { const d = f - b; if (d >= 0 && d < 6) k = Math.min(k, [0.5, 0.08, 0.05, 0.05, 0.4, 0.8][d]); }
    const d = f - slowBlink;                         // the joke on "blinks."
    if (d >= 0 && d < 26) k = Math.min(k, 1 - Math.sin((d / 26) * Math.PI) * 1.05);
    return clamp(k);
  };

  function pose(f: number): Pose {
    const k = blinkAt(f), T = track(f, K.reachT), H = track(f, K.reachH), B = track(f, K.reachB);
    const lever = leverAt(f), h: { x: number; y: number } = { x: HOLD.rest[0], y: HOLD.rest[1] };
    const pullTo = (p: { x: number; y: number }, w: number) => { h.x = lerp(h.x, p.x, w); h.y = lerp(h.y, p.y, w); };
    pullTo(lever, T);
    pullTo({ x: HOLD.horn[0], y: HOLD.horn[1] - 0.12 * track(f, hornKeys, 14) }, H);
    pullTo({ x: HOLD.button[0], y: HOLD.button[1] + 0.07 - 0.07 * track(f, buttonKeys, 14) }, B);
    const asleep = smooth((f - sleep) / 20) * (1 - smooth((f - wake) / 14));
    const speak = clamp(mouthAt(t, f, 'hero').h * 3);
    const smirk = smooth((f - (L(16) + 60)) / 10) + smooth((f - (pull + 34)) / 8) * (1 - smooth((f - L(11)) / 8));
    return {
      turn: track(f, K.turn), lean: track(f, K.lean, 30), nod: track(f, K.nod, 30),
      breath: Math.sin(f * (2 * Math.PI) / (asleep > 0.5 ? 120 : 84)), sway: Math.sin(f * 0.071) * 0.012 + Math.sin(f * 0.61) * 0.002,
      lidL: clamp(track(f, K.lidL, 16), 0, 1.25) * k, lidR: clamp(track(f, K.lidR, 16), 0, 1.25) * k,
      // eyes lead the head by 4 frames
      eyeX: track(f + 4, K.eyeX, 12), eyeY: track(f + 4, K.eyeY, 12),
      browL: track(f + 2, K.browL, 18), browR: track(f, K.browR, 18), browY: track(f, K.browY, 18) + speak * 0.02,
      mouth: mixMouth(mixMouth(mouthAt(t, f, 'hero'), MOUTHS.REST, asleep), MOUTHS.SMIRK, smirk * 0.8), hand: h, grip: clamp(track(f, K.grip, 14)), headBob: speak * 0.03 * R,
    };
  }
  function leverAt(f: number) { // lever pivots under the desk; the hand follows the real knob
    const a = lerp(0.35, -0.3, track(f, throttleKeys, 26));
    return { x: HOLD.throttle[0] + Math.sin(a) * 0.3, y: HOLD.throttle[1] - 0.3 + Math.cos(a) * 0.3, angle: a };
  }
  function clock(f: number): ClockState {
    const ring = within(f, alarms) ? 1 : 0;
    const d = mod(f + 37, 131);
    return { mood: track(f, K.mood, 18), ring, hop: ring * Math.abs(Math.sin(f * 0.8)) + 0.12 * Math.abs(Math.sin(f * 0.055)), blink: d < 5 ? 0.1 : 1, mouth: mouthAt(t, f, 'clock') };
  }
  function world(f: number): World {
    const on = within(f, lights), alarm = within(f, alarms), br = within(f, brakes);
    const flashFrom = lights.find(([a, b]) => f >= a && f < b)?.[0] ?? 0;
    let s = signs[0]?.f <= f ? signs[0] : { f: -99, text: 'DEAD?' };
    for (const x of signs) if (f >= x.f) s = x;
    const age = f - s.f, line = t.words.findLast((w) => toFrame(w.start) <= f)?.line ?? 1;
    return {
      frame: f, line, speed: speedAt(f), dist: distAt(f), throttle: leverAt(f).angle, horn: track(f, hornKeys, 14), button: track(f, buttonKeys, 14),
      light: on ? 1 : 0, flash: on ? 0.5 + 0.5 * Math.cos((f - flashFrom) * (2 * Math.PI) / 16) : 0, alarm: alarm ? 1 : 0, brake: br ? 1 : 0,
      gauge: track(f, gaugeKeys, 34) + Math.sin(f * 0.4) * 0.5, sign: s.text,
      signSwing: 0.45 * Math.exp(-age / 16) * Math.cos(age * 0.42) + 0.03 * Math.sin(f * 0.09),
      awake: Math.max(0, f - toFrame(t.words.find((x) => x.line === 14 && x.text === 'wakes')?.start ?? Infinity)),
      endCard: smooth((f - C(16, 'end_card')) / 14), shake: 0.004 + (br ? 0.012 : 0) + (alarm ? 0.004 : 0),
    };
  }
  return { timing: t, pose, clock, world, speedAt, distAt, leverAt, blinks, brakes, alarms, lights, line: L, cue: C };
}
export type Story = ReturnType<typeof makeStory>;
