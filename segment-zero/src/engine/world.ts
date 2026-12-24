// The 3D set: locomotive with a cut-away cab, scrolling landscape, object-characters and weather.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, FPS, lerp, mod, mulberry32, smooth } from './math.ts';
import { canvas, glowTexture, inked, paint, plate, texture, weathered, type Ctx } from './paint.ts';
import { makeMetals } from './metal.ts';
import { curtain, needles, surface } from './surface.ts';
import { BRASS, INK, OXBLOOD, PORCELAIN, SIGNAL, type Preset } from './presets.ts';
import { drawMouth } from './rig.ts';
import { HOLD, SEAT, type ClockState, type Story, type World } from './story.ts';

type V3 = [number, number, number];
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.1, ...o });

export function makeWorld(P: Preset, story: Story, env: THREE.Texture) {
  const scene = new THREE.Scene(), loco = new THREE.Group(); scene.add(loco);
  scene.fog = new THREE.FogExp2(P.fog, P.fogDensity);
  const glow = glowTexture();
  const { metal, slide } = makeMetals(env), brass = metal('brass'), iron = metal('iron'), gold = metal('gold'), copper = metal('copper'), steel = metal('steel');
  const paintMat = std({ ...surface('paint', P.body, 3, { parts: 6 }), roughness: 0.55 }), wallMat = std({ ...surface('wood', P.wall, 5, { parts: 8, upright: true }), roughness: 0.7 }), floorMat = std({ ...surface('wood', '#6A4C3A', 9, { parts: 7 }), roughness: 0.42 });
  const trim = std({ color: P.trim, roughness: 0.6 }), dark = std({ color: '#241E22', roughness: 0.8 }), cap = std({ color: P.snowCap, roughness: 0.95 });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, p: V3, parent: THREE.Object3D = loco) => { const x = new THREE.Mesh(g, m); x.position.set(...p); x.castShadow = x.receiveShadow = true; parent.add(x); return x; };
  /** Detailed surfaces keep one scale (1.7 m per picture) on every box, so planks never stretch. */
  const box = (w: number, h: number, d: number, m: THREE.Material, p: V3, parent?: THREE.Object3D) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if ((m as THREE.MeshStandardMaterial).bumpMap) { const a = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < u.count; i++) { const x = a.getX(i) + p[0], y = a.getY(i) + p[1], z = a.getZ(i) + p[2]; if (Math.abs(n.getX(i)) > 0.5) u.setXY(i, z / 1.7, y / 1.7); else if (Math.abs(n.getY(i)) > 0.5) u.setXY(i, x / 1.7, z / 1.7); else u.setXY(i, x / 1.7, y / 1.7); } }
    return mesh(g, m, p, parent);
  };
  const cyl = (r: number, len: number, m: THREE.Material, p: V3, axis: 'x' | 'y' | 'z' = 'y', parent?: THREE.Object3D, seg = 28) => { const c = mesh(new THREE.CylinderGeometry(r, r, len, seg), m, p, parent); if (axis === 'x') c.rotation.z = Math.PI / 2; if (axis === 'z') c.rotation.x = Math.PI / 2; return c; };
  const pipe = (pts: V3[], r: number, m: THREE.Material, parent?: THREE.Object3D) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.12), pts.length * 10, r, 8), m, [0, 0, 0], parent);
  // The InstancedMesh gets exactly as many slots as there are positions.
  const rivetGeo = new THREE.SphereGeometry(0.014, 8, 6);
  const rivets = (at: V3[], parent: THREE.Object3D = loco, m = iron) => { const im = new THREE.InstancedMesh(rivetGeo, m, at.length), M = new THREE.Matrix4(); at.forEach((p, i) => im.setMatrixAt(i, M.makeTranslation(...p))); parent.add(im); return im; };
  const row = (x0: number, x1: number, y: number, z: number, step = 0.12) => Array.from({ length: Math.floor((x1 - x0) / step + 1e-6) + 1 }, (_, i): V3 => [x0 + i * step, y, z]);

  // ---------------------------------------------------------------- cab interior
  const cab = new THREE.Group(); loco.add(cab);
  const back = -0.85;
  /** Wall in the XY plane with one window hole. */
  const wall = (x0: number, x1: number, y0: number, y1: number, hx0: number, hx1: number, hy0: number, hy1: number, z: number, m: THREE.Material, parent: THREE.Object3D) => [
    box(hx0 - x0, y1 - y0, 0.06, m, [(x0 + hx0) / 2, (y0 + y1) / 2, z], parent), box(x1 - hx1, y1 - y0, 0.06, m, [(x1 + hx1) / 2, (y0 + y1) / 2, z], parent),
    box(hx1 - hx0, hy0 - y0, 0.06, m, [(hx0 + hx1) / 2, (y0 + hy0) / 2, z], parent), box(hx1 - hx0, y1 - hy1, 0.06, m, [(hx0 + hx1) / 2, (y1 + hy1) / 2, z], parent)];
  wall(-1.25, 1.25, 0, 2.35, -0.74, 0.34, 1.02, 1.92, back, wallMat, cab);
  for (const [w, h, x, y] of [[1.2, 0.06, -0.2, 1.02], [1.2, 0.06, -0.2, 1.92], [0.06, 0.9, -0.74, 1.47], [0.06, 0.9, 0.34, 1.47], [0.035, 0.9, -0.2, 1.47]] as const) box(w, h, 0.07, brass, [x, y, back + 0.045], cab);
  box(1.2, 0.05, 0.05, cap, [-0.2, 1.065, back - 0.05], cab);
  const frost = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.6, map: paint(512, 420, (g) => {
    const r = mulberry32(4); g.fillStyle = 'rgba(200,216,238,0.12)'; g.fillRect(0, 0, 512, 420);
    for (let i = 0; i < 700; i++) { const a = r() * 6.28, e = 0.82 + r() * 0.35, x = 256 + Math.cos(a) * 300 * e, y = 210 + Math.sin(a) * 235 * e; g.fillStyle = `rgba(225,236,250,${0.08 + r() * 0.2})`; g.beginPath(); g.arc(x, y, 4 + r() * 22, 0, 7); g.fill(); }
  }) })); frost.position.set(-0.2, 1.47, back + 0.01); cab.add(frost); frost.visible = P.flakes > 500;
  box(2.56, 0.07, 1.86, floorMat, [0, -0.035, 0.05], cab);
  const roof = box(2.62, 0.09, 1.9, paintMat, [0, 2.39, 0.05], cab); void roof;
  box(0.07, 2.35, 1.8, wallMat, [-1.25, 1.17, 0.05], cab);
  for (const [y0, y1] of [[0, 1.1], [1.95, 2.35]]) box(0.07, y1 - y0, 1.8, wallMat, [1.25, (y0 + y1) / 2, 0.05], cab);
  for (const z of [-0.82, 0.05, 0.92]) box(0.07, 0.9, 0.07, wallMat, [1.25, 1.5, z], cab);
  rivets([...row(-1.15, 1.15, 2.27, back + 0.035), ...row(-1.15, 1.15, 0.93, back + 0.035), ...row(-1.15, 1.15, 0.12, back + 0.035)], cab, brass);
  rivets(row(-1.25, 1.25, 2.39, 1.005), cab, brass);
  pipe([[-1.2, 2.18, -0.72], [0.5, 2.18, -0.72], [0.56, 2.1, -0.72], [0.56, 0.9, -0.72]], 0.028, brass, cab);
  pipe([[-1.16, 0.05, -0.7], [-1.16, 0.75, -0.7], [-0.9, 0.82, -0.7], [0.2, 0.82, -0.7]], 0.022, copper, cab);
  const valve = new THREE.Group(); valve.position.set(-1.0, 0.82, -0.62); cab.add(valve);
  mesh(new THREE.TorusGeometry(0.075, 0.013, 8, 24), std({ color: SIGNAL }), [0, 0, 0], valve); for (const a of [0, 1.05, 2.1]) { const s = box(0.145, 0.012, 0.012, brass, [0, 0, 0], valve); s.rotation.z = a; }

  const poster = mesh(new THREE.PlaneGeometry(0.4, 0.58), std({ map: plate([{ text: 'STAY', size: 120, color: OXBLOOD }, { text: 'AWAKE', size: 104, color: OXBLOOD }, { text: 'NORTH RIDGE LINE', size: 40 }], 400, 580, '#D8C4A4'), roughness: 0.95 }), [-1.0, 1.5, back + 0.04], cab); poster.rotation.z = 0.035;
  rivets([[-1.0, 1.755, back + 0.05]], cab, brass);

  // curtains with a gold fringe: cloth folds next to hard metal make both look better
  const cloth = std({ ...surface('cloth', '#8E2630', 14, { parts: 4, repeat: [1, 2] }), roughness: 0.9, side: THREE.DoubleSide });
  for (const [x, w] of [[-0.73, 0.2], [0.33, 0.2]] as const) { mesh(curtain(w, 0.96, 3, 0.022), cloth, [x, 0.99, back + 0.1], cab); box(w + 0.015, 0.03, 0.05, gold, [x, 0.99, back + 0.1], cab); box(w + 0.01, 0.028, 0.06, gold, [x, 1.32, back + 0.1], cab); }
  mesh(curtain(1.3, 0.17, 11, 0.018), cloth, [-0.2, 1.83, back + 0.13], cab); box(1.32, 0.022, 0.05, gold, [-0.2, 1.83, back + 0.13], cab); cyl(0.018, 1.42, gold, [-0.2, 2.01, back + 0.13], 'x', cab); for (const x of [-0.92, 0.52]) mesh(new THREE.SphereGeometry(0.036, 18, 12), gold, [x, 2.01, back + 0.13], cab);

  // seat: KNOWN MISTAKE #2 is guarded by SEAT.backTopY, see tests/engine.test.ts
  const leather = std({ map: weathered('#6A2F2C', 21), roughness: 0.55 });
  box(0.52, 0.12, 0.5, leather, [SEAT.hipX, SEAT.hipY - 0.1, -0.12], cab); box(0.56, SEAT.backTopY - SEAT.hipY, 0.1, leather, [SEAT.hipX - 0.04, (SEAT.backTopY + SEAT.hipY) / 2, -0.34], cab);
  box(0.6, 0.05, 0.13, brass, [SEAT.hipX - 0.04, SEAT.backTopY, -0.34], cab); cyl(0.05, 0.42, iron, [SEAT.hipX, 0.22, -0.12], 'y', cab); cyl(0.2, 0.04, iron, [SEAT.hipX, 0.02, -0.12], 'y', cab);

  // desk with throttle, reset button, beacon and dials
  const deskTop = 0.85;
  box(1.06, deskTop - 0.05, 0.66, paintMat, [0.69, (deskTop - 0.05) / 2, -0.33], cab); box(1.12, 0.05, 0.74, brass, [0.69, deskTop - 0.025, -0.32], cab);
  rivets([...row(0.22, 1.18, 0.74, 0.005), ...row(0.22, 1.18, 0.06, 0.005)], cab, brass);
  const louver = std({ color: '#2A1F22' }); for (let i = 0; i < 7; i++) { const l = box(0.42, 0.018, 0.03, louver, [0.92, 0.18 + i * 0.05, 0.01], cab); l.rotation.x = -0.5; }
  const heater = mesh(new THREE.PlaneGeometry(0.42, 0.34), new THREE.MeshBasicMaterial({ color: '#7A2E16' }), [0.92, 0.33, 0.001], cab); heater.castShadow = false;
  const quadrant = cyl(0.13, 0.05, iron, [HOLD.throttle[0], HOLD.throttle[1] - 0.3, 0.04], 'z', cab); void quadrant; box(0.12, 0.14, 0.05, iron, [HOLD.throttle[0], 0.6, 0.03], cab); box(0.05, 0.62, 0.05, iron, [HOLD.throttle[0], 0.31, 0.02], cab);
  const lever = new THREE.Group(); lever.position.set(HOLD.throttle[0], HOLD.throttle[1] - 0.3, 0.09); cab.add(lever); cyl(0.016, 0.3, brass, [0, 0.15, 0], 'y', lever); mesh(new THREE.SphereGeometry(0.045, 20, 14), std({ color: SIGNAL, roughness: 0.3 }), [0, 0.3, 0], lever);
  box(0.16, 0.05, 0.16, iron, [HOLD.button[0], deskTop + 0.025, 0.0], cab); const button = cyl(0.052, 0.07, std({ color: SIGNAL, roughness: 0.35, emissive: '#5A120E' }), [HOLD.button[0], deskTop + 0.085, 0.0], 'y', cab);
  const beacon = new THREE.Group(); beacon.position.set(1.06, deskTop, -0.05); cab.add(beacon); cyl(0.075, 0.05, brass, [0, 0.025, 0], 'y', beacon);
  const beaconMat = std({ color: '#C9502E', roughness: 0.2, emissive: '#FF9A2E', emissiveIntensity: 0 }); mesh(new THREE.SphereGeometry(0.068, 20, 12, 0, 7, 0, 1.6), beaconMat, [0, 0.05, 0], beacon);
  const halo = (color: string, size: number, p: V3, parent: THREE.Object3D) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); s.position.set(...p); parent.add(s); return s; };
  const beaconHalo = halo('#FFA63A', 1.0, [0, 0.12, 0.1], beacon);
  const beaconLight = new THREE.PointLight('#FF9A3C', 0, 4, 2); beaconLight.position.set(0.95, 1.25, 0.3); cab.add(beaconLight);

  // horn cord
  const cord = new THREE.Group(); cab.add(cord); const rope = cyl(0.007, 1, std({ color: '#B99A6A' }), [HOLD.horn[0], 2, 0.05], 'y', cord, 8), handle = cyl(0.022, 0.13, std({ color: '#8A4A36' }), [HOLD.horn[0], HOLD.horn[1], 0.05], 'x', cord);

  // hanging lamp
  const lamp = new THREE.Group(); lamp.position.set(0.32, 2.34, 0.42); cab.add(lamp); cyl(0.008, 0.16, iron, [0, -0.08, 0], 'y', lamp, 8);
  const shade = mesh(new THREE.ConeGeometry(0.15, 0.11, 24, 1, true), std({ color: '#3F5A4C', side: THREE.DoubleSide, roughness: 0.4 }), [0, -0.19, 0], lamp); shade.castShadow = false;
  const bulb = mesh(new THREE.SphereGeometry(0.045, 16, 12), new THREE.MeshBasicMaterial({ color: '#FFDFA0' }), [0, -0.235, 0], lamp); bulb.castShadow = false;
  const lampHalo = halo('#FFB562', 0.75, [0, -0.24, 0.05], lamp); lampHalo.material.opacity = 0.32;
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.5, 32, 1, true), new THREE.MeshBasicMaterial({ color: P.lamp, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, map: paint(8, 128, (g) => { const l = g.createLinearGradient(0, 0, 0, 128); l.addColorStop(0, '#fff'); l.addColorStop(1, '#000'); g.fillStyle = l; g.fillRect(0, 0, 8, 128); }) })); beam.position.set(0, -0.98, 0); lamp.add(beam);
  const lampLight = new THREE.SpotLight(P.lamp, P.lampPower, 7, 1.25, 0.55, 2); lampLight.position.set(0.32, 2.05, 0.75); lampLight.target.position.set(-0.05, 0.9, -0.1); lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024); lampLight.shadow.bias = -0.002; lampLight.shadow.normalBias = 0.01; lampLight.shadow.camera.near = 0.15; cab.add(lampLight, lampLight.target);
  const heaterLight = new THREE.PointLight(P.bounce, P.bouncePower, 3.5, 2); heaterLight.position.set(0.35, 0.35, 0.6); cab.add(heaterLight);

  // ---------------------------------------------------------------- object-characters
  // Alarm clock: a real 3D body, a hand-inked face
  const clock = new THREE.Group(); clock.position.set(0.64, deskTop, -0.14); cab.add(clock);
  const body = new THREE.Group(); clock.add(body); const cr = 0.2, cy = 0.27;
  cyl(cr, 0.13, std({ color: OXBLOOD, roughness: 0.35 }), [0, cy, 0], 'z', body, 40); mesh(new THREE.TorusGeometry(cr, 0.02, 14, 64), gold, [0, cy, 0.065], body);
  const bells = [-1, 1].map((s) => { const b = mesh(new THREE.SphereGeometry(0.075, 32, 18, 0, 7, 0, 1.6), gold, [s * 0.12, cy + cr * 0.86, 0], body); b.rotation.z = -s * 0.55; return b; });
  const hammer = new THREE.Group(); hammer.position.set(0, cy + cr * 0.95, 0); body.add(hammer); cyl(0.009, 0.1, iron, [0, 0.05, 0], 'y', hammer, 8); mesh(new THREE.SphereGeometry(0.024, 12, 8), iron, [0, 0.11, 0], hammer);
  for (const s of [-1, 1]) { const l = cyl(0.016, 0.12, iron, [s * 0.1, 0.055, 0], 'y', body, 10); l.rotation.z = s * 0.35; mesh(new THREE.SphereGeometry(0.03, 12, 8), iron, [s * 0.12, 0.02, 0.01], body); }
  const [fc, fg] = canvas(512, 512), faceTex = texture(fc);
  const faceMat = std({ map: faceTex, roughness: 0.8 }); const clockFace = mesh(new THREE.CircleGeometry(cr - 0.008, 48), faceMat, [0, cy, 0.0665], body); clockFace.castShadow = false;
  // sign on a stick: the running gag
  const sign = new THREE.Group(); sign.position.set(0.17, cy + 0.02, 0.04); body.add(sign); cyl(0.012, 0.42, std({ color: '#A87C4E' }), [0, 0.18, 0], 'y', sign, 8); mesh(new THREE.SphereGeometry(0.035, 14, 10), std({ color: PORCELAIN }), [0, 0.03, 0.015], sign);
  const signTex = new Map<string, THREE.Texture>(); const texFor = (s: string) => { let t = signTex.get(s); if (!t) signTex.set(s, (t = plate([{ text: s, size: 190, color: /DEAD|NO|LATE/.test(s) ? SIGNAL : INK }], 720, 280, '#EBDCBE'))); return t; };
  const boardMat = std({ map: texFor('DEAD?'), roughness: 0.9 }); box(0.6, 0.234, 0.02, std({ color: '#8A6A4A' }), [-0.06, 0.43, 0], sign); const board = mesh(new THREE.PlaneGeometry(0.6, 0.234), boardMat, [-0.06, 0.43, 0.0115], sign); board.castShadow = false;

  function drawClock(c: ClockState, f: number) {
    const g: Ctx = fg, S = 512, m = S / 2; g.lineCap = g.lineJoin = 'round';
    g.fillStyle = PORCELAIN; g.fillRect(0, 0, S, S); g.strokeStyle = INK;
    for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, b = i % 5 === 0; g.lineWidth = b ? 11 : 4; g.beginPath(); g.moveTo(m + Math.cos(a) * 236, m + Math.sin(a) * 236); g.lineTo(m + Math.cos(a) * (b ? 206 : 220), m + Math.sin(a) * (b ? 206 : 220)); g.stroke(); }
    const angry = clamp(c.mood), calm = clamp(-c.mood);
    for (const s of [-1, 1]) {
      const x = m + s * 74, y = m - 34, h = (calm > 0.5 ? 10 : 34 + 14 * c.ring) * c.blink;
      if (calm > 0.5) { g.lineWidth = 15; g.beginPath(); g.arc(x, y + 16, 30, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      else { g.fillStyle = INK; g.beginPath(); g.ellipse(x - 5, y, 25, Math.max(5, h), 0, 0, 7); g.fill(); g.fillStyle = PORCELAIN; if (h > 16) { g.beginPath(); g.arc(x - 12, y - h * 0.35, 7, 0, 7); g.fill(); } }
      g.save(); g.translate(x, y - 58 - calm * 8 + angry * 12); g.rotate(s * lerp(0.05, -0.5, angry) + (calm > 0.5 ? s * 0.2 : 0)); g.lineWidth = 21; g.beginPath(); g.moveTo(-36, 0); g.lineTo(36, 0); g.stroke(); g.restore();
    }
    // moustache = the clock hands
    const hand = (a: number, len: number, w: number) => { g.save(); g.translate(m, m + 34); g.rotate(a); g.lineWidth = w; g.beginPath(); g.moveTo(0, 0); g.lineTo(len, 0); g.stroke(); g.restore(); };
    const wob = c.ring * Math.sin(f * 1.3) * 0.25; hand(-0.18 + wob + f * 0.0004, 118, 15); hand(Math.PI + 0.24 - wob, 84, 19); g.fillStyle = BRASS; g.beginPath(); g.arc(m, m + 34, 15, 0, 7); g.fill(); g.lineWidth = 6; g.stroke();
    drawMouth(g, m, m + 118, 150, { ...c.mouth, w: c.mouth.w * 0.9, h: c.mouth.h * (0.9 + 0.7 * c.ring), curl: calm * 1.4 - angry * 1.2 }, 11);
    faceTex.needsUpdate = true;
  }

  // Thermometer gauge: deadpan
  const gauge = new THREE.Group(); gauge.position.set(0.9, 1.99, back + 0.06); cab.add(gauge); cyl(0.17, 0.05, iron, [0, 0, 0], 'z', gauge, 40); mesh(new THREE.TorusGeometry(0.17, 0.016, 10, 44), brass, [0, 0, 0.025], gauge);
  const dial = mesh(new THREE.CircleGeometry(0.162, 44), std({ map: paint(512, 512, (g) => {
    g.fillStyle = '#EBDCBE'; g.fillRect(0, 0, 512, 512); g.strokeStyle = g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let v = -40; v <= 40; v += 5) { const a = Math.PI * (0.8 + ((v + 40) / 80) * 1.4), big = v % 20 === 0; g.lineWidth = big ? 12 : 5; g.beginPath(); g.moveTo(256 + Math.cos(a) * 236, 256 + Math.sin(a) * 236); g.lineTo(256 + Math.cos(a) * (big ? 196 : 212), 256 + Math.sin(a) * (big ? 196 : 212)); g.stroke(); if (big) { g.font = '52px "Alfa Slab One"'; g.fillText(String(v), 256 + Math.cos(a) * 152, 256 + Math.sin(a) * 152); } }
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(256 + s * 46, 332, 15, 20, 0, 0, 7); g.fill(); g.lineWidth = 14; g.beginPath(); g.moveTo(256 + s * 74, 298); g.lineTo(256 + s * 20, 298); g.stroke(); }
    g.lineWidth = 12; g.beginPath(); g.moveTo(222, 392); g.lineTo(290, 392); g.stroke(); g.font = '40px "Alfa Slab One"'; g.fillText('°C', 256, 450);
  }), roughness: 0.85 }), [0, 0, 0.026], gauge); dial.castShadow = false;
  const needle = new THREE.Group(); needle.position.z = 0.032; gauge.add(needle); box(0.12, 0.012, 0.004, std({ color: SIGNAL }), [0.055, 0, 0], needle); box(0.36, 0.045, 0.09, cap, [0, 0.165, 0.01], gauge);
  const dials = [0.42, 0.66, 0.9, 1.12].map((x, i) => { const d = new THREE.Group(); d.position.set(x, 0.62, 0.008); cab.add(d); cyl(0.062, 0.02, brass, [0, 0, 0], 'z', d, 24); const p = mesh(new THREE.CircleGeometry(0.052, 24), std({ color: '#EBDCBE' }), [0, 0, 0.0115], d); p.castShadow = false; const n = box(0.045, 0.007, 0.003, iron, [0.016, 0, 0.014], d); return { n, i }; });

  // ---------------------------------------------------------------- outside of the locomotive
  const shell = new THREE.Group(); loco.add(shell);
  // In cab shots this wall is not drawn but still casts its shadow, so the window bars fall on the face.
  const shellMat = paintMat.clone(), barMat = brass.clone();
  const near = [...wall(-1.28, 1.28, -0.05, 2.35, -0.92, 0.72, 0.95, 2.02, 0.97, shellMat, shell), box(0.05, 1.07, 0.05, barMat, [-0.1, 1.48, 0.97], shell), box(1.64, 0.04, 0.05, barMat, [-0.1, 1.6, 0.97], shell)];
  const outside = new THREE.Group(); shell.add(outside);
  rivets([...row(-1.2, 1.2, 0.08, 1.005), ...row(-1.2, 1.2, 2.25, 1.005), ...row(-1.2, 1.2, 0.86, 1.005)], outside, brass);
  const letters = (text: string, w: number, h: number, p: V3) => { const m = mesh(new THREE.PlaneGeometry(w, h), std({ map: plate([{ text, size: 150, color: OXBLOOD }], Math.round((w / h) * 220), 220, '#E2CFAE'), roughness: 0.8 }), p, outside); m.castShadow = false; return m; };
  letters('NORTH RIDGE', 1.35, 0.26, [-0.1, 0.5, 1.004]);
  const hood = new THREE.Group(); shell.add(hood);
  box(5.0, 1.5, 1.5, paintMat, [3.78, 0.78, 0], hood); box(5.0, 0.12, 1.2, paintMat, [3.78, 1.58, 0], hood); box(5.04, 0.16, 1.54, trim, [3.78, 0.86, 0], hood); box(0.5, 1.25, 1.3, paintMat, [6.5, 0.64, 0], hood);
  for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) { const l = box(0.7, 0.026, 0.03, louver, [2.0 + k * 1.05, 1.08 + i * 0.045, 0.765], hood); l.rotation.x = -0.5; }
  rivets([...row(1.4, 6.2, 0.1, 0.755), ...row(1.4, 6.2, 0.72, 0.775), ...row(1.4, 6.2, 1.0, 0.755), ...row(1.4, 6.2, 1.5, 0.755)], hood, brass);
  const num = mesh(new THREE.PlaneGeometry(0.62, 0.3), std({ map: plate([{ text: '912', size: 170, color: '#EBDCBE' }], 460, 220, INK, BRASS) }), [5.75, 0.42, 0.76], hood); num.castShadow = false;
  pipe([[1.4, 1.0, 0.92], [1.4, 1.05, 0.95], [6.3, 1.05, 0.95], [6.3, 1.0, 0.92]], 0.018, brass, hood); for (let i = 0; i < 7; i++) cyl(0.014, 1.0, brass, [1.45 + i * 0.8, 0.52, 0.95], 'y', hood, 8);
  const stack = cyl(0.17, 0.34, iron, [3.3, 1.8, 0], 'y', hood); void stack; cyl(0.21, 0.06, iron, [3.3, 1.96, 0], 'y', hood);
  const fan = new THREE.Group(); fan.position.set(4.6, 1.67, 0); hood.add(fan); mesh(new THREE.TorusGeometry(0.3, 0.03, 8, 28), iron, [0, 0, 0], fan).rotation.x = Math.PI / 2; const blades = new THREE.Group(); fan.add(blades); for (let i = 0; i < 5; i++) { const b = box(0.28, 0.012, 0.09, brass, [0.14, 0, 0], new THREE.Group()); const h = b.parent!; h.rotation.y = i * 1.2566; blades.add(h); }
  const head = new THREE.Group(); head.position.set(6.3, 1.78, 0); hood.add(head); cyl(0.2, 0.3, paintMat, [0, 0, 0], 'x', head); const lens = cyl(0.165, 0.02, new THREE.MeshBasicMaterial({ color: '#FFE6B0' }), [0.16, 0, 0], 'x', head); lens.castShadow = false; const headHalo = halo('#FFC978', 1.9, [0.3, 0, 0], head); headHalo.material.opacity = 0.65 * P.headlamp;
  const headBeam = new THREE.Mesh(new THREE.ConeGeometry(1.6, 9, 32, 1, true), beam.material.clone()); (headBeam.material as THREE.MeshBasicMaterial).opacity = 0.085 * P.headlamp; headBeam.rotation.z = Math.PI / 2; headBeam.position.set(4.7, -0.25, 0); headBeam.rotation.z += 0.05; head.add(headBeam);
  const headLight = new THREE.SpotLight('#FFD08A', 60 * P.headlamp, 30, 0.35, 0.6, 1.6); headLight.position.set(6.6, 1.78, 0); headLight.target.position.set(16, -0.9, 0); hood.add(headLight, headLight.target);
  // plough
  const plough = mesh(new THREE.CylinderGeometry(0.75, 1.0, 0.7, 4, 1), iron, [6.75, -0.45, 0], hood); plough.rotation.y = Math.PI / 4;
  box(9.4, 0.18, 1.5, iron, [2.2, -0.14, 0], shell); box(9.4, 0.05, 1.96, dark, [2.2, -0.03, 0], shell);
  // snow on every horizontal ledge
  const ledge = (w: number, d: number, p: V3) => { const g = new THREE.BoxGeometry(w, 0.09, d, Math.ceil(w * 5), 1, 3), a = g.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) > 0) a.setY(i, 0.045 + 0.03 * Math.sin(a.getX(i) * 7 + p[0]) * Math.cos(a.getZ(i) * 5)); g.computeVertexNormals(); return mesh(g, cap, p, shell); };
  ledge(2.7, 1.96, [0, 2.48, 0.03]); ledge(1.7, 1.22, [2.2, 1.68, 0]); ledge(0.7, 1.22, [3.95, 1.68, 0]); ledge(1.3, 1.22, [5.6, 1.68, 0]); ledge(0.5, 1.3, [6.52, 1.3, 0]);
  const icicles = (n: number, x0: number, x1: number, y: number, z: number, seed: number) => { const r = mulberry32(seed), im = new THREE.InstancedMesh(new THREE.ConeGeometry(0.022, 1, 7), std({ color: '#C5D6EC', roughness: 0.2 }), n), o = new THREE.Object3D(); for (let i = 0; i < n; i++) { const l = 0.06 + r() * r() * 0.26; o.position.set(lerp(x0, x1, (i + r() * 0.7) / n), y - l / 2, z); o.rotation.x = Math.PI; o.scale.set(1, l, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } im.visible = P.flakes > 500; shell.add(im); };
  icicles(26, -1.25, 1.25, 2.35, 1.0, 5); icicles(40, 1.4, 6.2, 0.0 - 0.05, 0.97, 6);

  // running gear, always visible under the cut-away
  const wheelMat = iron.clone(), wheels: THREE.Group[] = [];
  for (const x of [-1.0, -0.1, 4.6, 5.5]) for (const z of [-0.62, 0.72]) {
    const w = new THREE.Group(); w.position.set(x, -0.57, z); loco.add(w); wheels.push(w); cyl(0.38, 0.1, wheelMat, [0, 0, 0], 'z', w, 36); mesh(new THREE.TorusGeometry(0.36, 0.03, 8, 36), brass, [0, 0, 0.05], w); cyl(0.08, 0.16, brass, [0, 0, 0.02], 'z', w, 16);
    for (let i = 0; i < 5; i++) { const s = new THREE.Group(); s.rotation.z = i * 1.2566; w.add(s); box(0.27, 0.05, 0.03, std({ color: OXBLOOD }), [0.2, 0, 0.055], s); }
  }
  for (const x of [-0.55, 5.05]) { box(1.7, 0.2, 0.08, iron, [x, -0.5, 0.86], loco); for (const d of [-0.45, 0.45]) cyl(0.075, 0.08, brass, [x + d, -0.52, 0.92], 'z', loco); }
  // wagons
  for (const [x, c] of [[-4.6, '#4E4A45'], [-10.2, '#5A2A2A']] as const) { const m = std({ ...surface('paint', c, 31 + x, { parts: 8 }), roughness: 0.6 }); box(4.9, 1.9, 1.6, m, [x, 1.0, 0], shell); ledge(4.9, 1.6, [x, 1.99, 0]); box(4.9, 0.16, 1.4, iron, [x, -0.1, 0], shell); for (const d of [-1.6, 1.6]) for (const e of [-0.4, 0.4]) cyl(0.33, 0.1, iron, [x + d + e, -0.62, 0.72], 'z', shell); }

  // ---------------------------------------------------------------- landscape
  const sky = new THREE.Mesh(new THREE.SphereGeometry(170, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new THREE.Color(P.sky[0]) }, b: { value: new THREE.Color(P.sky[1]) }, night: { value: P.flakes > 500 ? 1 : 0 }, time: { value: 0 }, moon: { value: new THREE.Vector3(0.2, 0.33, -1).normalize() } },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 v; uniform vec3 a,b,moon; uniform float night,time;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5); }
      float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float s = 0., k = .5; for (int i = 0; i < 5; i++) { s += k*n2(p); p = p*2.03+7.1; k *= .5; } return s; }
      void main(){
        vec3 d = normalize(v); float t = smoothstep(-.02,.55,d.y); vec3 c = mix(b,a,t);
        vec2 p = vec2(atan(d.x,-d.z)*3.2+time*.012, d.y*8.); float cl = fbm(p*vec2(1.,1.6)+fbm(p*1.7)*1.1);
        float band = smoothstep(.47,.56,cl)+.6*smoothstep(.58,.62,cl); band *= smoothstep(.02,.14,d.y)*smoothstep(.8,.35,d.y); // painted clouds with two hard steps
        vec3 q = floor(d*140.), l = fract(d*140.)-.5; float s = step(.9955,h(q))*smoothstep(.34,.05,length(l))*smoothstep(.08,.4,d.y);
        c += night*s*.9*(1.-min(band,1.));
        float m = distance(d,moon), crater = fbm(d.xy*42.);
        c += night*(vec3(.30,.38,.55)*exp(-m*9.)+vec3(.95,.97,1.)*(.62+.38*smoothstep(.35,.6,crater))*smoothstep(.072,.068,m));
        c = mix(c, night > .5 ? b*1.35+vec3(.05,.07,.12)*exp(-m*5.) : vec3(1.,.93,.82), min(band,1.6)*mix(.5,.34,night));
        gl_FragColor = vec4(c,1.); }` })); scene.add(sky);
  const groundY = -1.02, r = mulberry32(77);
  const groundSkin = surface('snow', P.ground, 41, { repeat: [40, 40] }), groundTex = groundSkin.map;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), std({ ...groundSkin, roughness: 0.92 })); ground.rotation.x = -Math.PI / 2; ground.position.y = groundY; ground.receiveShadow = true; scene.add(ground);
  for (const z of [-0.62, 0.72]) box(200, 0.07, 0.07, steel, [0, -0.97, z], scene);
  const tint = (g: THREE.BufferGeometry, c: string) => { const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.r; a[i + 1] = k.g; a[i + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const vc = std({ vertexColors: true, roughness: 0.95 }), pineMat = std({ vertexColors: true, map: needles(3), roughness: 0.95 });
  /** Objects that scroll past with the train. x wraps, so the forest never ends. */
  const movers: { im: THREE.InstancedMesh; items: { x: number; y: number; z: number; s: number; r: number }[]; span: number }[] = [];
  const scatter = (geo: THREE.BufferGeometry, m: THREE.Material, n: number, span: number, z: () => number, y: number, s: () => number, shadow = true) => { const im = new THREE.InstancedMesh(geo, m, n); im.frustumCulled = false; im.castShadow = im.receiveShadow = shadow; movers.push({ im, span, items: Array.from({ length: n }, (_, i) => ({ x: ((i + r() * 0.8) / n) * span, y, z: z(), s: s(), r: r() * 6 })) }); scene.add(im); };
  const pine = (c: string) => mergeGeometries([tint(new THREE.CylinderGeometry(0.12, 0.16, 0.8, 7).translate(0, 0.4, 0), '#4A342C'), ...[[1.15, 1.5, 1.3], [0.9, 1.3, 2.15], [0.62, 1.2, 2.95]].flatMap(([a, h, y]) => [tint(new THREE.ConeGeometry(a, h, 9).translate(0, y, 0), c), tint(new THREE.ConeGeometry(a * 0.62, h * 0.6, 9).translate(0, y + h * 0.235, 0), P.snowCap)])])!;
  scatter(pine(P.treeA), pineMat, 26, 60, () => -7.5 - r() * 3, groundY, () => 0.9 + r() * 0.7); scatter(pine(P.treeB), pineMat, 60, 110, () => -11 - r() * 9, groundY, () => 1.1 + r() * 0.9, false); scatter(pine(P.treeA), pineMat, 90, 190, () => -24 - r() * 26, groundY, () => 1.6 + r() * 1.6, false);
  scatter(tint(new THREE.SphereGeometry(1, 14, 9).scale(1.6, 0.42, 0.9), P.ground), vc, 34, 70, () => (r() < 0.45 ? 3.2 + r() * 2.2 : -3 - r() * 2.5), groundY - 0.05, () => 0.5 + r() * 0.8);
  scatter(tint(new THREE.BoxGeometry(0.22, 0.09, 2.3), '#4A362C'), vc, 130, 78, () => 0.05, groundY + 0.01, () => 1);
  scatter(mergeGeometries([tint(new THREE.CylinderGeometry(0.06, 0.08, 5, 8).translate(0, 2.5, 0), '#3A2C28'), tint(new THREE.BoxGeometry(0.08, 0.08, 1.3).translate(0, 4.5, 0), '#3A2C28'), tint(new THREE.BoxGeometry(0.06, 0.06, 0.9).translate(0, 4.1, 0), '#3A2C28')])!, vc, 6, 84, () => -3.4, groundY, () => 1);
  const hills = new THREE.InstancedMesh(mergeGeometries([tint(new THREE.ConeGeometry(18, 24, 6), P.hill), tint(new THREE.ConeGeometry(7.6, 10, 6).translate(0, 7.1, 0), P.snowCap)])!, vc, 9); movers.push({ im: hills, span: 400, items: Array.from({ length: 9 }, (_, i) => ({ x: i * 26 + r() * 10, y: groundY + 2, z: -92 - r() * 26, s: 0.8 + r() * 0.8, r: r() * 6 })) }); hills.frustumCulled = false; scene.add(hills);

  // the mountain that wakes up on line 14: same ink-face rule as the other object-characters
  const giant = new THREE.Group(); giant.position.set(-24, groundY - 1, -17); scene.add(giant); const peak = new THREE.Mesh(new THREE.ConeGeometry(13, 19, 7), std({ color: P.hill, roughness: 1, flatShading: true })); peak.position.y = 9.5; const snowTop = new THREE.Mesh(new THREE.ConeGeometry(5.6, 7.6, 7), std({ color: P.snowCap, roughness: 1, flatShading: true })); snowTop.position.y = 15.6; giant.add(peak, snowTop);
  const giantFace = [false, true].map((open) => paint(512, 384, (g) => {
    g.strokeStyle = g.fillStyle = INK;
    for (const s of [-1, 1]) { const x = 256 + s * 105; if (open) { g.beginPath(); g.ellipse(x, 150, 62, 74, 0, 0, 7); inked(g, PORCELAIN, 16); g.fillStyle = INK; g.beginPath(); g.arc(x + 16, 162, 22, 0, 7); g.fill(); g.lineWidth = 26; g.beginPath(); g.moveTo(x - 52, 44 + (s < 0 ? 0 : -16)); g.lineTo(x + 52, 44 + (s < 0 ? -16 : 0)); g.stroke(); } else { g.lineWidth = 20; g.beginPath(); g.arc(x, 130, 52, 0.35, 2.8); g.stroke(); } }
    g.beginPath(); if (open) { g.ellipse(256, 312, 46, 54, 0, 0, 7); inked(g, '#3B1519', 14); } else { g.lineWidth = 18; g.arc(256, 280, 34, 0.4, 2.7); g.stroke(); }
  }));
  const giantCard = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 6.3), new THREE.MeshBasicMaterial({ map: giantFace[0], alphaTest: 0.5, color: '#C4CCE0' })); giantCard.position.set(7.4, 11.6, 4.6); giantCard.rotation.y = 1.05; giantCard.rotation.x = 0; giant.add(giantCard);

  // ---------------------------------------------------------------- weather and effects, all pure functions of the frame
  const softPoint = (n: number, size: number, color: string, opacity: number, additive = false) => {
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), s = new Float32Array(n); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('size', new THREE.BufferAttribute(s, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { c: { value: new THREE.Color(color) }, k: { value: 1 }, o: { value: opacity } },
      vertexShader: 'attribute float size; uniform float k; varying float a; void main(){ vec4 m = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*m; gl_PointSize = max(1., size*k/-m.z); a = smoothstep(size < .03 ? .4 : 1.5, size < .03 ? 1. : 4., -m.z); }',
      fragmentShader: 'uniform vec3 c; uniform float o; varying float a; void main(){ float d = length(gl_PointCoord-.5); gl_FragColor = vec4(c, o*a*smoothstep(.5,.28,d)); }' });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts); return { pts, p, s, m, n, size, g };
  };
  const snow = softPoint(P.flakes, 0.055, P.flake, 0.9), sr = mulberry32(5), seeds = Array.from({ length: P.flakes }, () => [sr(), sr(), sr(), sr()]);
  const motes = softPoint(40, 0.008, '#FFE0A8', 0.3, true), sparks = softPoint(150, 0.05, '#FFB24A', 1, true); const er = mulberry32(8), seeds2 = Array.from({ length: 150 }, () => [er(), er(), er(), er()]);
  const puffTex = paint(256, 256, (g) => { const b: [number, number, number][] = [[90, 150, 58], [150, 160, 62], [122, 100, 60], [185, 118, 40], [66, 112, 36]]; g.lineWidth = 16; g.strokeStyle = 'rgba(30,25,27,0.55)'; for (const [x, y, q] of b) { g.beginPath(); g.arc(x, y, q, 0, 7); g.stroke(); } g.fillStyle = '#ffffff'; for (const [x, y, q] of b) { g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); } g.fillStyle = 'rgba(70,60,75,0.28)'; g.beginPath(); g.arc(120, 178, 48, 0, 7); g.arc(170, 170, 34, 0, 7); g.fill(); });
  const puffs = Array.from({ length: 34 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, color: P.flakes > 500 ? '#8E93AC' : '#D8C4A6' })); scene.add(s); return s; });

  const o = new THREE.Object3D(), EVERY = 5;
  function update(f: number, w: World, c: ClockState, interior: boolean, px: number) {
    for (const m of near) { const mt = m.material as THREE.MeshStandardMaterial; mt.colorWrite = mt.depthWrite = !interior; }
    sign.visible = w.line !== 13; // the clock lowers its sign for the thermometer close-up
    outside.visible = !interior; giant.visible = w.line === 14 && !interior; giantCard.material.map = giantFace[w.awake ? 1 : 0]; giant.scale.y = 1 + (w.awake ? 0.05 * Math.exp(-w.awake / 10) * Math.cos(w.awake * 0.6) : 0);
    const shake = w.shake; loco.position.set(Math.sin(f * 0.9) * shake * 0.5, Math.sin(f * 1.27) * shake + Math.sin(f * 0.31) * 0.004, 0); loco.rotation.z = Math.sin(f * 0.17) * 0.002 + Math.sin(f * 1.1) * shake * 0.15;
    for (const [i, x] of wheels.entries()) x.rotation.z = -(w.dist / 0.38) * (w.brake ? 1 : 1) + (i % 3) * 0.7;
    blades.rotation.y = f * 0.45; lever.rotation.z = -w.throttle; button.position.y = deskTop + 0.085 - 0.03 * w.button;
    const drop = 0.12 * w.horn, hy = HOLD.horn[1] - drop + 0.05; handle.position.y = hy; rope.scale.y = 2.34 - hy; rope.position.y = (2.34 + hy) / 2; cord.position.x = Math.sin(f * 0.07) * 0.006 * (1 - w.horn);
    lamp.rotation.z = Math.sin(f * 0.083) * 0.05 + (w.brake ? Math.sin(f * 0.3) * 0.12 : 0); valve.rotation.z = Math.sin(f * 0.05) * 0.25;
    const flick = 1 - 0.05 * Math.max(0, Math.sin(f * 1.1)) * Math.sin(f * 0.37) ** 2 - 0.3 * w.alarm * (0.5 + 0.5 * Math.sin(f * 0.8));
    lampLight.intensity = P.lampPower * flick; lampHalo.material.opacity = 0.32 * flick; heaterLight.intensity = P.bouncePower * (1 + 0.15 * Math.sin(f * 0.9) * Math.sin(f * 0.23));
    const fl = w.flash; beaconMat.emissiveIntensity = fl * 3.2; beaconHalo.material.opacity = fl * 0.85; beaconLight.intensity = fl * 5; beaconLight.color.set(w.alarm ? '#FF4A2A' : '#FF9A3C'); beaconHalo.material.color.copy(beaconLight.color);
    clock.position.y = deskTop + c.hop * 0.045; body.rotation.z = c.ring * Math.sin(f * 1.7) * 0.09 + Math.sin(f * 0.06) * 0.025; hammer.rotation.z = c.ring ? Math.sin(f * 2.6) * 0.7 : 0; bells.forEach((b, i) => (b.scale.setScalar(1 + c.ring * 0.06 * Math.sin(f * 2.6 + i * 3)))); clock.rotation.y = -0.12;
    sign.rotation.z = w.signSwing; boardMat.map = texFor(w.sign); drawClock(c, f);
    needle.rotation.z = -Math.PI * (0.8 + ((w.gauge + 40) / 80) * 1.4); for (const { n, i } of dials) n.rotation.z = 1 + Math.sin(f * 0.05 * (i + 1) + i) * 0.5 - w.throttle;
    groundSkin.map.offset.x = groundSkin.bumpMap.offset.x = w.dist / 6.5; slide(f); sky.material.uniforms.time.value = f / FPS;
    for (const { im, items, span } of movers) { items.forEach((t, i) => { const near = t.z > -10 && !interior ? 1 : 0; o.position.set(mod(t.x - w.dist, span) - span / 2, t.y, t.z); o.rotation.set(0, t.r * (im.geometry.type === 'BufferGeometry' && t.y > -1.1 && t.s !== 1 ? 1 : 0), near * w.brake * Math.sin(f * 0.9 + i) * 0.015); o.scale.setScalar(t.s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.instanceMatrix.needsUpdate = true; }
    const t = f / FPS, wind = 0.6 * t + 0.35 * Math.sin(t * 0.7);
    for (let i = 0; i < snow.n; i++) { // x carries the train speed, so flakes streak past when we move fast
      const [a, b, d, e] = seeds[i], layer = i % 3, fall = [0.55, 0.8, 1.15][layer]; let z = interior ? lerp(-1.6, -16, d) : lerp(-15, 9, d); if (!interior && z > -1.1 && z < 1.3) z += 2.6;
      snow.p[i * 3] = mod(a * 34 - w.dist * 0.9 - wind + Math.sin(t * 1.3 + e * 6) * 0.25, 34) - 15; snow.p[i * 3 + 1] = mod(b * 9 - fall * t, 9) - 1.0; snow.p[i * 3 + 2] = z; snow.s[i] = snow.size * [0.6, 1, 1.35][layer];
    }
    for (let i = 0; i < motes.n; i++) { const [a, b, d, e] = seeds2[i], y = mod(b * 1.4 + t * 0.03, 1.4); motes.p.set([0.32 + (a - 0.5) * (1.5 - y) * 0.7 + Math.sin(t * 0.5 + e * 6) * 0.04, 0.6 + y, 0.42 + (d - 0.5) * 0.4], i * 3); motes.s[i] = motes.size; } motes.pts.visible = interior;
    for (let i = 0; i < sparks.n; i++) { const [a, b, d, e] = seeds2[i], life = mod(t * (1.6 + a) + b, 1), x0 = [-1.0, -0.1, 4.6, 5.5][i % 4]; sparks.p.set([x0 - 0.25 - life * (1.2 + d * 1.6), -0.93 + (0.2 + e) * life * 1.1 - life * life * 0.9, 0.85 + (a - 0.3) * life * 0.7], i * 3); sparks.s[i] = sparks.size * (1 - life) * (0.5 + e); } sparks.pts.visible = w.brake > 0;
    for (const q of [snow, motes, sparks]) { q.g.attributes.position.needsUpdate = q.g.attributes.size.needsUpdate = true; q.m.uniforms.k.value = px; }
    puffs.forEach((s, i) => { const born = (Math.floor(f / EVERY) - i) * EVERY, age = (f - born) / FPS, k = age / ((puffs.length * EVERY) / FPS); s.position.set(3.3 - (story.distAt(f) - story.distAt(Math.max(0, born)) + Math.min(0, born) * -0.27) * 0.55 - age * 0.2, 2.2 + age * 0.85 + Math.sin(born) * 0.12, Math.cos(born * 1.7) * 0.2); s.scale.setScalar(0.5 + age * 0.75); s.material.opacity = 0.85 * (1 - smooth(k)) * smooth(age * 6 + 0.2); s.material.depthWrite = s.material.opacity > 0.35; s.material.alphaTest = Math.max(0.01, s.material.opacity * 0.5); /* solid smoke hides the ink lines behind it */ s.material.rotation = Math.sin(born * 3.1) * 0.6 + age * 0.1; s.visible = !interior; });
  }
  return { scene, loco, cab, groundY, update };
}
