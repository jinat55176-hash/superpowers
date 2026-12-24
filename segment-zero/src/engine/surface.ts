// Detailed painted surfaces. Colour and relief are painted together, so a plank gap, a mortar
// line or a paint chip is not only darker: it also catches the light.
import * as THREE from 'three';
import { clamp, mulberry32 } from './math.ts';
import { canvas, texture, type Ctx } from './paint.ts';

export type SurfaceKind = 'wood' | 'paint' | 'stone' | 'snow' | 'cloth';
const S = 1024;
const shade = (c: string, k: number) => { const x = new THREE.Color(c); x.offsetHSL(0, 0, k); return `#${x.getHexString()}`; };

export function surface(kind: SurfaceKind, base: string, seed: number, o: { parts?: number; repeat?: [number, number]; relief?: number; upright?: boolean } = {}) {
  const [cc, c] = canvas(S, S), [hc, h] = canvas(S, S), r = mulberry32(seed), R = (a: number, b: number) => a + (b - a) * r();
  c.fillStyle = base; c.fillRect(0, 0, S, S); h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
  c.lineCap = h.lineCap = 'round';
  const both = (fc: string, fh: string, draw: (g: Ctx) => void) => { c.fillStyle = c.strokeStyle = fc; draw(c); h.fillStyle = h.strokeStyle = fh; draw(h); };
  /** Large soft stains first: they stop a wall from looking flat. */
  const stains = (n: number, dark: string, light: string, a: number) => { for (let i = 0; i < n; i++) { const x = r() * S, y = r() * S, q = R(40, 260), g = c.createRadialGradient(x, y, 0, x, y, q), k = r() < 0.55 ? dark : light; g.addColorStop(0, `rgba(${k},${a * R(0.4, 1)})`); g.addColorStop(1, `rgba(${k},0)`); c.fillStyle = g; c.fillRect(x - q, y - q, q * 2, q * 2); } };
  const speckle = (n: number, dark: string, light: string) => { for (let i = 0; i < n; i++) { c.fillStyle = r() < 0.6 ? `rgba(${dark},${R(0.05, 0.3)})` : `rgba(${light},${R(0.05, 0.25)})`; const q = R(0.5, 2.4); c.fillRect(r() * S, r() * S, q, q); } };

  if (kind === 'wood') {
    const n = o.parts ?? 7, w = S / n;
    c.save(); h.save(); if (!o.upright) for (const g of [c, h]) { g.translate(S, 0); g.rotate(Math.PI / 2); }
    for (let i = 0; i < n; i++) {
      const x = i * w; c.fillStyle = shade(base, R(-0.055, 0.055)); c.fillRect(x, 0, w, S);
      for (let k = 0; k < 46; k++) { // long wavy grain
        const gx = x + R(4, w - 4), a = R(2, 9), p = R(0, 6), dark = r() < 0.68;
        both(dark ? `rgba(28,14,10,${R(0.12, 0.42)})` : `rgba(255,214,160,${R(0.05, 0.2)})`, dark ? `rgba(70,70,70,${R(0.2, 0.6)})` : `rgba(180,180,180,${R(0.1, 0.4)})`, (g) => { g.lineWidth = 1 + (k % 4) * 0.7; g.beginPath(); for (let y = 0; y <= S; y += 32) g.lineTo(clamp(gx + Math.sin(y * 0.008 + p) * a, x + 2, x + w - 2), y); g.stroke(); });
      }
      for (let k = 0; k < 2; k++) { const kx = x + R(w * 0.3, w * 0.7), ky = r() * S; for (let q = 5; q > 0; q--) both(`rgba(30,14,10,${0.22 + 0.06 * (5 - q)})`, 'rgba(90,90,90,0.4)', (g) => { g.lineWidth = 2; g.beginPath(); g.ellipse(kx, ky, q * 3.4, q * 7, 0.1, 0, 7); g.stroke(); }); }
      both('rgba(18,9,8,0.9)', '#101010', (g) => g.fillRect(x - 3, 0, 6, S)); both('rgba(255,218,170,0.24)', '#d8d8d8', (g) => g.fillRect(x + 4, 0, 3, S)); // gap and lit edge
      for (const y of [46, S / 2, S - 46]) { both('rgba(20,12,12,0.8)', '#303030', (g) => { g.beginPath(); g.arc(x + w / 2, y, 7, 0, 7); g.fill(); }); both('rgba(255,225,180,0.5)', '#e8e8e8', (g) => { g.beginPath(); g.arc(x + w / 2 - 2, y - 2, 2.4, 0, 7); g.fill(); }); }
    }
    c.restore(); h.restore(); stains(26, '18,8,8', '255,190,120', 0.2); speckle(2600, '20,10,8', '255,220,170');
  }
  if (kind === 'paint') {
    stains(60, '16,10,16', '255,220,190', 0.2);
    for (let i = 0; i < 260; i++) { const y = r() * S, x = r() * S; c.strokeStyle = r() < 0.5 ? `rgba(255,235,215,${R(0.03, 0.1)})` : `rgba(14,8,12,${R(0.04, 0.14)})`; c.lineWidth = R(1, 5); c.beginPath(); c.moveTo(x, y); c.lineTo(x + R(-10, 10), y + R(60, 320)); c.stroke(); } // brush marks
    const n = o.parts ?? 6;
    for (let i = 0; i < n; i++) { const x = (i / n) * S; both('rgba(14,8,12,0.85)', '#101010', (g) => g.fillRect(x - 3, 0, 6, S)); both('rgba(255,226,196,0.26)', '#dcdcdc', (g) => g.fillRect(x + 4, 0, 3, S)); }
    for (let i = 0; i < 70; i++) { // chips: a pale rim, then bare rusty metal, then a drip
      const x = r() * S, y = r() * S, q = R(3, 15), pts = Array.from({ length: 8 }, (_, k): [number, number] => { const a = (k / 8) * 6.28, d = q * R(0.55, 1.3); return [x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8]; });
      const path = (g: Ctx) => { g.beginPath(); pts.forEach((p) => g.lineTo(...p)); g.closePath(); };
      const g1 = c.createLinearGradient(0, y, 0, y + q * 9); g1.addColorStop(0, 'rgba(150,74,34,0.55)'); g1.addColorStop(1, 'rgba(150,74,34,0)'); c.fillStyle = g1; c.fillRect(x - q * 0.35, y, q * 0.7, q * 9);
      both('rgba(255,220,180,0.55)', '#b0b0b0', (g) => { path(g); g.lineWidth = 3; g.stroke(); }); both(r() < 0.6 ? '#6E3A22' : '#4A4148', '#404040', (g) => { path(g); g.fill(); });
    }
    for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S, a = R(-0.6, 0.6), l = R(20, 130); both(`rgba(255,235,215,${R(0.12, 0.4)})`, '#505050', (g) => { g.lineWidth = R(0.8, 2); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }); }
    speckle(3000, '12,8,12', '255,230,205');
    const soot = c.createLinearGradient(0, S * 0.55, 0, S); soot.addColorStop(0, 'rgba(20,14,18,0)'); soot.addColorStop(1, 'rgba(20,14,18,0.45)'); c.fillStyle = soot; c.fillRect(0, S * 0.55, S, S * 0.45);
  }
  if (kind === 'stone') {
    both('#2C2426', '#0c0c0c', (g) => g.fillRect(0, 0, S, S));
    const rows = o.parts ?? 7, rh = S / rows;
    for (let j = 0; j < rows; j++) {
      let x = -R(0, 120); const first = x; void first;
      while (x < S) {
        const w = R(110, 250), y = j * rh, col = shade(base, R(-0.07, 0.06)), g1 = c.createLinearGradient(0, y, 0, y + rh); g1.addColorStop(0, shade(col, 0.055)); g1.addColorStop(1, shade(col, -0.05));
        c.fillStyle = g1; c.beginPath(); c.roundRect(x + 5, y + 5, w - 10, rh - 10, 12); c.fill(); h.fillStyle = '#909090'; h.beginPath(); h.roundRect(x + 5, y + 5, w - 10, rh - 10, 12); h.fill();
        both('rgba(255,226,196,0.35)', '#e0e0e0', (g) => { g.lineWidth = 3; g.beginPath(); g.moveTo(x + 14, y + 8); g.lineTo(x + w - 16, y + 8); g.stroke(); });
        for (let k = 0; k < 26; k++) { const px = x + R(14, w - 14), py = y + R(14, rh - 14), q = R(1, 7); both(r() < 0.6 ? `rgba(20,14,20,${R(0.1, 0.4)})` : `rgba(255,232,210,${R(0.06, 0.2)})`, r() < 0.7 ? '#585858' : '#b0b0b0', (g) => { g.beginPath(); g.ellipse(px, py, q * 1.5, q, r() * 0, 0, 7); g.fill(); }); }
        if (r() < 0.3) { let px = x + R(20, w - 20), py = y + 8; const pts: [number, number][] = [[px, py]]; for (let k = 0; k < 6; k++) pts.push([(px += R(-14, 14)), (py += rh / 8)]); both('rgba(18,10,16,0.75)', '#181818', (g) => { g.lineWidth = 2.6; g.beginPath(); pts.forEach((p) => g.lineTo(...p)); g.stroke(); }); }
        x += w;
      }
    }
    stains(40, '20,12,28', '255,196,130', 0.2); speckle(5000, '14,10,16', '255,232,205');
    for (let i = 0; i < 240; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '86,98,58' : '64,82,60'},${R(0.08, 0.32)})`; c.beginPath(); c.arc(r() * S, (Math.floor(r() * rows) + 1) * rh + R(-14, 4), R(2, 11), 0, 7); c.fill(); } // moss in the joints
  }
  if (kind === 'snow') {
    stains(90, '70,92,140', '255,255,255', 0.2);
    for (let i = 0; i < 80; i++) { const y = r() * S, x = r() * S, l = R(120, 420); both(`rgba(60,84,134,${R(0.05, 0.16)})`, '#686868', (g) => { g.lineWidth = R(3, 14); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y + R(-22, 22), x + l, y); g.stroke(); }); }
    for (let i = 0; i < 1500; i++) both(r() < 0.5 ? `rgba(255,255,255,${R(0.2, 0.7)})` : `rgba(50,72,120,${R(0.1, 0.35)})`, r() < 0.5 ? '#c0c0c0' : '#606060', (g) => { g.beginPath(); g.arc(r() * S, r() * S, R(0.6, 2.4), 0, 7); g.fill(); });
  }
  if (kind === 'cloth') {
    for (let y = 0; y < S; y += 4) { c.fillStyle = `rgba(20,4,8,${0.08 + 0.05 * (y % 8)})`; c.fillRect(0, y, S, 1.5); }
    const n = o.parts ?? 5, d = S / n;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = (i + (j % 2) / 2) * d, y = j * d; both('rgba(255,190,96,0.34)', '#b8b8b8', (g) => { for (let k = 0; k < 4; k++) { g.save(); g.translate(x, y); g.rotate((k * Math.PI) / 2); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(d * 0.18, -d * 0.1, d * 0.14, -d * 0.3, 0, -d * 0.36); g.bezierCurveTo(-d * 0.14, -d * 0.3, -d * 0.18, -d * 0.1, 0, 0); g.fill(); g.restore(); } g.lineWidth = 4; g.beginPath(); g.arc(x, y, d * 0.42, 0, 7); g.stroke(); }); }
    stains(24, '20,2,8', '255,150,110', 0.2);
  }
  const map = texture(cc), bumpMap = texture(hc, false);
  for (const t of [map, bumpMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (o.repeat) t.repeat.set(...o.repeat); }
  return { map, bumpMap, bumpScale: o.relief ?? { wood: 2.2, paint: 1.4, stone: 4, snow: 1.6, cloth: 1 }[kind] };
}

/** Needle strokes for the pines. White-based, so the vertex colour (tree or snow) shows through. */
export function needles(seed: number) {
  const [cc, c] = canvas(512, 512), r = mulberry32(seed); c.fillStyle = '#dcdcdc'; c.fillRect(0, 0, 512, 512); c.lineCap = 'round';
  for (let i = 0; i < 2600; i++) { const x = r() * 512, y = r() * 512, l = 10 + r() * 26, k = r(); c.strokeStyle = k < 0.55 ? `rgba(20,30,50,${0.12 + r() * 0.3})` : `rgba(255,255,255,${0.25 + r() * 0.6})`; c.lineWidth = 1.5 + r() * 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 12, y + l); c.stroke(); }
  const g = c.createLinearGradient(0, 330, 0, 512); g.addColorStop(0, 'rgba(10,16,34,0)'); g.addColorStop(1, 'rgba(10,16,34,0.5)'); c.fillStyle = g; c.fillRect(0, 330, 512, 182);
  const t = texture(cc); t.wrapS = THREE.RepeatWrapping; t.repeat.set(2, 1); return t;
}
/** Hanging cloth with real folds. Bottom edge at y = 0. */
export function curtain(w: number, h: number, folds: number, depth: number) {
  const g = new THREE.PlaneGeometry(w, h, folds * 10, 6).translate(0, h / 2, 0), a = g.attributes.position;
  for (let i = 0; i < a.count; i++) { const u = a.getX(i) / w + 0.5, v = a.getY(i) / h; a.setZ(i, Math.sin(u * folds * 6.283) * depth * (1.15 - 0.45 * v)); }
  g.computeVertexNormals(); return g;
}
