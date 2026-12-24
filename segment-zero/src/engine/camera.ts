// Shots. Every cut sits on the first frame of a word. Inside a shot the camera always drifts.
import * as THREE from 'three';
import { lerp, smooth } from './math.ts';
import { toFrame } from './timing.ts';
import type { Story } from './story.ts';

type V3 = [number, number, number];
export interface Shot { name: string; from: number; to: number; interior: boolean; pos: [V3, V3]; look: [V3, V3]; fov: [number, number]; /** Frame where the camera opens or closes the view. Without it the camera glides the whole shot. */ go?: number }
const MOVE = 30; // frames for that move: long enough to be smooth, short enough that nobody stays half in the picture
export function makeShots(story: Story): Shot[] {
  const t = story.timing, w = (line: number, text?: string) => toFrame(t.words.find((x) => x.line === line && (!text || x.text === text))!.start);
  const s = (at: number, name: string, interior: boolean, pos: [V3, V3], look: [V3, V3], fov: [number, number] = [34, 34], go?: number) => ({ at, name, interior, pos, look, fov, go });
  const F: [number, number] = [34, 34];
  const list = [
    s(0,      'hook: clock holds DEAD?',  true,  [[0.35, 1.45, 5.62], [0.12, 1.4, 5.85]], [[0.14, 1.18, 0], [0.12, 1.14, 0]]),
    s(w(2),   'hero stares at us',        true,  [[-0.05, 1.5, 3.7], [-0.32, 1.45, 2.9]], [[-0.3, 1.22, 0], [-0.4, 1.22, 0]]),
    s(w(3),   'clock is offended',        true,  [[0.35, 1.25, 3.0], [0.55, 1.3, 2.6]], [[0.62, 1.14, 0], [0.68, 1.14, 0]]),
    s(w(4),   'reveal: whole train',      false, [[5.2, 0.8, 12], [7.6, 2.8, 18]], [[1.4, 1.2, 0], [2.6, 1.3, 0]]),
    s(w(5),   'light flashes',            true,  [[0.2, 1.5, 5.6], [0.82, 1.35, 3.3]], [[0.13, 1.14, 0], [0.68, 1.08, 0]], F, w(5, 'a')),
    s(w(6),   'clock screams at hero',    true,  [[0.86, 1.3, 3.2], [0.1, 1.4, 5.75]], [[0.7, 1.12, 0], [0.13, 1.14, 0]], F, w(6, 'screaming')),
    s(w(7),   'brakes: sparks',           false, [[8.6, -0.35, 4.2], [7.4, -0.1, 5.2]], [[4.6, -0.05, 0.4], [3.6, 0.2, 0.4]]),
    s(w(8),   'lonely night travel',      false, [[-9.5, 2.6, 13.5], [-2.5, 3.2, 17.5]], [[-0.6, 1.6, 0], [1.2, 1.6, 0]], [36, 34]),
    s(w(9),   'hero alone',               true,  [[-1.0, 1.35, 3.6], [-0.1, 1.45, 5.7]], [[-0.36, 1.15, 0], [0.13, 1.14, 0]], F, w(9, 'he')),
    s(w(10),  'throttle',                 true,  [[0.0, 1.3, 3.5], [0.3, 1.4, 5.7]], [[-0.24, 1.08, 0], [0.13, 1.14, 0]], F, w(10, 'The')),
    s(w(11),  'horn',                     true,  [[-0.45, 0.95, 3.7], [0.05, 1.25, 5.7]], [[-0.27, 1.28, 0], [0.13, 1.16, 0]], F, w(11, 'The')),
    s(w(12),  'slow blink',               true,  [[-0.42, 1.42, 2.9], [0.0, 1.42, 5.6]], [[-0.42, 1.25, 0], [0.13, 1.15, 0]], F, w(12, 'The')),
    s(w(13),  'minus forty',              true,  [[0.7, 1.95, 1.75], [0.84, 1.98, 1.4]], [[0.88, 2.0, -0.02], [0.9, 2.0, -0.02]], [32, 32]),
    s(w(13, 'his'), 'eyes close',         true,  [[-0.15, 1.5, 3.8], [-0.38, 1.45, 2.8]], [[-0.36, 1.2, 0], [-0.42, 1.24, 0]]),
    s(w(14),  'light and alarm',          true,  [[0.95, 1.25, 3.4], [0.2, 1.35, 5.75]], [[0.6, 1.1, 0], [0.13, 1.14, 0]], F, w(14, 'Alarm.')),
    s(w(14, 'And'), 'mountain wakes',     false, [[15.6, 0.6, 7.0], [14.4, 0.8, 7.6]], [[2.6, 3.0, -1.4], [2.0, 3.3, -1.4]]),
    s(w(15),  'one eye, one button',      true,  [[-0.35, 1.42, 2.8], [0.2, 1.35, 5.75]], [[-0.38, 1.22, 0], [0.13, 1.12, 0]], F, w(15, 'and')),
    s(w(16),  'late',                     true,  [[0.05, 1.4, 5.7], [0.2, 1.45, 6.0]], [[0.13, 1.14, 0], [0.13, 1.14, 0]]),
    s(w(16, 'Comment'), 'end card',       false, [[12.8, 1.0, 6.6], [14.8, 2.2, 9.4]], [[3.6, 1.5, 0], [3.0, 1.9, 0]]),
  ];
  return list.map(({ at, ...x }, i) => ({ ...x, from: at, to: list[i + 1]?.at ?? t.frames }));
}

export function shotAt(shots: Shot[], f: number) { return shots.findLast((s) => f >= s.from) ?? shots[0]; }
export function applyCamera(cam: THREE.PerspectiveCamera, shots: Shot[], f: number, shake: number) {
  const s = shotAt(shots, f), raw = (f - s.from) / Math.max(1, s.to - s.from);
  // eases in and out but never fully stops
  const k = s.go === undefined ? lerp(raw, smooth(raw), 0.65) : 0.08 * raw + 0.92 * smooth(Math.min(1, Math.max(0, (f - s.go) / MOVE)));
  const mix = ([a, b]: [V3, V3]) => new THREE.Vector3(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k));
  cam.position.copy(mix(s.pos)); cam.position.y += Math.sin(f * 0.83) * shake * 0.35; cam.position.x += Math.sin(f * 0.057) * 0.012;
  cam.fov = lerp(s.fov[0], s.fov[1], k); const at = mix(s.look); cam.lookAt(at); cam.userData.focus = cam.position.distanceTo(at); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  return s;
}
