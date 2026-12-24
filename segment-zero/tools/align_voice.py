"""A real voice recording -> out/audio/voice.wav (about 60 s) + out/audio/aligned.json (time of every word).
  python3 tools/align_voice.py RECORDING [--seconds 58.6]
Then: npm run timing -- --aligned out/audio/aligned.json
Long pauses get shorter first; only the rest is done by speaking speed (pitch stays the same).
Works offline: the speech model is inside the pocketsphinx package. English only."""
import argparse, json, re, sys, wave
from pathlib import Path
import numpy as np
from ff import run

ROOT = Path(__file__).resolve().parent.parent; A = ROOT / "out/audio"; A.mkdir(parents=True, exist_ok=True); SR = 48000
p = argparse.ArgumentParser(); p.add_argument("recording"); p.add_argument("--seconds", type=float, default=58.6); a = p.parse_args()
script = json.loads((ROOT / "data/script.json").read_text())
words = [w for l in script["lines"] for w in l["text"].split()]; norm = lambda w: re.sub(r"[^a-z0-9']", "", w.lower())

def read(path):
    with wave.open(str(path)) as f: return np.frombuffer(f.readframes(f.getnframes()), "<i2").astype(np.float64) / 32768
def write(path, x, sr=SR):
    with wave.open(str(path), "wb") as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(sr); f.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())

run(["-i", a.recording, "-ac", 1, "-ar", SR, "-c:a", "pcm_s16le", A / "_in.wav"]); x = read(A / "_in.wav")
hop = SR // 100; lvl = np.sqrt(np.convolve(x**2, np.ones(hop * 2) / (hop * 2), "same"))[::hop]; loud = lvl > 10 ** (-38 / 20) * max(1e-6, np.percentile(lvl, 95)) / 0.12
on = np.flatnonzero(loud); x = x[max(0, on[0] - 4) * hop:(on[-1] + 12) * hop]; loud = loud[max(0, on[0] - 4):on[-1] + 12]
gaps, i = [], 0  # quiet stretches of at least 0.2 s
while i < len(loud):
    j = i
    while j < len(loud) and not loud[j]: j += 1
    if j - i >= 20: gaps.append((i, j))
    i = max(j, i + 1)
over = len(x) / SR - a.seconds; room = sum((j - i) / 100 - 0.16 for i, j in gaps)
keep = float(np.clip(1 - over / max(room, 1e-6), 0.55, 1))  # pauses keep at least 55% of what is above 0.16 s
out, at, fade = [], 0, int(0.008 * SR)
for i, j in gaps:
    cut = int(((j - i) / 100 - 0.16) * (1 - keep) * SR); m = (i + j) // 2 * hop; l, r = x[at:m - cut // 2].copy(), m + cut - cut // 2
    if cut > fade: l[-fade:] = l[-fade:] * np.linspace(1, 0, fade) + x[r - fade:r] * np.linspace(0, 1, fade); out.append(l); at = r
x = np.concatenate([*out, x[at:]]); speed = len(x) / SR / a.seconds
if not 0.85 <= speed <= 1.25: sys.exit(f"The voice needs {speed:.2f}x speed to fit {a.seconds} s. Read it again {'faster' if speed > 1 else 'slower'}, or change the script.")
write(A / "_fit.wav", x); run(["-i", A / "_fit.wav", "-af", f"atempo={speed:.4f}", "-c:a", "pcm_s16le", "-ar", SR, A / "voice.wav"])

from pocketsphinx import Decoder
run(["-i", A / "voice.wav", "-ar", 16000, "-c:a", "pcm_s16le", A / "_16k.wav"]); pcm = (read(A / "_16k.wav") * 32767).astype("<i2").tobytes()
d = Decoder(samprate=16000, loglevel="ERROR", beam=1e-80, wbeam=1e-60, pbeam=1e-80)
for w, ph in script.get("pronounce", {}).items(): d.add_word(norm(w), re.sub(r"\d", "", ph), True)
missing = sorted({norm(w) for w in words if d.lookup_word(norm(w)) is None})
if missing: sys.exit(f"Unknown words: {missing}. Add their sounds under \"pronounce\" in data/script.json.")
d.set_align_text(" ".join(norm(w) for w in words)); d.start_utt(); d.process_raw(pcm, full_utt=True); d.end_utt()
seg = [(re.sub(r"\(\d+\)", "", s.word), s.start_frame / 100, (s.end_frame + 1) / 100) for s in d.seg() or []]; seg = [s for s in seg if not re.match(r"[<\[+(]", s[0])]
if [s[0] for s in seg] != [norm(w) for w in words]: sys.exit("The voice does not follow data/script.json. Read the script word for word.")
out = [dict(word=w, start=round(s, 3), end=round(max(e, s + 0.05), 3)) for w, (_, s, e) in zip(words, seg)]
(A / "aligned.json").write_text(json.dumps(out, indent=0)); [(A / n).unlink() for n in ("_in.wav", "_fit.wav", "_16k.wav")]
print(f"voice.wav {len(pcm) / 32000:.2f} s, {len(words)} words, speed {speed:.2f}x, pauses kept {keep:.0%}")
