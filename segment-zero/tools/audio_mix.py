"""Voice + synthesised SFX + soft pad -> out/audio/mix.wav at -14 LUFS / -1 dBTP.
Every SFX starts on its word in data/word_timing.json. Nothing plays without a cue.
Put your own recording at out/audio/voice.wav; own music (optional) at out/audio/music.wav."""
import json, re, sys, wave
from pathlib import Path
import numpy as np
from ff import run

ROOT = Path(__file__).resolve().parent.parent; A = ROOT / "out/audio"; A.mkdir(parents=True, exist_ok=True)
SR = 48000; T = json.loads((ROOT / "data/word_timing.json").read_text()); N = int(T["duration"] * SR); rng = np.random.default_rng(7)
if not (A / "voice.wav").exists(): sys.exit("Missing out/audio/voice.wav: record it, or run: npm run scratch")

def tt(sec): return np.arange(int(sec * SR)) / SR
def noise(sec, lo, hi):
    n = int(sec * SR); f = np.fft.rfft(rng.standard_normal(n)); q = np.fft.rfftfreq(n, 1 / SR)
    f *= np.exp(-((q / hi) ** 4)) * (1 - np.exp(-((q / lo) ** 4))); x = np.fft.irfft(f, n); return x / np.abs(x).max()
def env(x, a, r):
    e = np.ones(len(x)); a = int(a * SR); r = min(int(r * SR), len(x)); e[:a] = np.linspace(0, 1, a); e[-r:] *= np.linspace(1, 0, r) ** 2; return x * e
def ring(freqs, sec, decay): t = tt(sec); return sum(np.sin(2 * np.pi * f * t) * np.exp(-t * decay * (1 + i * .4)) / (i + 1) for i, f in enumerate(freqs))

sfx = np.zeros((N, 2)); bed = np.zeros((N, 2))
def put(dst, x, at, gain, pan=0.0):
    i = int(at * SR); x = x[: max(0, N - i)]
    dst[i:i + len(x), 0] += x * gain * (1 - max(0, pan)); dst[i:i + len(x), 1] += x * gain * (1 + min(0, pan))
cue = lambda kind, line=None: [c for c in T["cues"] if c["type"] == kind and (line is None or c["line"] == line)]
calm = [c["start"] for c in cue("calm")] + [c["start"] + .15 for c in cue("button")]
until = lambda s: min([x for x in calm if x > s] + [T["duration"]])

for c in T["cues"]:
    s, k = c["start"], c.get("sfx")
    if k == "tick":
        for i in range(int((until(s) - s) / .4)): put(sfx, ring([1900, 2850], .08, 60), s + i * .4, .25, .3)
    elif k == "bell":
        for i in range(int((until(s) - s) / .065)): put(sfx, ring([2350 + 260 * (i % 2), 3920, 5230], .12, 26), s + i * .065, .11, .3)
    elif k == "brake":
        d = min(2.6, until(s) - s); t = tt(d); sq = np.sin(2 * np.pi * (2300 * t - 170 * t * t) + 3 * np.sin(2 * np.pi * 31 * t)) * .35 + noise(d, 1500, 6000) * .6; put(sfx, env(sq, .12, d * .6), s, .3)
    elif k == "horn":
        t = tt(1.0); put(sfx, env(sum(np.sign(np.sin(2 * np.pi * f * t)) * .16 + np.sin(2 * np.pi * f * t) * .3 for f in (311, 370, 415, 494)), .05, .3), s + .12, .3, -.2)
    elif k == "clank": put(sfx, ring([420, 1130, 1870, 2960], .5, 11) + env(noise(.5, 900, 7000), .001, .1) * .5, s + .1, .34)
    elif k == "click": put(sfx, ring([760, 2100], .12, 45), s + .15, .6)
    if c["type"] == "sign": put(sfx, env(noise(.16, 300, 1800), .01, .14), s, .22, .35)
    if c["type"] == "exhaust":
        for i in range(6): put(sfx, env(noise(.3, 60, 500), .02, .25), s + i * .34, .3)

