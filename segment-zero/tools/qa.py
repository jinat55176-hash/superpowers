"""Checks a finished MP4 by decoding EVERY frame. Exit code 1 if anything fails.
qa.py VIDEO --profile test|final     test = 540x960 preview, final = 1080x1920"""
import argparse, json, sys
from pathlib import Path
import numpy as np
from ff import frames, info

ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--profile", choices=["test", "final"], required=True); a = ap.parse_args()
ROOT = Path(__file__).resolve().parent.parent
T = json.loads((ROOT / "data/word_timing.json").read_text()); PRESET = json.loads((ROOT / "data/script.json").read_text())["preset"]
LUMA = {"NIGHT_SNOW": (50, 110), "DAY_AUTUMN": (80, 140)}[PRESET]  # same numbers as src/engine/presets.ts
W, H = 180, 320
bad = 0
def check(name, ok, detail):
    global bad; bad += not ok; print(f"{'PASS' if ok else 'FAIL'}  {name}: {detail}")

i = info(a.video); size = (540, 960) if a.profile == "test" else (1080, 1920)
check("resolution", (i["w"], i["h"]) == size, f"{i['w']}x{i['h']}"); check("codec", i["codec"] == "h264" and i["pix"].startswith("yuv"), f"{i['codec']} {i['pix']}")
check("fps", i["fps"] == 40, i["fps"]); check("audio", bool(i["audio"]) and i["audio"][1:] == ("48000", "stereo"), i["audio"])
near, luma, diff, seconds, prev = [], [], [], [], None
for n, f in enumerate(frames(a.video, W, H)):
    near.append((f > 225).all(-1).mean()); luma.append(float((f @ np.array([.2126, .7152, .0722])).mean())); g = f.astype(np.int16)
    if prev is not None: diff.append(float(np.abs(g - prev).mean()))
    prev = g
    if n % 40 == 20: seconds.append(g)
near, luma, diff = map(np.array, (near, luma, diff))
check("frame count", len(luma) == T["frames"], f"{len(luma)} of {T['frames']}")
check("near-white < 35% on every frame", near.max() < .35, f"max {near.max():.1%} at frame {near.argmax()}")
check(f"average brightness {LUMA[0]}-{LUMA[1]} ({PRESET})", LUMA[0] <= luma.mean() <= LUMA[1], f"{luma.mean():.1f}")
check("no black or empty frame", luma.min() > 15, f"darkest {luma.min():.1f} at frame {luma.argmin()}")
run = best = where = 0
for k, d in enumerate(diff):
    run = run + 1 if d < .12 else 0
    if run > best: best, where = run, k
check("no still picture > 12 frames", best <= 12, f"longest {best}, ending at frame {where}")
same = [f"{k}s" for k in range(1, len(seconds)) if np.abs(seconds[k] - seconds[k - 1]).mean() < 2]
check("1-fps test: neighbours differ", not same, "all differ" if not same else "alike: " + ", ".join(same))
print("RESULT:", "PASS" if not bad else f"{bad} FAILED"); sys.exit(bool(bad))
