import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { applyCamera, makeShots, shotAt } from '../src/engine/camera.ts';
import { difference, fillView, lookOf, makeCrowd } from '../src/engine/crowd.ts';
import { makeMetals, METALS } from '../src/engine/metal.ts';
import { solveIK, threeBeat } from '../src/engine/math.ts';
import { ARM, HIP_TO_HEAD, makeStory, R, SEAT } from '../src/engine/story.ts';
import { captionChunks, mouthAt, toFrame, type Timing } from '../src/engine/timing.ts';

const t = JSON.parse(fs.readFileSync(new URL('../data/word_timing.json', import.meta.url), 'utf8')) as Timing;
const story = makeStory(t), shots = makeShots(story), frames = Array.from({ length: t.frames }, (_, i) => i);
const cameraAt = (f: number) => { const c = new THREE.PerspectiveCamera(34, 9 / 16, 0.25, 260); applyCamera(c, shots, f, 0); return c; };

test('script: 150-180 words, about 60 s, every line has a visual cue', () => {
  assert.ok(t.words.length >= 150 && t.words.length <= 180, `${t.words.length} words`);
  assert.ok(t.duration >= 57 && t.duration <= 63, `${t.duration} s`);
  for (const line of new Set(t.words.map((w) => w.line))) assert.ok(t.cues.some((c) => c.line === line), `line ${line} has no gag`);
});
test('shots: cover the film, start on a word, average < 4 s, none over 6 s', () => {
  const starts = new Set(t.words.map((w) => toFrame(w.start)));
  assert.equal(shots[0].from, 0); assert.equal(shots.at(-1)!.to, t.frames);
  for (const [i, s] of shots.entries()) { if (i) { assert.ok(starts.has(s.from), s.name); assert.equal(s.from, shots[i - 1].to); } assert.ok(s.to - s.from >= 16 && s.to - s.from <= 240, `${s.name}: ${s.to - s.from} f`); }
  assert.ok(t.frames / shots.length < 160);
});
test('camera: <= 2 degrees per frame inside a shot, moving in >= 75% of frames', () => {
  let moving = 0;
  for (const f of frames.slice(1)) {
    const a = cameraAt(f - 1), b = cameraAt(f); if (a.position.distanceTo(b.position) > 1e-4) moving++;
    if (shotAt(shots, f) === shotAt(shots, f - 1)) assert.ok(THREE.MathUtils.radToDeg(a.quaternion.angleTo(b.quaternion)) <= 2, `frame ${f}`);
  }
  assert.ok(moving / t.frames >= 0.75, `${moving / t.frames}`);
});
test('framing: no face or sign is half in the picture at a cut, and never for more than 0.75 s inside a shot', () => {
  for (const s of shots.filter((x) => x.interior)) {
    let run = 0;
    for (let f = s.from; f < s.to; f++) {
      const cam = cameraAt(f), p = story.pose(f), head = SEAT.hipX - Math.sin(p.lean + p.sway) * HIP_TO_HEAD;
      const half = ([l, r, y]: number[]) => { const a = new THREE.Vector3(l, y, 0).project(cam), b = new THREE.Vector3(r, y, 0).project(cam); return Math.abs(a.y) < 1 && b.x > -1 && a.x < 1 && !(a.x >= -1 && b.x <= 1); };
      const cut = [[head - 1.12 * R, head + 1.12 * R, 1.43], [0.41, 0.87, 1.1], ...(s.name === 'minus forty' ? [] : [[0.44, 1.05, 1.55]])].some(half); // hero, clock, sign (hidden in the thermometer shot)
      run = cut ? run + 1 : 0;
      assert.ok(!(cut && (f === s.from || f === s.to - 1)), `${s.name}: cut in half at frame ${f}`); assert.ok(run <= 30, `${s.name}: ${run} frames, up to ${f}`);
    }
  }
});
test('captions: 1-3 words, no overlap, at least 5 frames on screen, all words shown', () => {
  const c = captionChunks(t);
  assert.equal(c.map((x) => x.text).join(' '), t.words.map((w) => w.text).join(' '));
  for (const [i, x] of c.entries()) { assert.ok(x.text.split(' ').length <= 3); assert.ok(x.to - x.from >= 5, `${x.text}: ${x.to - x.from}`); if (i) assert.ok(x.from >= c[i - 1].to); }
});
test('IK lands on the target, and reports targets out of reach', () => {
  for (const [x, y] of [[0.3, 0.2], [-0.4, 0.1], [0.1, -0.5], [0.05, 0.3]]) for (const bend of [1, -1]) {
    const k = solveIK(0, 0, x, y, ARM.upper, ARM.fore, bend);
    assert.ok(Math.hypot(Math.cos(k.upper) * ARM.upper + Math.cos(k.fore) * ARM.fore - x, Math.sin(k.upper) * ARM.upper + Math.sin(k.fore) * ARM.fore - y) < 1e-3);
  }
  assert.equal(solveIK(0, 0, 2, 0, ARM.upper, ARM.fore).reach, false);
});
test('the hand really reaches the lever, horn and button on their words', () => {
  for (const f of [story.cue(10, 'throttle'), story.cue(11, 'horn'), story.cue(15, 'button')]) {
    const p = story.pose(f), c = Math.cos(p.lean + p.sway), s = Math.sin(p.lean + p.sway), x = SEAT.hipX + ARM.shoulderX * c - ARM.shoulderY * s, y = SEAT.hipY + ARM.shoulderX * s + ARM.shoulderY * c;
    assert.ok(Math.hypot(p.hand.x - x, p.hand.y - y) <= ARM.upper + ARM.fore, `frame ${f}: ${Math.hypot(p.hand.x - x, p.hand.y - y).toFixed(3)} m`);
  }
});
test('KNOWN MISTAKE #2: head centre stays >= 0.35 R above the seat back on every frame', () => {
  for (const f of frames) { const p = story.pose(f), y = SEAT.hipY + (HIP_TO_HEAD + p.nod * 0.25) * Math.cos(p.lean + p.sway); assert.ok(y >= SEAT.backTopY + 0.35 * R, `frame ${f}: ${y.toFixed(3)}`); }
});
test('three-beat gesture: goes back first, overshoots about 8%, ends at 1, never jumps', () => {
  const v = Array.from({ length: 101 }, (_, i) => threeBeat(i / 100));
  assert.ok(Math.min(...v) < -0.1); assert.ok(Math.abs(Math.max(...v) - 1.08) < 0.01); assert.equal(v[100], 1);
  for (let i = 1; i < v.length; i++) assert.ok(Math.abs(v[i] - v[i - 1]) < 0.09);
});
test('nobody freezes: the hero changes at least every 12 frames', () => {
  const key = (f: number) => { const p = story.pose(f); return [p.breath * 0.012, p.sway, p.lean, p.turn, p.lidL, p.lidR]; };
  for (let f = 12; f < t.frames; f++) assert.ok(key(f).some((v, i) => Math.abs(v - key(f - 12)[i]) > 1e-4), `frame ${f}`);
});
test('blinks: every 90-150 frames', () => { story.blinks.slice(1).forEach((b, i) => { const d = b - story.blinks[i]; assert.ok(d >= 90 && d <= 150, `${d}`); }); });
test('frame-pure: frame N is identical in any order', () => {
  const again = makeStory(t);
  for (const f of [2000, 3, 900, 1500, 0]) assert.deepEqual([again.pose(f), again.clock(f), again.world(f)], [story.pose(f), story.clock(f), story.world(f)]);
});
test('lip sync: only the speaker moves its mouth, and it closes between words', () => {
  const gap = t.words.findIndex((w, i) => i > 0 && w.start - t.words[i - 1].end > 0.2), f = toFrame((t.words[gap].start + t.words[gap - 1].end) / 2);
  assert.equal(mouthAt(t, f, 'clock').h, 0); assert.ok(frames.some((x) => mouthAt(t, x, 'clock').h > 0.2)); assert.ok(frames.every((x) => mouthAt(t, x, 'hero').h === 0));
});

