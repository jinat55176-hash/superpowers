import * as THREE from 'three';
import { mulberry32 } from './math.ts';
import { INK } from './presets.ts';
export type Ctx = CanvasRenderingContext2D;

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')!] as const;
}
export function texture(c: HTMLCanvasElement, color = true) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
export function paint(w: number, h: number, draw: (g: Ctx) => void) {
  const [c, g] = canvas(w, h);
  g.lineJoin = g.lineCap = 'round';
  draw(g);
  return texture(c);
}
export function inked(g: Ctx, fill: string, width: number) {
  g.fillStyle = fill; g.fill(); g.strokeStyle = INK; g.lineWidth = width; g.stroke();
}

/** Painted steel / wood: colour drift, scratches, soot at the bottom, rust under each rivet row. */
export function weathered(base: string, seed: number, o: { panels?: number; rust?: number; planks?: boolean } = {}) {
  const [c, g] = canvas(512, 512), r = mulberry32(seed);
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(20,14,16,${0.02 + r() * 0.05})` : `rgba(255,232,200,${0.01 + r() * 0.035})`;
    const s = 6 + r() * 60; g.beginPath(); g.ellipse(r() * 512, r() * 512, s, s * (o.planks ? 0.08 : 0.5), 0, 0, 7); g.fill();
  }
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = r() < 0.6 ? 'rgba(255,235,205,0.13)' : 'rgba(20,14,16,0.25)'; g.lineWidth = 0.6 + r() * 1.4;
    const x = r() * 512, y = r() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * (o.planks ? 4 : 50)); g.stroke();
  }
  const n = o.panels ?? 0;
  for (let i = 0; i <= n; i++) if (n) {
    const p = (i / n) * 512;
    g.strokeStyle = 'rgba(24,18,20,0.75)'; g.lineWidth = 4; g.beginPath();
    if (o.planks) { g.moveTo(0, p); g.lineTo(512, p); } else { g.moveTo(p, 0); g.lineTo(p, 512); }
    g.stroke();
  }
  for (let i = 0; i < (o.rust ?? 0); i++) {
    const x = r() * 512, y = r() * 380, h = 30 + r() * 110, gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, 'rgba(150,78,40,0.5)'); gr.addColorStop(1, 'rgba(150,78,40,0)');
    g.fillStyle = gr; g.fillRect(x, y, 2 + r() * 6, h);
  }
  const soot = g.createLinearGradient(0, 300, 0, 512);
  soot.addColorStop(0, 'rgba(24,18,20,0)'); soot.addColorStop(1, 'rgba(24,18,20,0.42)');
  if (!o.planks) { g.fillStyle = soot; g.fillRect(0, 300, 512, 212); }
  const t = texture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function glowTexture() {
  return paint(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  });
}

/** Text plate with real, readable words. The font must be loaded before the engine starts. */
export function plate(lines: { text: string; size: number; color?: string }[], w: number, h: number, bg: string, border = INK) {
  return paint(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = border; g.lineWidth = h * 0.035; g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h - h * 0.1);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const total = lines.reduce((s, l) => s + l.size * 1.15, 0); let y = h / 2 - total / 2;
    for (const l of lines) {
      let size = l.size; g.font = `${size}px "Alfa Slab One"`;
      const mw = g.measureText(l.text).width, room = w - h * 0.24; if (mw > room) { size *= room / mw; g.font = `${size}px "Alfa Slab One"`; }
      g.fillStyle = l.color ?? INK; y += l.size * 0.575; g.fillText(l.text, w / 2, y); y += l.size * 0.575;
    }
  });
}
