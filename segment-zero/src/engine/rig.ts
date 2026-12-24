// The hero: hand-inked 2.5D cards on a joint tree, lit by the real scene lights.
import * as THREE from 'three';
import { clamp, solveIK } from './math.ts';
import { canvas, inked, paint, texture, type Ctx } from './paint.ts';
import { BRASS, INK, PORCELAIN } from './presets.ts';
import { ARM, HIP_TO_HEAD, R, type Pose } from './story.ts';
import type { Mouth } from './timing.ts';

const PX = 760; // texture pixels per metre
const LEG = { thigh: 0.31, shin: 0.31 };

/** Rounded normals so a flat card catches light on the side that faces the lamp. */
function domeNormals(strength: number) {
  const n = 64, [c, g] = canvas(n, n), im = g.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let x = ((i + 0.5) / n) * 2 - 1, y = 1 - ((j + 0.5) / n) * 2;
    const r = Math.hypot(x, y); if (r > 1) { x /= r; y /= r; }
    x *= strength; y *= strength; const z = Math.sqrt(Math.max(0.05, 1 - x * x - y * y)), k = (j * n + i) * 4;
    im.data[k] = (x * 0.5 + 0.5) * 255; im.data[k + 1] = (y * 0.5 + 0.5) * 255; im.data[k + 2] = (z * 0.5 + 0.5) * 255; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return texture(c, false);
}

/**
 * KNOWN MISTAKE #1, FIXED. The card never rotates, but its lighting normal does: `yaw` turns the
 * normal in the shader, so real lights and real shadow maps shade the face again on every turn.
 */
export function litCard(map: THREE.Texture, normalMap: THREE.Texture, yaw: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.85, metalness: 0, alphaTest: 0.5, alphaToCoverage: true, shadowSide: THREE.DoubleSide, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uYaw = yaw;
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uYaw;\nvoid main() {')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float cy = cos(uYaw), sy = sin(uYaw); normal = normalize(vec3(cy*normal.x + sy*normal.z, normal.y, -sy*normal.x + cy*normal.z)); }`);
  };
  return m;
}

export interface FaceState { turn: number; lidL: number; lidR: number; eyeX: number; eyeY: number; browL: number; browR: number; browY: number; mouth: Mouth }
/** Mouth used by every character. Units: half-width of the face = 1. */
export function drawMouth(g: Ctx, x: number, y: number, s: number, m: Mouth, line: number) {
  const w = m.w * s, h = m.h * s, curl = m.curl * s * 0.12;
  g.beginPath();
  if (h < s * 0.03) {
    g.moveTo(x - w, y + curl * 0.3); g.quadraticCurveTo(x, y + s * 0.04 + curl, x + w, y - curl * 1.5);
    g.strokeStyle = INK; g.lineWidth = line; g.stroke(); return;
  }
  g.ellipse(x, y, w, h, 0, 0, 7); inked(g, '#3B1519', line);
  g.save(); g.clip();
  if (m.tongue > 0.1) { g.fillStyle = '#B4564E'; g.beginPath(); g.ellipse(x, y + h * (1.15 - 0.5 * m.tongue), w * 0.6, h * 0.6, 0, 0, 7); g.fill(); }
  if (m.teeth > 0.1) { g.fillStyle = PORCELAIN; g.fillRect(x - w, y - h, w * 2, h * 0.75 * m.teeth); }
  g.restore();
}