rumble = noise(T["duration"], 30, 130) * .5 + noise(T["duration"], 200, 900) * .06; g = np.ones(N)  # quieter while braking
for c in cue("brake"): a, b = int(c["start"] * SR), int(until(c["start"]) * SR); g[a:b] = .35
g = np.convolve(g, np.ones(4800) / 4800, "same"); wind = noise(T["duration"], 250, 1100) * (.5 + .5 * np.sin(np.arange(N) / SR * .8)); bed[:, 0] = rumble * g + wind * .12; bed[:, 1] = rumble * g + np.roll(wind, 900) * .12
for i in range(int(T["duration"] / .74)):
    if g[min(N - 1, int(i * .74 * SR))] > .8: [put(bed, env(noise(.07, 200, 1500), .002, .06), i * .74 + d, .22, -.3) for d in (0, .13)]
pad = np.zeros(N); L = int(4 * SR)
for i in range(N // L + 1):
    for f in [(110, 165, 262, 330), (98, 147, 247, 294), (87, 131, 220, 262), (82, 123, 208, 247)][i % 4]:
        x = env(np.sin(2 * np.pi * f * tt(4.6)) + .4 * np.sin(2 * np.pi * f * 1.004 * tt(4.6)), .8, 1.4); j = i * L; x = x[: max(0, N - j)]; pad[j:j + len(x)] += x * .12

def save(name, x):
    x = np.repeat(x[:, None], 2, 1) if x.ndim == 1 else x; x = x / max(1, np.abs(x).max())
    with wave.open(str(A / name), "wb") as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((x * 32767).astype("<i2").tobytes())
save("sfx.wav", sfx); save("bed.wav", bed)
music = A / "music.wav"
if not music.exists(): save("pad.wav", pad); music = A / "pad.wav"

d = T["duration"]
mix = (f"[0:a]aresample={SR},aformat=channel_layouts=stereo,loudnorm=I=-16:TP=-2:LRA=7,aresample={SR},apad,atrim=0:{d},asplit=3[v][k1][k2];"
       f"[1:a]aresample={SR},aformat=channel_layouts=stereo,loudnorm=I=-32:TP=-6:LRA=7,aresample={SR},apad,atrim=0:{d}[m0];[m0][k1]sidechaincompress=threshold=0.03:ratio=4:attack=20:release=300[m];"
       f"[2:a]volume=-9dB[s0];[s0][k2]sidechaincompress=threshold=0.05:ratio=2:attack=10:release=200[s];[3:a]volume=-15dB[b];"
       "[v][m][s][b]amix=inputs=4:duration=first:normalize=0")
inputs = sum((["-i", p] for p in (A / "voice.wav", music, A / "sfx.wav", A / "bed.wav")), [])
measure = lambda log: json.loads(re.findall(r"\{[^{}]+\}", log)[-1])
m = measure(run([*inputs, "-filter_complex", mix + ",loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json[o]", "-map", "[o]", "-f", "null", "-"]))
fix = f",loudnorm=I=-14:TP=-1.5:LRA=11:linear=true:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']},aresample={SR}[o]"
run([*inputs, "-filter_complex", mix + fix, "-map", "[o]", "-ar", SR, "-ac", 2, "-c:a", "pcm_s16le", A / "mix.wav"])
r = measure(run(["-i", A / "mix.wav", "-af", "loudnorm=I=-14:TP=-1:print_format=json", "-f", "null", "-"]))
I, TP = float(r["input_i"]), float(r["input_tp"]); ok = abs(I + 14) <= 1 and TP <= -1
print(f"{'PASS' if ok else 'FAIL'} mix.wav {I} LUFS, {TP} dBTP"); sys.exit(0 if ok else 1)
