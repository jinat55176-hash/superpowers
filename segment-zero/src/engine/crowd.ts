// Crowds without twins. Each person is a set of traits; no two people in a crowd share the same set,
// and people who stand next to each other differ in at least 4 of the 7 traits you notice first.
import * as THREE from 'three';
import { mulberry32 } from './math.ts';
import { canvas, inked, texture, type Ctx } from './paint.ts';
import { INK, PORCELAIN } from './presets.ts';

export const TRAITS = {
  hat: ['none', 'flat cap', 'bowler', 'beanie', 'ushanka', 'top hat', 'headscarf', 'beret', 'hood', 'straw hat'],
  coat: ['#3E5C76', '#8A3B34', '#5E6B3C', '#6B4A72', '#A8672E', '#2F4A46', '#7C7468', '#B08A3C', '#4A3A34', '#93566A', '#50688E', '#C0A98A'],
  pattern: ['plain', 'stripes', 'checks', 'buttons', 'apron', 'patches'],
  hair: ['#2A2022', '#6A4228', '#B5793A', '#8E8A88', '#A34A28', '#E0C48A'],
  face: ['clean', 'moustache', 'beard', 'stubble', 'freckles', 'blush'],
  eyes: ['dots', 'sleepy', 'wide', 'glasses', 'wink', 'happy'],
  scarf: ['none', '#A83D38', '#C9A25C', '#3F6F73', '#EBDCBE', '#6C4E86'],
  brow: ['calm', 'angry', 'worried', 'raised'],
  mouth: ['line', 'smile', 'open', 'frown', 'side'],
  skin: ['#FCF6EA', '#F3DCC2', '#E8BF98', '#CF9A6E', '#A9714A', '#7C5038'],
  hatColour: ['#3B3037', '#76252C', '#4C5E3E', '#8A6A3E', '#40567A', '#8A8078'],
} as const;
type Trait = keyof typeof TRAITS;
export type Person = Record<Trait, number> & { tall: number; wide: number; phase: number; pace: number };
/** What the eye notices first in a crowd. */
export const LOUD: Trait[] = ['hat', 'coat', 'pattern', 'hair', 'face', 'eyes', 'scarf'];
export const lookOf = (p: Person) => (Object.keys(TRAITS) as Trait[]).map((k) => p[k]).join('-');
export const difference = (a: Person, b: Person) => LOUD.filter((k) => a[k] !== b[k]).length;

/** neighbours(i) = indexes below i that stand next to person i. */
export function makeCrowd(n: number, seed: number, neighbours: (i: number) => number[] = (i) => (i ? [i - 1] : [])): Person[] {
  const r = mulberry32(seed), used = new Set<string>(), out: Person[] = [];
  while (out.length < n) {
    const near = neighbours(out.length).map((k) => out[k]); let p: Person | null = null;
    for (let tries = 0; tries < 400 && !p; tries++) {
      const q = Object.fromEntries((Object.keys(TRAITS) as Trait[]).map((k) => [k, Math.floor(r() * TRAITS[k].length)])) as Record<Trait, number>;
      const c: Person = { ...q, tall: 0.84 + r() * 0.32, wide: 0.86 + r() * 0.34, phase: r() * 6.283, pace: 0.05 + r() * 0.06 };
      if (!used.has(lookOf(c)) && near.every((x) => difference(x, c) >= 4)) p = c;
    }
    if (!p) throw new Error(`Crowd of ${n}: person ${out.length} has no free look. Add more traits.`);
    used.add(lookOf(p)); out.push(p);
  }
  return out;
}

