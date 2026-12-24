"""Finds ffmpeg: $FFMPEG, then PATH, then the imageio-ffmpeg package. Shared by the other tools."""
import os, re, shutil, subprocess, sys
import numpy as np

def ffmpeg():
    p = os.environ.get("FFMPEG") or shutil.which("ffmpeg")
    if p: return p
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        sys.exit("ffmpeg not found. Install it, or: pip install imageio-ffmpeg")

def run(args):
    r = subprocess.run([ffmpeg(), "-hide_banner", "-nostdin", "-y", *map(str, args)], capture_output=True, text=True)
    if r.returncode: sys.exit("ffmpeg failed:\n" + r.stderr[-1500:])
    return r.stderr

def info(path):
    r = subprocess.run([ffmpeg(), "-hide_banner", "-i", str(path)], capture_output=True, text=True).stderr
    v = re.search(r"Video: (\w+).*?(yuv\w+).*?, (\d+)x(\d+).*?([\d.]+) fps", r)
    if not v: sys.exit(f"No video stream in {path}")
    a = re.search(r"Audio: (\w+).*?(\d+) Hz, (\w+)", r); d = re.search(r"Duration: (\d+):(\d+):([\d.]+)", r)
    return dict(codec=v[1], pix=v[2], w=int(v[3]), h=int(v[4]), fps=float(v[5]), audio=a.groups() if a else None,
                duration=int(d[1]) * 3600 + int(d[2]) * 60 + float(d[3]))

def frames(path, w, h, fps=None):
    """Decode every frame (or `fps` per second) as an h x w x 3 array, one at a time."""
    vf = (f"fps={fps}," if fps else "") + f"scale={w}:{h}:flags=area"
    p = subprocess.Popen([ffmpeg(), "-v", "error", "-nostdin", "-i", str(path), "-vf", vf, "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    while len(b := p.stdout.read(w * h * 3)) == w * h * 3: yield np.frombuffer(b, np.uint8).reshape(h, w, 3)
    if p.wait(): sys.exit(f"Could not decode {path}")
