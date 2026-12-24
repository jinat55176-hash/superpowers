// Builds data/word_timing.json, the ONE clock for captions, lip sync, gags, camera and SFX.
//   node tools/make_timing.mjs                     -> estimated timing (no voice yet)
//   node tools/make_timing.mjs --aligned FILE.json -> real timing from your recorded voice
// FILE.json: [{"word":"This","start":0.05,"end":0.21}, ...] or {"words":[...]} or
// Whisper-style {"segments":[{"words":[...]}]}. Words must follow data/script.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dictionary } from 'cmu-pronouncing-dictionary';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FPS = 40;
const TAIL = 1.4; // seconds held after the last word (end card)
const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
const script = JSON.parse(fs.readFileSync(path.join(root, 'data/script.json'), 'utf8'));
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9']/g, '');

// ARPAbet phoneme -> mouth shape (8 visemes: REST MBP AA EE OO FV LTH SMIRK)
const VISEME = {
  M: 'MBP', B: 'MBP', P: 'MBP', F: 'FV', V: 'FV', L: 'LTH', TH: 'LTH', DH: 'LTH',
  AA: 'AA', AE: 'AA', AH: 'AA', AO: 'AA', AW: 'AA', AY: 'AA',
  EH: 'EE', EY: 'EE', IH: 'EE', IY: 'EE', S: 'EE', Z: 'EE', T: 'EE', D: 'EE', N: 'EE', Y: 'EE',
  OW: 'OO', OY: 'OO', UH: 'OO', UW: 'OO', W: 'OO', R: 'OO', ER: 'OO', SH: 'OO', CH: 'OO', JH: 'OO', ZH: 'OO',
  K: 'AA', G: 'AA', NG: 'EE', HH: 'AA',
};
const LETTER = { m: 'M', b: 'B', p: 'P', f: 'F', v: 'V', l: 'L', a: 'AE', e: 'EH', i: 'IH', o: 'OW', u: 'UW' };
function phonemes(word) {
  const hit = script.pronounce?.[norm(word)] ?? dictionary[norm(word)];
  if (hit) return hit.split(' ').map((p) => p.replace(/\d/g, ''));
  const guess = [...norm(word)].map((c) => LETTER[c]).filter(Boolean);
  console.warn(`! "${word}" is not in the dictionary, guessing its mouth shapes`);
  return guess.length ? guess : ['AH'];
}
const isVowel = (p) => 'AEIOU'.includes(p[0]);

const words = [];
for (const line of script.lines)
  for (const text of line.text.split(/\s+/))
    words.push({ id: words.length + 1, line: line.id, text, ph: phonemes(text) });

const alignedPath = arg('--aligned');
if (alignedPath) {
  const raw = JSON.parse(fs.readFileSync(path.resolve(root, alignedPath), 'utf8'));
  const list = (Array.isArray(raw) ? raw : raw.words ?? raw.segments.flatMap((s) => s.words))
    .map((w) => ({ t: norm(w.word ?? w.text), start: +w.start, end: +w.end })).filter((w) => w.t);
  words.forEach((w, i) => {
    const a = list[i];
    if (!a || a.t !== norm(w.text)) {
      console.error(`Voice and script differ at word ${w.id}: script "${w.text}", voice "${a?.t ?? '(missing)'}"`);
      process.exit(1);
    }
    w.start = a.start; w.end = a.end;
  });
  if (list.length > words.length) {
    console.error(`The voice has ${list.length - words.length} extra word(s) after the script ends`);
    process.exit(1);
  }
} else {
  const target = +(arg('--seconds') ?? 60) - TAIL;
  const cost = (w) => w.ph.reduce((s, p) => s + (isVowel(p) ? 1.5 : 0.8), 0.6);
  const gap = (w) => (/[.!?:]$/.test(w.text) ? 3.2 : /[,;]$/.test(w.text) ? 1.8 : 0);
  const k = target / words.reduce((s, w) => s + cost(w) + gap(w), 0);
  let t = 0.05;
  for (const w of words) { w.start = t; w.end = t + cost(w) * k; t = w.end + gap(w) * k; }
}
words.forEach((w, i) => {
  if (!(w.end > w.start) || (i && w.start < words[i - 1].end - 0.02)) {
    console.error(`Bad timing at word ${w.id} "${w.text}": ${w.start} -> ${w.end}`); process.exit(1);
  }
});

const r3 = (n) => Math.round(n * 1000) / 1000;
const cues = [];
for (const line of script.lines) for (const c of line.cues ?? []) {
  const w = words.find((x) => x.line === line.id && norm(x.text) === norm(c.word));
  if (!w) { console.error(`Line ${line.id}: cue word "${c.word}" is not in the line`); process.exit(1); }
  cues.push({ ...c, line: line.id, wordId: w.id, start: r3(w.start) });
}
const duration = Math.ceil((words.at(-1).end + TAIL) * FPS) / FPS;
const out = {
  fps: FPS, speakers: Object.fromEntries(script.lines.map((l) => [l.id, l.speaker ?? script.speaker ?? 'hero'])), duration, frames: Math.round(duration * FPS), source: alignedPath ? 'aligned' : 'estimated', cues,
  words: words.map((w) => {
    const total = w.ph.reduce((s, p) => s + (isVowel(p) ? 1.5 : 0.8), 0);
    let t = w.start;
    const visemes = w.ph.map((p) => {
      const d = ((isVowel(p) ? 1.5 : 0.8) / total) * (w.end - w.start);
      const v = { v: VISEME[p] ?? 'EE', start: r3(t), end: r3(t + d) };
      t += d; return v;
    });
    return { id: w.id, line: w.line, text: w.text, start: r3(w.start), end: r3(w.end), visemes };
  }),
};
fs.writeFileSync(path.join(root, 'data/word_timing.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`${words.length} words, ${script.lines.length} lines, ${cues.length} cues, ${duration}s = ${out.frames} frames (${out.source})`);
if (words.length < 150 || words.length > 180) console.warn('! Target is 150-180 words for a 60 s short');
const perLine = script.lines.map((l) => words.find((w) => w.line === l.id).start).concat(duration);
perLine.slice(1).forEach((e, i) => { if (e - perLine[i] > 6) console.warn(`! Line ${i + 1} lasts ${(e - perLine[i]).toFixed(1)} s, split it or trim it`); });