function drawHead(g: Ctx, S: number, f: FaceState) {
  const c = S / 2, r = S * 0.455, slide = f.turn * 0.28 * r, line = S * 0.017; // features slide, the oval stays front-on
  g.clearRect(0, 0, S, S); g.lineJoin = g.lineCap = 'round';
  g.beginPath(); g.arc(c, c, r, 0, 7); inked(g, PORCELAIN, line * 1.5);
  g.save(); g.beginPath(); g.arc(c, c, r - line, 0, 7); g.clip();
  g.fillStyle = 'rgba(200,110,80,0.16)';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(c + slide * 0.9 + s * r * 0.52, c + r * 0.3, r * 0.17, r * 0.12, 0, 0, 7); g.fill(); }
  const narrow = 1 - Math.abs(f.turn) * 0.12;
  for (const s of [-1, 1]) {
    const lid = clamp(s < 0 ? f.lidL : f.lidR, 0, 1.25), ex = c + slide * 1.1 + s * r * 0.31 * narrow, ey = c - r * 0.03;
    const ew = r * 0.115, eh = r * 0.17 * lid;
    if (eh < r * 0.035) { // shut: a downward lash
      g.beginPath(); g.moveTo(ex - ew * 1.2, ey); g.quadraticCurveTo(ex, ey + r * 0.09, ex + ew * 1.2, ey); g.strokeStyle = INK; g.lineWidth = line * 1.3; g.stroke();
    } else {
      const px = f.eyeX * r * 0.05, py = -f.eyeY * r * 0.05;
      g.fillStyle = INK; g.beginPath(); g.ellipse(ex + px, ey + py, ew, eh, 0, 0, 7); g.fill();
      g.fillStyle = PORCELAIN; g.beginPath(); g.arc(ex + px + ew * 0.3 + f.eyeX * ew * 0.25, ey + py - eh * 0.35, ew * 0.27, 0, 7); g.fill();
    }
    const tilt = s < 0 ? f.browL : f.browR, by = c - r * (0.36 + f.browY);
    g.save(); g.translate(ex + slide * 0.05, by); g.rotate(s * tilt);
    g.beginPath(); g.moveTo(-r * 0.19, r * 0.02); g.quadraticCurveTo(0, -r * 0.07, r * 0.19, r * 0.02); g.strokeStyle = INK; g.lineWidth = r * 0.1; g.stroke(); g.restore();
  }
  const mx = c + slide * 1.25, lift = f.mouth.h * r * 0.16;
  drawMouth(g, c + slide * 1.1, c + r * 0.56, r, { ...f.mouth, w: f.mouth.w * 0.62, h: f.mouth.h * 0.62 }, line * 1.2);
  for (const s of [-1, 1]) { // curled moustache, drawn above the mouth so it never clips it
    g.save(); g.translate(mx, c + r * 0.31 - lift); g.scale(s * narrow, 1); g.rotate(-f.mouth.curl * 0.12);
    g.beginPath(); g.moveTo(0, -r * 0.03); g.bezierCurveTo(r * 0.12, -r * 0.14, r * 0.3, -r * 0.02, r * 0.38, -r * 0.06);
    g.bezierCurveTo(r * 0.46, -r * 0.1, r * 0.45, -r * 0.2, r * 0.38, -r * 0.19); g.bezierCurveTo(r * 0.52, -r * 0.24, r * 0.55, 0, r * 0.38, r * 0.06);
    g.bezierCurveTo(r * 0.22, r * 0.12, r * 0.08, r * 0.1, 0, r * 0.05); g.closePath(); g.fillStyle = INK; g.fill(); g.restore();
  }
  g.beginPath(); g.ellipse(mx, c + r * 0.2 - lift * 0.5, r * 0.075, r * 0.055, 0, 0, 7); inked(g, '#EBC9A6', line);
  g.restore();
}

