import * as THREE from 'three';
import { applyCamera, makeShots } from './camera.ts';
import { plate, paint } from './paint.ts';
import { PRESETS, OXBLOOD, INK, type PresetName } from './presets.ts';
import { createFinish } from './finish.ts';
import { makeReflections } from './metal.ts';
import { makeHero } from './rig.ts';
import { makeStory, SEAT, type Pose } from './story.ts';
import type { Timing } from './timing.ts';
import { makeWorld } from './world.ts';
import { lerp } from './math.ts';

export interface EngineOptions { width: number; height: number; preset: PresetName; timing: Timing }
export interface Override { turn?: number; line?: number }

export function createEngine(el: HTMLCanvasElement, o: EngineOptions) {
  const P = PRESETS[o.preset], story = makeStory(o.timing), shots = makeShots(story);
  const gl = new THREE.WebGLRenderer({ canvas: el, antialias: false, preserveDrawingBuffer: true });
  gl.setPixelRatio(1); gl.setSize(o.width, o.height, false);
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; // without this line there are no shadows at all
  const { scene, cab, update } = makeWorld(P, story, makeReflections(gl, P)), hero = makeHero(); cab.add(hero.root);
  scene.add(new THREE.HemisphereLight(P.hemiSky, P.hemiGround, P.hemi));
  const sun = new THREE.DirectionalLight(P.sun, P.sunPower); sun.position.set(-6.5, 9.4, 19); sun.target.position.set(1.2, 0.9, 0); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.015; Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -5, near: 1, far: 45 });
  const rim = new THREE.DirectionalLight(P.rim, P.rimPower); rim.position.set(6, 6, -8); scene.add(sun, sun.target, rim, rim.target);

  const cam = new THREE.PerspectiveCamera(34, o.width / o.height, 0.25, 260); scene.add(cam);
  const card = new THREE.Group(); cam.add(card);
  const cardMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.46), new THREE.MeshBasicMaterial({ map: plate([{ text: 'COMMENT', size: 170, color: OXBLOOD }, { text: 'ALIVE', size: 250, color: INK }], 1100, 496, '#C9B596'), fog: false })); card.add(cardMesh);
  const chain = paint(16, 256, (g) => { g.strokeStyle = '#C9A25C'; g.lineWidth = 4; for (let y = 6; y < 256; y += 20) { g.beginPath(); g.ellipse(8, y, 4, 9, 0, 0, 7); g.stroke(); } });
  for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.8), new THREE.MeshBasicMaterial({ map: chain, transparent: true, fog: false })); c.position.set(s * 0.4, 0.62, -0.01); card.add(c); }

  const finish = createFinish(gl, o.width, o.height);

  function render(f: number, over: Override = {}) {
    const w = story.world(f), test = over.turn !== undefined;
    let p: Pose = story.pose(f), lag: Pose = story.pose(Math.max(0, f - 4));
    if (test) p = lag = { ...p, turn: over.turn! };
    const shot = applyCamera(cam, shots, f, w.shake);
    if (test) { cam.position.set(SEAT.hipX, 1.45, 2.2); cam.lookAt(SEAT.hipX, 1.42, 0); cam.updateMatrixWorld(true); }
    const interior = test || shot.interior;
    update(f, w, story.clock(f), interior, o.height / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))));
    hero.root.rotation.y = Math.atan2(cam.position.x - SEAT.hipX, cam.position.z) * (interior ? 0.85 : 0); // cards face the camera
    hero.update(p, lag, SEAT);
    card.visible = w.endCard > 0; card.position.set(0, lerp(1.9, 0.56, w.endCard) + 0.03 * Math.sin(f * 0.12), -3.3); card.rotation.z = 0.05 * Math.sin(f * 0.11) * w.endCard;
    finish.draw(scene, cam, P.exposure, test ? 2.2 : w.line === 14 && !interior ? 34 : cam.userData.focus);
  }
  return { render, dispose: () => { finish.dispose(); gl.dispose(); } };
}
export type Engine = ReturnType<typeof createEngine>;
