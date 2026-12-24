"""Adds the mix to a silent render. Video is copied, not re-encoded, so no quality is lost.  mux.py IN.mp4 OUT.mp4"""
import os, sys
from pathlib import Path
from ff import run
src, dst = sys.argv[1:3]; mix = Path(__file__).resolve().parent.parent / "out/audio/mix.wav"
if not mix.exists(): sys.exit("Missing out/audio/mix.wav: run npm run audio first")
run(["-i", src, "-i", mix, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", dst])
print(f"{dst}: {os.path.getsize(dst) / 1e6:.1f} MB (no size limit)")