export function makeHero() {
  const root = new THREE.Group(), yaw = { value: 0 }, dome = domeNormals(0.75), soft = domeNormals(0.5);
  const cards: THREE.Mesh[] = [];
  /** Card of w x h metres whose joint sits at (jx, jy) from the card's centre. */
  const part = (parent: THREE.Object3D, w: number, h: number, jx: number, jy: number, z: number, n: THREE.Texture, draw: (g: Ctx, w: number, h: number) => void) => {
    const joint = new THREE.Group(); joint.position.z = z; parent.add(joint);
    const W = Math.round(w * PX), H = Math.round(h * PX);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), litCard(paint(W, H, (g) => draw(g, W, H)), n, yaw));
    mesh.position.set(-jx, -jy, 0); mesh.castShadow = mesh.receiveShadow = true; joint.add(mesh); cards.push(mesh);
    return joint;
  };
  const ink = 11, coat = '#4A3D44', coatDark = '#3B3037';
  const limb = (fill: string, cuff?: string) => (g: Ctx, w: number, h: number) => {
    const p = ink; g.beginPath(); g.roundRect(p, p, w - 2 * p, h - 2 * p, (w - 2 * p) / 2); inked(g, fill, ink);
    g.strokeStyle = 'rgba(255,230,200,0.10)'; g.lineWidth = 3; for (let y = h * 0.2; y < h * 0.8; y += 13) { g.beginPath(); g.moveTo(w * 0.32, y); g.lineTo(w * 0.62, y - 9); g.stroke(); }
    if (cuff) { g.beginPath(); g.rect(p, h - p - h * 0.2, w - 2 * p, h * 0.13); inked(g, cuff, ink * 0.7); }
  };
  const limbW = 0.145, over = limbW / 2; // limb cards overlap at the joints by half their width
  const limbPart = (parent: THREE.Object3D, len: number, z: number, d: ReturnType<typeof limb>) => part(parent, limbW, len + limbW, 0, len / 2, z, soft, d);

  const hips = new THREE.Group(); root.add(hips);
  const legs = [-1, 1].map((s) => {
    const thigh = limbPart(hips, LEG.thigh, s < 0 ? 0.012 : 0.05, limb('#3A3338')); thigh.position.x = s * 0.1;
    const shin = limbPart(thigh, LEG.shin, 0.006, limb('#332C31')); shin.position.y = -LEG.thigh;
    const boot = part(shin, 0.26, 0.17, -0.045, 0.03, 0.008, soft, (g, w, h) => {
      g.beginPath(); g.moveTo(w * 0.12, h * 0.1); g.lineTo(w * 0.5, h * 0.1); g.quadraticCurveTo(w * 0.55, h * 0.4, w * 0.8, h * 0.42); g.quadraticCurveTo(w * 0.97, h * 0.5, w * 0.94, h * 0.8); g.lineTo(w * 0.1, h * 0.8); g.closePath(); inked(g, '#2B2428', ink);
      g.beginPath(); g.rect(w * 0.08, h * 0.78, w * 0.87, h * 0.13); inked(g, '#1E191B', ink * 0.5);
    }); boot.position.y = -LEG.shin;
    return { thigh, shin, boot, s };
  });
  const torso = new THREE.Group(); torso.position.z = 0.03; hips.add(torso);
  const TW = 1.86 * R, TH = 2.1 * R;
  part(torso, TW, TH, 0, -TH / 2 + 0.06, 0, dome, (g, w, h) => {
    g.beginPath(); g.ellipse(w / 2, h / 2, w / 2 - ink, h / 2 - ink, 0, 0, 7); inked(g, coat, ink);
    g.save(); g.clip(); g.strokeStyle = 'rgba(255,225,195,0.09)'; g.lineWidth = 3; for (let i = -h; i < w; i += 15) { g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke(); }
    g.fillStyle = INK; g.fillRect(0, h * 0.72, w, h * 0.075); g.restore();
    g.beginPath(); g.rect(w * 0.43, h * 0.7, w * 0.14, h * 0.115); inked(g, BRASS, 6);
    for (let r = 0; r < 3; r++) for (const s of [-1, 1]) { g.beginPath(); g.arc(w / 2 + s * w * 0.13, h * (0.36 + r * 0.125), w * 0.032, 0, 7); inked(g, BRASS, 5); }
  });
  const scarf = part(torso, 1.5 * R, 0.62 * R, 0, 0, 0.012, soft, (g, w, h) => {
    g.beginPath(); g.moveTo(w * 0.06, h * 0.3); g.quadraticCurveTo(w * 0.5, h * 0.02, w * 0.94, h * 0.3); g.quadraticCurveTo(w * 0.95, h * 0.75, w * 0.5, h * 0.93); g.quadraticCurveTo(w * 0.05, h * 0.75, w * 0.06, h * 0.3); inked(g, '#A83D38', ink);
    g.strokeStyle = 'rgba(30,25,27,0.5)'; g.lineWidth = 6; for (const k of [0.3, 0.52, 0.72]) { g.beginPath(); g.moveTo(w * k * 0.6, h * 0.45); g.quadraticCurveTo(w * 0.5, h * (k + 0.28), w * (1 - k * 0.5), h * 0.42); g.stroke(); }
  }); scarf.position.y = 1.83 * R;
  const tail = part(torso, 0.13, 0.32, 0, 0.13, 0.016, soft, (g, w, h) => {
    g.beginPath(); g.moveTo(w * 0.2, h * 0.05); g.lineTo(w * 0.8, h * 0.05); g.lineTo(w * 0.88, h * 0.9); g.lineTo(w * 0.12, h * 0.84); g.closePath(); inked(g, '#A83D38', ink);
    g.strokeStyle = '#CAAB8F'; g.lineWidth = 9; g.beginPath(); g.moveTo(w * 0.24, h * 0.7); g.lineTo(w * 0.78, h * 0.74); g.stroke();
  }); tail.position.set(-0.1, 1.7 * R, 0.016);

  const head = new THREE.Group(); head.position.z = 0.055; torso.add(head);
  const HS = 512, HW = (2 * R) / 0.91, [hc, hg] = canvas(HS, HS); // ~850 px per metre
  drawHead(hg, HS, { turn: 0, lidL: 1, lidR: 1, eyeX: 0, eyeY: 0, browL: 0, browR: 0, browY: 0, mouth: { w: 0.3, h: 0, teeth: 0, tongue: 0, curl: 0 } });
  const headTex = texture(hc);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(HW, HW), litCard(headTex, dome, yaw));
  face.castShadow = face.receiveShadow = true; head.add(face); cards.push(face);
  const flaps = [-1, 1].map((s) => {
    const f = part(head, 0.13, 0.27, 0, 0.09, -0.006, soft, (g, w, h) => { g.beginPath(); g.roundRect(ink, ink, w - 2 * ink, h - 2 * ink, w * 0.35); inked(g, '#876357', ink); g.strokeStyle = '#CAAB8F'; g.lineWidth = 6; g.beginPath(); g.moveTo(w * 0.3, h * 0.78); g.lineTo(w * 0.7, h * 0.78); g.stroke(); });
    f.position.x = s * R * 1.02; f.position.y = 0.1; return { f, s };
  });
  const cap = part(head, 2.62 * R, 1.42 * R, 0, -0.5 * R, 0.01, dome, (g, w, h) => {
    const cx = w / 2, by = h * 0.8, rx = 1.17 * R * PX, ry = h * 0.72;
    g.beginPath(); g.moveTo(cx - rx, by); g.bezierCurveTo(cx - rx, by - ry * 1.3, cx + rx, by - ry * 1.3, cx + rx, by); g.closePath(); inked(g, '#D8C7A8', ink);
    g.save(); g.clip(); g.strokeStyle = '#6B4A40'; g.lineWidth = 5;
    for (let i = 1; i < 24; i++) { const a = Math.PI + (i / 24) * Math.PI; g.beginPath(); g.moveTo(cx + Math.cos(a) * rx * 0.08, by - ry * 0.98); g.quadraticCurveTo(cx + Math.cos(a) * rx * 0.8, by - ry * 0.75, cx + Math.cos(a) * rx * 1.02, by); g.stroke(); }
    g.restore();
    g.beginPath(); g.arc(cx, by - ry * 0.98, 13, 0, 7); inked(g, '#76252C', 7);
    g.beginPath(); g.moveTo(cx - rx * 1.05, by - h * 0.05); g.quadraticCurveTo(cx, by - h * 0.2, cx + rx * 1.05, by - h * 0.05); g.quadraticCurveTo(cx + rx * 1.12, by + h * 0.13, cx, by + h * 0.05); g.quadraticCurveTo(cx - rx * 1.12, by + h * 0.13, cx - rx * 1.05, by - h * 0.05); inked(g, '#76252C', ink);
    g.beginPath(); g.arc(cx, by - h * 0.07, 24, 0, 7); inked(g, BRASS, 7);
  });

  const arms = [-1, 1].map((s) => {
    const upper = limbPart(torso, ARM.upper, s < 0 ? 0.05 : 0.085, limb(coatDark)); upper.position.set(s * ARM.shoulderX, ARM.shoulderY, upper.position.z);
    const fore = limbPart(upper, ARM.fore, 0.007, limb(coat, '#76252C')); fore.position.y = -ARM.upper;
    const palmR = 0.23 * R, palm = part(fore, palmR * 2.5, palmR * 2.5, 0, 0, 0.012, dome, (g, w, h) => { g.beginPath(); g.arc(w / 2, h / 2, w / 2 - ink, 0, 7); inked(g, PORCELAIN, ink); });
    palm.position.y = -ARM.fore;
    // 3 finger cards + thumb: two joints each, no realistic anatomy
    const finger = (x: number, len: number, wide: number, z: number) => {
      const d = (g: Ctx, w: number, h: number) => { g.beginPath(); g.roundRect(7, 7, w - 14, h - 14, w / 2 - 7); inked(g, PORCELAIN, 9); };
      const a = part(palm, wide, len, 0, len / 2 - wide / 2, z, soft, d); a.position.set(x, -palmR * 0.55, z);
      const b = part(a, wide * 0.94, len * 0.85, 0, len * 0.42 - wide / 2, 0.002, soft, d); b.position.y = -(len - wide);
      return { a, b };
    };
    return { upper, fore, palm, fingers: [-1, 0, 1].map((i) => finger(i * palmR * 0.68, 0.078, 0.056, 0.004 + i * 0.001)), thumb: finger(-s * palmR * 0.95, 0.072, 0.056, 0.009), s };
  });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.34, 32), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.42, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; root.add(shadow);

  /** p = pose now, lag = pose 4 frames ago (cap, scarf and flaps follow through). */
  function update(p: Pose, lag: Pose, seat: { hipX: number; hipY: number; footplateY: number }) {
    root.position.set(seat.hipX, seat.hipY, 0);
    yaw.value = p.turn * THREE.MathUtils.degToRad(48);
    torso.rotation.z = p.lean + p.sway; torso.position.x = p.turn * 0.02;
    torso.scale.set(1 + p.breath * 0.012, 1 + p.breath * 0.015, 1);
    head.position.y = HIP_TO_HEAD + p.headBob + p.nod * 0.25; head.position.x = p.turn * 0.03 - p.nod * 0.12;
    head.rotation.z = p.nod - p.lean * 0.6;
    drawHead(hg, HS, p); headTex.needsUpdate = true;
    cap.position.x = p.turn * 0.1 * R; cap.position.y = 0.33 * R; cap.rotation.z = (lag.nod - p.nod) * 0.9 + (p.turn - lag.turn) * -0.16;
    for (const { f, s } of flaps) { f.position.x = s * R * 1.02 - p.turn * 0.12 * R; f.scale.x = 1 - s * p.turn * 0.3; f.rotation.z = (p.turn - lag.turn) * 0.5 + (lag.nod - p.nod); }
    scarf.position.x = p.turn * 0.05; scarf.rotation.z = (lag.lean - p.lean) * 0.8;
    tail.rotation.z = 0.12 + (p.turn - lag.turn) * 0.9 + (lag.lean - p.lean) * 3 + p.sway * 3;
    root.updateMatrixWorld(true);
    for (const a of arms) {
      const t = a.s > 0 ? new THREE.Vector3(p.hand.x, p.hand.y, 0) : new THREE.Vector3(seat.hipX - 0.13 - p.turn * 0.02, seat.hipY + 0.1, 0);
      torso.worldToLocal(t);
      const ik = solveIK(a.upper.position.x, a.upper.position.y, t.x, t.y, ARM.upper, ARM.fore, -1);
      a.upper.rotation.z = ik.upper + Math.PI / 2; a.fore.rotation.z = ik.fore - ik.upper;
      a.palm.rotation.z = a.s > 0 ? -(ik.fore + Math.PI / 2) * 0.35 : 0;
      const grip = a.s > 0 ? p.grip : 0.3;
      a.fingers.forEach(({ a: j1, b: j2 }, i) => { const c = (grip * 1.25 + 0.12) * a.s; j1.rotation.z = c * 0.75 + (i - 1) * 0.16 * (1 - grip); j2.rotation.z = c; });
      a.thumb.a.rotation.z = -a.s * (0.95 - grip * 0.5); a.thumb.b.rotation.z = a.s * grip * 0.9;
    }
    for (const l of legs) {
      const footX = 0.2 + l.s * 0.09, footY = seat.footplateY - seat.hipY + 0.09;
      const ik = solveIK(l.thigh.position.x, 0, footX, footY, LEG.thigh, LEG.shin, 1);
      l.thigh.rotation.z = ik.upper + Math.PI / 2; l.shin.rotation.z = ik.fore - ik.upper; l.boot.rotation.z = -(ik.fore + Math.PI / 2);
    }
    shadow.position.set(0.2, seat.footplateY - seat.hipY + 0.012, 0.05);
  }
  return { root, update, cards };
}