/** Draws one person into a cell of w x h pixels, feet at the bottom. */
export function drawPerson(g: Ctx, w: number, h: number, p: Person) {
  const T = <K extends Trait>(k: K) => TRAITS[k][p[k]] as string, line = Math.max(1.6, w * 0.022), cx = w / 2, R = w * 0.245, hy = h * 0.315, wide = p.wide;
  const hat = T('hat'), coat = T('coat'), hair = T('hair'), hc = T('hatColour'); g.lineCap = g.lineJoin = 'round';
  const path = (f: () => void, fill: string, k = 1) => { g.beginPath(); f(); inked(g, fill, line * k); };
  for (const s of [-1, 1]) path(() => g.roundRect(cx + s * w * 0.1 - w * 0.065, h * 0.82, w * 0.13, h * 0.155, w * 0.04), '#2B2428');
  const top = hy + R * 0.82, bw = w * 0.2 * wide, hem = w * 0.29 * wide, bottom = h * 0.88;
  const body = () => { g.moveTo(cx - bw, top + h * 0.05); g.quadraticCurveTo(cx, top - h * 0.03, cx + bw, top + h * 0.05); g.quadraticCurveTo(cx + hem, h * 0.68, cx + hem * 0.96, bottom); g.quadraticCurveTo(cx, bottom + h * 0.02, cx - hem * 0.96, bottom); g.quadraticCurveTo(cx - hem, h * 0.68, cx - bw, top + h * 0.05); };
  path(body, coat, 1.2);
  g.save(); g.beginPath(); body(); g.clip();
  const pt = T('pattern'); g.strokeStyle = 'rgba(20,12,16,0.32)'; g.lineWidth = line * 0.8;
  if (pt === 'stripes' || pt === 'checks') for (let x = 0; x < w; x += w * 0.075) { g.beginPath(); g.moveTo(x, top); g.lineTo(x, h); g.stroke(); }
  if (pt === 'checks') for (let y = top; y < h; y += w * 0.075) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  if (pt === 'apron') { g.fillStyle = '#E2D2B2'; g.fillRect(cx - bw * 0.72, top + h * 0.12, bw * 1.44, h * 0.34); g.strokeRect(cx - bw * 0.72, top + h * 0.12, bw * 1.44, h * 0.34); }
  if (pt === 'patches') { g.fillStyle = 'rgba(255,220,160,0.4)'; g.fillRect(cx - bw, h * 0.72, w * 0.13, w * 0.12); g.fillStyle = 'rgba(20,12,16,0.3)'; g.fillRect(cx + bw * 0.2, h * 0.6, w * 0.12, w * 0.13); }
  const lit = g.createLinearGradient(cx - hem, 0, cx + hem, 0); lit.addColorStop(0, 'rgba(255,235,205,0.34)'); lit.addColorStop(0.22, 'rgba(255,235,205,0.05)'); lit.addColorStop(1, 'rgba(16,8,24,0.36)'); g.fillStyle = lit; g.fillRect(0, 0, w, h); g.restore();
  if (pt === 'buttons') for (let i = 0; i < 4; i++) path(() => g.arc(cx, top + h * (0.12 + i * 0.09), w * 0.022, 0, 7), '#E2B04A', 0.6);
  for (const s of [-1, 1]) { path(() => { g.moveTo(cx + s * bw * 0.9, top + h * 0.07); g.quadraticCurveTo(cx + s * hem * 1.3, h * 0.6, cx + s * hem * 1.02, h * 0.71); g.lineTo(cx + s * hem * 0.72, h * 0.7); g.quadraticCurveTo(cx + s * hem * 0.82, h * 0.6, cx + s * bw * 0.6, top + h * 0.12); g.closePath(); }, coat); path(() => g.arc(cx + s * hem * 0.9, h * 0.72, w * 0.05, 0, 7), T('skin')); }
  if (hat === 'hood') path(() => g.arc(cx, hy, R * 1.24, 0, 7), coat); else if (hat === 'none' || hat === 'straw hat' || hat === 'beret') path(() => g.arc(cx, hy - R * 0.08, R * 1.12, Math.PI * 0.86, Math.PI * 2.14), hair);
  path(() => g.arc(cx, hy, R, 0, 7), T('skin'), 1.2);
  if (hat === 'none' || hat === 'beret') path(() => { g.arc(cx, hy, R, Math.PI * 1.08, Math.PI * 1.92); g.quadraticCurveTo(cx + R * 0.2, hy - R * 0.5, cx - R * 0.95, hy - R * 0.26); }, hair);
  // face
  g.fillStyle = g.strokeStyle = INK; const e = T('eyes'), ey = hy + R * 0.05;
  for (const s of [-1, 1]) {
    const x = cx + s * R * 0.38; g.fillStyle = g.strokeStyle = INK; g.lineWidth = line; g.beginPath();
    if (e === 'happy' || (e === 'wink' && s < 0)) { g.arc(x, ey + R * 0.08, R * 0.15, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    else if (e === 'sleepy') { g.ellipse(x, ey, R * 0.13, R * 0.07, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - R * 0.18, ey - R * 0.07); g.lineTo(x + R * 0.18, ey - R * 0.07); g.stroke(); }
    else if (e === 'wide') { g.arc(x, ey, R * 0.2, 0, 7); inked(g, '#FFFFFF', line * 0.8); g.fillStyle = INK; g.beginPath(); g.arc(x, ey, R * 0.08, 0, 7); g.fill(); }
    else { g.ellipse(x, ey, R * 0.1, R * 0.15, 0, 0, 7); g.fill(); if (e === 'glasses') { g.lineWidth = line * 0.9; g.beginPath(); g.arc(x, ey, R * 0.27, 0, 7); g.stroke(); } }
    const tilt = { calm: 0, angry: 0.4, worried: -0.4, raised: 0 }[T('brow')]!, by = hy - R * (T('brow') === 'raised' ? 0.42 : 0.3);
    g.strokeStyle = hair === '#E0C48A' ? '#9A7A3E' : hair; g.lineWidth = line * 1.7; g.beginPath(); g.moveTo(x - R * 0.17, by + (s < 0 ? -tilt : tilt) * R * 0.18); g.lineTo(x + R * 0.17, by + (s < 0 ? tilt : -tilt) * R * 0.18); g.stroke();
  }
  const f = T('face');
  if (f === 'beard') path(() => { g.arc(cx, hy, R * 0.98, Math.PI * 0.08, Math.PI * 0.92); g.quadraticCurveTo(cx, hy + R * 0.3, cx + R * 0.95, hy + R * 0.24); }, hair);
  if (f === 'stubble') { g.fillStyle = 'rgba(40,30,34,0.35)'; for (let i = 0; i < 18; i++) { g.beginPath(); g.arc(cx + Math.sin(i * 2.4) * R * 0.55, hy + R * (0.45 + 0.35 * ((i * 0.618) % 1)), line * 0.35, 0, 7); g.fill(); } }
  if (f === 'freckles' || f === 'blush') for (const s of [-1, 1]) { g.fillStyle = f === 'blush' ? 'rgba(220,100,90,0.38)' : 'rgba(150,80,50,0.7)'; if (f === 'blush') { g.beginPath(); g.ellipse(cx + s * R * 0.58, hy + R * 0.34, R * 0.2, R * 0.13, 0, 0, 7); g.fill(); } else for (const [a, b] of [[0, 0], [0.13, 0.08], [-0.12, 0.09]]) { g.beginPath(); g.arc(cx + s * R * 0.55 + a * R, hy + R * 0.32 + b * R, line * 0.5, 0, 7); g.fill(); } }
  const m = T('mouth'), my = hy + R * 0.58; g.strokeStyle = INK; g.lineWidth = line * 1.1; g.beginPath();
  if (m === 'open') { g.ellipse(cx, my, R * 0.15, R * 0.17, 0, 0, 7); inked(g, '#3B1519', line * 0.8); } else { const k = { line: 0, smile: 0.2, frown: -0.2, side: 0 }[m as 'line']!; g.moveTo(cx - R * 0.24, my - k * R * 0.4); g.quadraticCurveTo(cx, my + k * R, cx + R * 0.24, my - k * R * 0.4 - (m === 'side' ? R * 0.14 : 0)); g.stroke(); }
  if (f === 'moustache') path(() => { g.moveTo(cx, hy + R * 0.28); g.quadraticCurveTo(cx + R * 0.5, hy + R * 0.22, cx + R * 0.52, hy + R * 0.5); g.quadraticCurveTo(cx + R * 0.2, hy + R * 0.5, cx, hy + R * 0.42); g.quadraticCurveTo(cx - R * 0.2, hy + R * 0.5, cx - R * 0.52, hy + R * 0.5); g.quadraticCurveTo(cx - R * 0.5, hy + R * 0.22, cx, hy + R * 0.28); }, hair, 0.6);
  if (T('scarf') !== 'none') { path(() => g.roundRect(cx - R * 0.92, hy + R * 0.88, R * 1.84, R * 0.42, R * 0.2), T('scarf')); path(() => g.roundRect(cx + R * 0.2, hy + R * 1.1, R * 0.36, R * 0.95, R * 0.08), T('scarf')); }
  // hats
  const brim = (y: number, w2: number, k: number, c: string) => path(() => g.ellipse(cx, hy + y * R, w2 * R, k * R, 0, 0, 7), c);
  if (hat === 'flat cap') { path(() => { g.moveTo(cx - R * 1.05, hy - R * 0.42); g.bezierCurveTo(cx - R * 1.1, hy - R * 1.4, cx + R * 1.2, hy - R * 1.35, cx + R * 1.05, hy - R * 0.42); g.closePath(); }, hc); path(() => { g.moveTo(cx - R * 0.8, hy - R * 0.44); g.quadraticCurveTo(cx, hy - R * 0.12, cx + R * 1.25, hy - R * 0.34); g.lineTo(cx + R, hy - R * 0.5); g.closePath(); }, hc); }
  if (hat === 'bowler') { path(() => { g.arc(cx, hy - R * 0.5, R * 0.86, Math.PI, 0); g.closePath(); }, hc); brim(-0.5, 1.25, 0.17, hc); }
  if (hat === 'beanie') { path(() => { g.arc(cx, hy - R * 0.36, R * 0.98, Math.PI, 0); g.closePath(); }, hc); path(() => g.roundRect(cx - R * 1.06, hy - R * 0.58, R * 2.12, R * 0.32, R * 0.14), T('scarf') === 'none' ? '#CAAB8F' : T('scarf')); path(() => g.arc(cx, hy - R * 1.4, R * 0.2, 0, 7), PORCELAIN); }
  if (hat === 'ushanka') { for (const s of [-1, 1]) path(() => g.roundRect(cx + s * R * 1.0 - R * 0.2, hy - R * 0.6, R * 0.4, R * 1.15, R * 0.18), '#A58A6C'); path(() => g.roundRect(cx - R * 1.02, hy - R * 1.25, R * 2.04, R * 0.8, R * 0.3), hc); path(() => g.roundRect(cx - R * 1.08, hy - R * 0.72, R * 2.16, R * 0.4, R * 0.18), '#A58A6C'); }
  if (hat === 'top hat') { path(() => g.rect(cx - R * 0.68, hy - R * 1.62, R * 1.36, R * 1.1), hc); path(() => g.rect(cx - R * 0.69, hy - R * 0.8, R * 1.38, R * 0.22), '#C9A25C'); brim(-0.54, 1.12, 0.14, hc); }
  if (hat === 'headscarf') path(() => { g.arc(cx, hy, R * 1.12, Math.PI * 0.8, Math.PI * 2.2); g.quadraticCurveTo(cx + R * 0.75, hy - R * 0.55, cx, hy - R * 0.55); g.quadraticCurveTo(cx - R * 0.75, hy - R * 0.55, cx - R * 0.9, hy + R * 0.65); }, hc);
  if (hat === 'beret') path(() => g.ellipse(cx + R * 0.15, hy - R * 0.82, R * 1.12, R * 0.4, 0.12, 0, 7), hc);
  if (hat === 'straw hat') { path(() => { g.arc(cx, hy - R * 0.5, R * 0.72, Math.PI, 0); g.closePath(); }, '#D9B36A'); brim(-0.5, 1.4, 0.2, '#D9B36A'); }
}

export interface Spot { x: number; z: number }
/** 1 draw call per sheet. People close to the camera get bigger pictures. `spots` go from near to far. */
export function makeCrowdMesh(people: Person[], spots: Spot[], groundY: number, height = 1.55) {
  const root = new THREE.Group(), sheets: { im: THREE.InstancedMesh; from: number; n: number }[] = [], A = 4096;
  const blob = new THREE.InstancedMesh(new THREE.CircleGeometry(0.3, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.36, depthWrite: false }), people.length); blob.frustumCulled = false; root.add(blob);
  for (let from = 0, cols = 12; from < people.length; cols = cols === 12 ? 20 : 40) {
    const cw = Math.floor(A / cols), ch = Math.floor(cw * 1.6), rows = Math.floor(A / ch), n = Math.min(cols * rows, people.length - from), [cc, g] = canvas(A, A), cell = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const x = (i % cols) * cw, y = Math.floor(i / cols) * ch; g.save(); g.translate(x + 2, y + 2); g.beginPath(); g.rect(0, 0, cw - 4, ch - 4); g.clip(); drawPerson(g, cw - 4, ch - 4, people[from + i]); g.restore(); cell.set([x / A, 1 - (y + ch) / A, cw / A, ch / A], i * 4); }
    const geo = new THREE.PlaneGeometry(height / 1.6, height).translate(0, height / 2, 0); geo.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 4));
    const m = new THREE.MeshStandardMaterial({ map: texture(cc), alphaTest: 0.5, alphaToCoverage: true, roughness: 0.9 });
    m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('void main() {', 'attribute vec4 cell;\nvoid main() {').replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = uv*cell.zw+cell.xy;'); };
    const im = new THREE.InstancedMesh(geo, m, n); im.frustumCulled = false; root.add(im); sheets.push({ im, from, n }); from += n;
  }
  const o = new THREE.Object3D();
  /** Everybody breathes, sways and hops at their own time and speed. */
  function update(f: number) {
    for (const { im, from, n } of sheets) { for (let i = 0; i < n; i++) { const p = people[from + i], s = spots[from + i], b = Math.sin(f * p.pace + p.phase); o.position.set(s.x, groundY + Math.max(0, Math.sin(f * p.pace * 2.1 + p.phase * 3)) ** 6 * 0.09, s.z); o.rotation.set(0, 0, b * 0.035); o.scale.set(p.wide, p.tall * (1 + b * 0.012), 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } im.instanceMatrix.needsUpdate = true; }
    people.forEach((_, i) => { o.position.set(spots[i].x, groundY + 0.012, spots[i].z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix(); blob.setMatrixAt(i, o.matrix); }); blob.instanceMatrix.needsUpdate = true;
  }
  return { root, update };
}
/** Rows that fill the camera's view from near to far, so all of them can be seen. */
export function fillView(n: number, cam: { z: number; from: number; gap: number; halfTan: number; step: number }) {
  const spots: Spot[] = [], rowOf: number[] = [], rows: number[][] = [], r = mulberry32(99);
  for (let j = 0; spots.length < n; j++) { const d = cam.from + j * cam.gap, half = d * cam.halfTan, k = Math.max(2, Math.floor((half * 2) / cam.step)); rows.push([]); for (let i = 0; i < k && spots.length < n; i++) { rows[j].push(spots.length); rowOf.push(j); spots.push({ x: ((i + 0.5 + (j % 2 ? 0.22 : -0.22) + (r() - 0.5) * 0.3) / k - 0.5) * half * 2, z: cam.z - d + (r() - 0.5) * 0.2 }); } }
  const neighbours = (i: number) => { const j = rowOf[i], out = i && rowOf[i - 1] === j ? [i - 1] : []; if (j) out.push(...[...rows[j - 1]].sort((a, b) => Math.abs(spots[a].x - spots[i].x) - Math.abs(spots[b].x - spots[i].x)).slice(0, 3)); return out; };
  return { spots, neighbours };
}