test('1000 people in one scene: no two share a look, and people who stand together differ in 4 or more loud traits', () => {
  const { neighbours } = fillView(1000, { z: 44, from: 6.6, gap: 0.62, halfTan: 0.179, step: 0.66 }), crowd = makeCrowd(1000, 7, neighbours);
  assert.equal(new Set(crowd.map(lookOf)).size, 1000);
  crowd.forEach((p, i) => neighbours(i).forEach((k) => assert.ok(difference(p, crowd[k]) >= 4, `${i} looks like ${k}`)));
  assert.equal(new Set(crowd.map((p) => p.phase.toFixed(4))).size > 980, true, 'people move in step');
  assert.deepEqual(makeCrowd(20, 7), makeCrowd(20, 7));
});

test('every metal is full metal with a reflection, and highlights stay at 0.15-0.45 roughness', () => {
  const { metal } = makeMetals(new THREE.Texture());
  for (const n of Object.keys(METALS) as (keyof typeof METALS)[]) { const m = metal(n); assert.equal(m.metalness, 1); assert.ok(m.envMap, n); assert.ok(m.roughness >= 0.15 && m.roughness <= 0.45, n); }
});

test('no watermark: the page draws only the picture and the caption', () => {
  const page = fs.readFileSync(new URL('../src/Short.tsx', import.meta.url), 'utf8');
  assert.equal((page.match(/<(canvas|Caption|div|img|Img|span|p)\b/g) ?? []).join(' '), '<canvas <Caption');
});
