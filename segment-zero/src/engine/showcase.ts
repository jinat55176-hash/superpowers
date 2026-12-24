// Two test pictures. "metal": every metal and every surface side by side. "crowd": 1000 people, no twins.
import * as THREE from 'three';
import { fillView, makeCrowd, makeCrowdMesh } from './crowd.ts';
import { createFinish } from './finish.ts';
import { makeMetals, makeReflections } from './metal.ts';
import { glowTexture, paint } from './paint.ts';
import { INK, PRESETS, type PresetName } from './presets.ts';
import { makeStory } from './story.ts';
import { curtain, surface } from './surface.ts';
import type { Timing } from './timing.ts';
import { makeWorld } from './world.ts';

export type ShowKind = 'metal' | 'crowd';
export function createShowcase(el: HTMLCanvasElement, o: { width: number; height: number; preset: PresetName; timing: Timing; kind: ShowKind }) {
  const P = PRESETS[o.preset], gl = new THREE.WebGLRenderer({ canvas: el, antialias: false, preserveDrawingBuffer: true });
  gl.setPixelRatio(1); gl.setSize(o.width, o.height, false); gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
  const env = makeReflections(gl, P), cam = new THREE.PerspectiveCamera(34, o.width / o.height, 0.25, 260), finish = createFinish(gl, o.width, o.height);
  const draw = o.kind === 'crowd' ? crowd() : metals();

  function crowd() {
    const story = makeStory(o.timing), { scene, update, groundY } = makeWorld(P, story, env), camZ = 44;
    scene.add(new THREE.HemisphereLight(P.hemiSky, P.hemiGround, P.hemi * 1.9)); const sun = new THREE.DirectionalLight(P.sun, P.sunPower * 1.35); sun.position.set(-6, 10, 22); const warm = new THREE.DirectionalLight(P.lamp, 1.3); warm.position.set(9, 4, 20); scene.add(sun, warm);
    const { spots, neighbours } = fillView(1000, { z: camZ, from: 6.6, gap: 0.62, halfTan: Math.tan(THREE.MathUtils.degToRad(17)) * (o.width / o.height) * 1.04, step: 0.66 });
    const c = makeCrowdMesh(makeCrowd(1000, 7, neighbours), spots.map((s) => ({ x: s.x + 1.2, z: s.z })), groundY); scene.add(c.root);
    return (f: number) => { const w = { ...story.world(400 + f), line: 4 }; update(400 + f, w, story.clock(400 + f), false, o.height / 0.61); c.update(f); cam.position.set(1.2, 5.2, camZ); cam.lookAt(1.2, 0.2, 22); finish.draw(scene, cam, P.exposure, 22); };
  }

  function metals() {
    const scene = new THREE.Scene(), { metal, slide } = makeMetals(env); scene.background = new THREE.Color('#1A1218');
    const std = (m: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...m });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene) => { const k = new THREE.Mesh(g, m); k.position.set(x, y, z); k.castShadow = k.receiveShadow = true; parent.add(k); return k; };
    const lathe = (pts: [number, number][]) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(...p))).getPoints(90), 72);
    const gold = metal('gold'), silver = metal('silver'), copper = metal('copper'), pewter = metal('pewter'), steel = metal('steel'), brass = metal('brass');
    // room: stone wall with an arch, round stained glass, curtains, tiled floor
    const stone = std({ ...surface('stone', '#7E6C78', 5, { parts: 8 }), roughness: 0.92 }), stone2 = std({ ...surface('stone', '#8E7C80', 8, { parts: 4 }), roughness: 0.9 });
    add(new THREE.PlaneGeometry(9, 9), stone, 0, 3, -3.4); const floor = add(new THREE.PlaneGeometry(9, 9), std({ ...surface('stone', '#5C5468', 11, { parts: 6 }), roughness: 0.4 }), 0, 0, 0); floor.rotation.x = -Math.PI / 2;
    for (const x of [-1.75, 1.75]) { add(new THREE.CylinderGeometry(0.27, 0.3, 4.4, 28), stone2, x, 2.2, -2.7); add(lathe([[0.3, 0], [0.42, 0.06], [0.4, 0.16], [0.3, 0.24]]), stone2, x, 0, -2.7); add(lathe([[0.27, 0], [0.4, 0.14], [0.46, 0.2], [0.46, 0.3]]), stone2, x, 3.6, -2.7); }
    const glass = paint(1024, 1024, (g) => { g.fillStyle = '#1b1218'; g.fillRect(0, 0, 1024, 1024); g.translate(512, 512); const cs = ['#3E78C8', '#E2A234', '#C24338', '#4FA08C', '#F2D27A', '#6C55B0']; for (const [r0, r1, n] of [[330, 490, 16], [170, 315, 12], [60, 156, 8]]) for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832 - 0.04, q = g.createRadialGradient(0, 0, r0, 0, 0, r1); q.addColorStop(0, '#fff3cf'); q.addColorStop(0.45, cs[(i * 5 + n) % 6]); q.addColorStop(1, cs[(i * 5 + n) % 6]); g.fillStyle = q; g.beginPath(); g.arc(0, 0, r1, a, b); g.arc(0, 0, r0, b, a, true); g.fill(); } g.fillStyle = '#F6D37A'; g.beginPath(); g.arc(0, 0, 46, 0, 7); g.fill(); });
    add(new THREE.CircleGeometry(0.72, 64), new THREE.MeshBasicMaterial({ map: glass, color: '#C9C2D0' }), 0, 3.35, -3.3); add(new THREE.TorusGeometry(0.76, 0.07, 14, 72), stone2, 0, 3.35, -3.28); add(new THREE.TorusGeometry(0.69, 0.018, 10, 72), brass, 0, 3.35, -3.24);
    const cloth = std({ ...surface('cloth', '#94232E', 6, { parts: 5, repeat: [1, 2] }), side: THREE.DoubleSide });
    for (const x of [-0.82, 0.82]) { add(curtain(0.72, 2.2, 5, 0.1), cloth, x, 0.2, -2.95); add(new THREE.BoxGeometry(0.76, 0.07, 0.16), gold, x, 0.98, -2.94); } add(curtain(2.5, 0.42, 15, 0.05), cloth, 0, 2.12, -2.85); add(new THREE.BoxGeometry(2.52, 0.05, 0.14), gold, 0, 2.12, -2.85); add(new THREE.CylinderGeometry(0.035, 0.035, 2.8, 20).rotateZ(Math.PI / 2), gold, 0, 2.55, -2.82);
    const carpet = add(new THREE.PlaneGeometry(1.7, 6), std({ ...surface('cloth', '#2C3E74', 9, { parts: 4, repeat: [1, 3] }) }), 0, 0.006, 0); carpet.rotation.x = -Math.PI / 2;
    // candles
    const glow = glowTexture(), flames: THREE.Sprite[] = [], lights: THREE.PointLight[] = [];
    for (const x of [-1.3, 1.3]) { add(lathe([[0.17, 0], [0.05, 0.07], [0.035, 0.5], [0.06, 0.62], [0.035, 0.74], [0.04, 1.2], [0.13, 1.28]]), brass, x, 0, -1.7); add(new THREE.CylinderGeometry(0.045, 0.05, 0.22, 18), std({ color: '#F4E4C2' }), x, 1.39, -1.7); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#FFB24A', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); s.position.set(x, 1.58, -1.66); scene.add(s); flames.push(s); add(new THREE.SphereGeometry(0.03, 12, 10).scale(1, 2, 1), new THREE.MeshBasicMaterial({ color: '#FFF0C0' }), x, 1.57, -1.7); const l = new THREE.PointLight('#FF9E48', 5, 6, 2); l.position.set(x, 1.7, -1.5); scene.add(l); lights.push(l); }
    // table
    const top = std({ ...surface('wood', '#6A4030', 21, { parts: 4 }), roughness: 0.38 }); add(new THREE.BoxGeometry(2.1, 0.1, 0.95), top, 0, 0.62, 0); for (const x of [-0.92, 0.92]) add(new THREE.BoxGeometry(0.13, 0.62, 0.7), top, x, 0.31, 0);
    // pewter urn with a gold crown, then one object for each metal
    const urn = new THREE.Group(); urn.position.set(0.24, 0.67, -0.16); scene.add(urn); add(lathe([[0.001, 0], [0.24, 0], [0.26, 0.04], [0.17, 0.1], [0.34, 0.26], [0.4, 0.5], [0.33, 0.74], [0.21, 0.84], [0.24, 0.89]]), pewter, 0, 0, 0, urn); add(lathe([[0.25, 0], [0.2, 0.07], [0.08, 0.12], [0.03, 0.15], [0.07, 0.2], [0.001, 0.27]]), pewter, 0, 0.88, 0, urn);
    for (const y of [0.27, 0.72]) add(new THREE.TorusGeometry(y < 0.5 ? 0.352 : 0.347, 0.016, 12, 72).rotateX(Math.PI / 2), gold, 0, y, 0, urn);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832; add(new THREE.SphereGeometry(0.026, 18, 12), gold, Math.sin(a) * 0.402, 0.5, Math.cos(a) * 0.402, urn); }
    const crown = new THREE.Group(); crown.position.set(-0.52, 0.67, 0.12); crown.rotation.set(0.1, 0.3, 0); scene.add(crown); add(new THREE.CylinderGeometry(0.235, 0.215, 0.13, 72, 1, true), metal('gold', { side: THREE.DoubleSide }), 0, 0.09, 0, crown); for (const y of [0.025, 0.155]) add(new THREE.TorusGeometry(y < 0.1 ? 0.217 : 0.236, 0.017, 14, 72).rotateX(Math.PI / 2), gold, 0, y, 0, crown);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832, k = new THREE.Group(); k.rotation.y = a; crown.add(k); const spike = add(new THREE.ConeGeometry(0.062, 0.2, 4), gold, 0, 0.25, 0.236, k); spike.scale.z = 0.35; add(new THREE.SphereGeometry(0.027, 18, 12), gold, 0, 0.365, 0.236, k); add(new THREE.SphereGeometry(0.026, 18, 12).scale(1, 1, 0.6), new THREE.MeshPhysicalMaterial({ color: i % 2 ? '#B3202C' : '#2C5FC0', roughness: 0.08, envMap: env, envMapIntensity: 1.2, clearcoat: 1 }), 0, 0.09, 0.232, k); }
    add(new THREE.SphereGeometry(0.125, 48, 32), copper, -0.13, 0.795, 0.33); add(new THREE.TorusGeometry(0.126, 0.012, 10, 60).rotateX(1.35), gold, -0.13, 0.795, 0.33);
    const frog = new THREE.Group(); frog.position.set(0.62, 0.67, 0.3); frog.rotation.y = -0.45; scene.add(frog); add(new THREE.SphereGeometry(0.13, 40, 28).scale(1, 0.9, 1.05), silver, 0, 0.13, 0, frog); add(new THREE.SphereGeometry(0.115, 40, 28).scale(1.15, 0.72, 0.95), silver, 0, 0.225, 0.05, frog);
    for (const s of [-1, 1]) { add(new THREE.SphereGeometry(0.043, 24, 16), silver, s * 0.075, 0.3, 0.06, frog); add(new THREE.SphereGeometry(0.02, 16, 12), std({ color: INK, roughness: 0.2 }), s * 0.08, 0.305, 0.096, frog); add(new THREE.SphereGeometry(0.075, 24, 16).scale(0.75, 0.8, 1.25), silver, s * 0.13, 0.06, -0.01, frog); add(new THREE.CapsuleGeometry(0.022, 0.11, 6, 14), silver, s * 0.085, 0.07, 0.12, frog); add(new THREE.SphereGeometry(0.036, 18, 12).scale(1.2, 0.4, 1.5), silver, s * 0.09, 0.012, 0.15, frog); }
    const lip = add(new THREE.TorusGeometry(0.095, 0.008, 8, 40, 2.3), std({ color: INK }), 0, 0.235, 0.075, frog); lip.rotation.set(1.75, 0, Math.PI + 0.42);
    const gear = new THREE.Shape(); for (let i = 0; i <= 64; i++) { const a = (i / 64) * 6.2832, q = i % 4 < 2 ? 0.15 : 0.12; gear.lineTo(Math.cos(a) * q, Math.sin(a) * q); } const hole = new THREE.Path(); hole.absarc(0, 0, 0.05, 0, 6.2832); gear.holes.push(hole); const wheel = add(new THREE.ExtrudeGeometry(gear, { depth: 0.035, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3 }), steel, 0.24, 0.835, 0.36); wheel.rotation.set(-0.42, 0.34, 0);
    for (const r of [0.066, 0.082, 0.098]) add(new THREE.TorusGeometry(r, 0.008, 12, 56), steel, 0, 0, 0.045, wheel); // flat metal looks dead: give it ridges that catch light
    scene.add(new THREE.HemisphereLight('#8C93C8', '#4A2C24', 1.15)); const key = new THREE.SpotLight('#FFE0B0', 60, 12, 0.6, 0.6, 2); key.position.set(-1.7, 3.8, 3.4); key.target.position.set(0, 0.7, -0.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.012; const violet = new THREE.DirectionalLight('#8D86E8', 0.9); violet.position.set(4, 4, 2); scene.add(key, key.target, violet);
    return (f: number) => { slide(f); wheel.rotation.z = f * 0.02; flames.forEach((s, i) => { const k = 1 + 0.08 * Math.sin(f * 0.7 + i * 2) + 0.05 * Math.sin(f * 1.9 + i); s.scale.setScalar(0.62 * k); lights[i].intensity = 5 * k; }); cam.position.set(0.04 + Math.sin(f * 0.02) * 0.3, 1.75, 5.75); cam.lookAt(0.04, 1.42, 0); finish.draw(scene, cam, 1.12, 5.0); };
  }
  return { render: draw, dispose: () => { finish.dispose(); gl.dispose(); } };
}
