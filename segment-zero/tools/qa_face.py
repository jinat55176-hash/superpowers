"""KNOWN MISTAKE #1: does the face shade really change when the head turns?
Reads the 3 FaceTest frames (left, front, right) and compares the left and right half of the face."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
files = sorted(Path(sys.argv[1]).glob("*.png"))
if len(files) != 3: sys.exit(f"Expected 3 frames in {sys.argv[1]}, found {len(files)}")
bias = []
for f, name in zip(files, ("left", "front", "right")):
    a = np.asarray(Image.open(f).convert("L"), float); h, w = a.shape
    band = a[int(h * .50):int(h * .60)]; skin = lambda x0, x1: np.percentile(band[:, int(w * x0):int(w * x1)], 80)
    l, r = skin(.27, .36), skin(.64, .73); bias.append(l / r); print(f"{name:>5}: left cheek {l:.0f}, right cheek {r:.0f}, ratio {l / r:.2f}")
change = abs(bias[2] - bias[0]); ok = change > .08
print(f"{'PASS' if ok else 'FAIL'} shade ratio changes by {change:.2f} between left and right turn (needs > 0.08)"); sys.exit(0 if ok else 1)
