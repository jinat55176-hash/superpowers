import { clamp, FPS, lerp } from './math.ts';

export type Viseme = 'REST' | 'MBP' | 'AA' | 'EE' | 'OO' | 'FV' | 'LTH' | 'SMIRK';
export interface VisemeSpan { v: Viseme; start: number; end: number }
export interface Word { id: number; line: number; text: string; start: number; end: number; visemes: VisemeSpan[] }
export interface Cue { type: string; word: string; line: number; wordId: number; start: number; value?: string | number; sfx?: string }
export type Speaker = 'hero' | 'clock' | 'narrator';
export interface Timing { fps: number; speakers: Record<string, string>; duration: number; frames: number; source: string; words: Word[]; cues: Cue[] }

export const toFrame = (sec: number) => Math.round(sec * FPS);
export const lineStart = (t: Timing, line: number) => {
  const w = t.words.find((x) => x.line === line);
  if (!w) throw new Error(`No words for line ${line}`);
  return toFrame(w.start);
};
export const cues = (t: Timing, type: string) => t.cues.filter((c) => c.type === type);
export function cueFrame(t: Timing, line: number, type: string) {
  const c = t.cues.find((x) => x.line === line && x.type === type);
  if (!c) throw new Error(`Line ${line} has no "${type}" cue`);
  return toFrame(c.start);
}

// ---- captions: 1-3 words, never across a sentence or a shot ------------------------------
export interface Chunk { text: string; from: number; to: number; line: number }
export function captionChunks(t: Timing): Chunk[] {
  const groups: Word[][] = [];
  let g: Word[] = [];
  const flush = () => { if (g.length) groups.push(g); g = []; };
  for (const w of t.words) {
    const long = [...g, w].map((x) => x.text).join(' ').length > 17;
    if (g.length && (g[0].line !== w.line || g.length === 3 || long)) flush();
    g.push(w);
    if (/[.!?:,;]$/.test(w.text)) flush();
  }
  flush();
  return groups.map((ws, i) => {
    const next = groups[i + 1]?.[0];
    const end = toFrame(ws.at(-1)!.end) + 10;
    return { text: ws.map((x) => x.text).join(' '), line: ws[0].line, from: toFrame(ws[0].start), to: next ? Math.min(toFrame(next.start), end) : end };
  });
}

// ---- lip sync: 8 mouth shapes as numbers, averaged over 3 frames so they blend -----------
export interface Mouth { w: number; h: number; teeth: number; tongue: number; curl: number }
export const MOUTHS: Record<Viseme, Mouth> = {
  REST:  { w: 0.34, h: 0.00, teeth: 0, tongue: 0, curl: 0 },
  MBP:   { w: 0.28, h: 0.00, teeth: 0, tongue: 0, curl: 0 },
  AA:    { w: 0.30, h: 0.30, teeth: 0, tongue: 0.3, curl: 0 },
  EE:    { w: 0.46, h: 0.11, teeth: 1, tongue: 0, curl: 0.1 },
  OO:    { w: 0.17, h: 0.20, teeth: 0, tongue: 0, curl: 0 },
  FV:    { w: 0.32, h: 0.08, teeth: 1, tongue: 0, curl: 0 },
  LTH:   { w: 0.30, h: 0.17, teeth: 0.4, tongue: 1, curl: 0 },
  SMIRK: { w: 0.40, h: 0.00, teeth: 0, tongue: 0, curl: 1 },
};
/** Only the character who speaks this line moves its mouth. */
export function visemeAt(t: Timing, frame: number, who: Speaker): Viseme {
  const s = frame / FPS;
  const w = t.words.find((x) => s >= x.start && s < x.end && t.speakers[x.line] === who);
  return w?.visemes.find((v) => s >= v.start && s < v.end)?.v ?? 'REST';
}
export function mouthAt(t: Timing, frame: number, who: Speaker): Mouth {
  const m = { w: 0, h: 0, teeth: 0, tongue: 0, curl: 0 };
  for (const d of [-1, 0, 1]) {
    const k = MOUTHS[visemeAt(t, frame + d, who)];
    for (const key of Object.keys(m) as (keyof Mouth)[]) m[key] += k[key] / 3;
  }
  return m;
}
export const mixMouth = (a: Mouth, b: Mouth, k: number): Mouth => {
  const t = clamp(k);
  return { w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t), teeth: lerp(a.teeth, b.teeth, t), tongue: lerp(a.tongue, b.tongue, t), curl: lerp(a.curl, b.curl, t) };
};
