"""Robot scratch voice (espeak-ng) with exact word times. A stand-in until you record a real one.
pip install espeakng-loader numpy      ->  out/audio/voice.wav + out/audio/voice_words.json"""
import ctypes as C, json, re, sys, wave
from pathlib import Path
import numpy as np, espeakng_loader as E

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "out/audio"; OUT.mkdir(parents=True, exist_ok=True)
TARGET = 58.6  # seconds of speech; the end card adds 1.4 s

class Event(C.Structure):
    _fields_ = [("type", C.c_int), ("uid", C.c_uint), ("text_position", C.c_int), ("length", C.c_int),
                ("audio_position", C.c_int), ("sample", C.c_int), ("user", C.c_void_p), ("id", C.c_char * 8)]
CB = C.CFUNCTYPE(C.c_int, C.POINTER(C.c_short), C.c_int, C.POINTER(Event))
lib = C.CDLL(E.get_library_path())
SR = lib.espeak_Initialize(1, 0, E.get_data_path().encode(), 0)
if SR <= 0: sys.exit("espeak-ng did not start")
lib.espeak_SetVoiceByName(b"en-us")
buf, marks = [], []

@CB
def on_audio(wav, n, ev):
    if n > 0: buf.append(np.ctypeslib.as_array(wav, (n,)).copy())
    i = 0
    while ev[i].type != 0:
        if ev[i].type == 1: marks.append((ev[i].text_position - 1, ev[i].audio_position / 1000))
        i += 1
    return 0
lib.espeak_SetSynthCallback(on_audio)

def say(text, rate):
    buf.clear(); marks.clear()
    lib.espeak_SetParameter(1, rate, 0); lib.espeak_SetParameter(3, 38, 0)
    b = text.encode()
    lib.espeak_Synth(b, len(b) + 1, 0, 1, 0, 1, None, None); lib.espeak_Synchronize()
    a = np.concatenate(buf).astype(np.float32) / 32768
    loud = np.flatnonzero(np.abs(a) > 0.004)
    a = a[: loud[-1] + int(0.03 * SR)]
    toks = [(m.start(), m.group()) for m in re.finditer(r"\S+", text)]
    starts = []
    for pos, _ in toks:
        near = [t for p, t in marks if pos <= p < pos + 3]
        starts.append(near[0] if near else None)
    end = len(a) / SR
    for i, s in enumerate(starts):
        if s is None: starts[i] = (starts[i - 1] if i else 0) + 0.08
    words = []
    for i, (_, t) in enumerate(toks):
        e = starts[i + 1] if i + 1 < len(toks) else end
        if re.search(r"[.!?:,]$", t) and i + 1 < len(toks): e -= min(0.18, 0.4 * (e - starts[i]))
        words.append({"word": t, "start": starts[i], "end": max(starts[i] + 0.05, e)})
    return a, words

lines = [l["text"] for l in json.loads((ROOT / "data/script.json").read_text())["lines"]]
rate = 165
for _ in range(6):   # pick the speaking rate that lands on TARGET with ~0.3 s between lines
    takes = [say(t, rate) for t in lines]
    speech = sum(len(a) for a, _ in takes) / SR
    want = TARGET - 0.3 * (len(lines) - 1)
    if abs(speech - want) < 1: break
    rate = max(110, min(230, round(rate * speech / want)))
gap = max(0.12, (TARGET - speech) / (len(lines) - 1))
t, audio, words = 0.05, [np.zeros(int(0.05 * SR), np.float32)], []
for a, ws in takes:
    words += [{"word": w["word"], "start": round(t + w["start"], 3), "end": round(t + w["end"], 3)} for w in ws]
    g = np.zeros(int(gap * SR), np.float32); audio += [a, g]; t += (len(a) + len(g)) / SR
pcm = np.concatenate(audio); pcm = pcm / np.abs(pcm).max() * 0.8
with wave.open(str(OUT / "voice.wav"), "wb") as f:
    f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR); f.writeframes((pcm * 32767).astype("<i2").tobytes())
(OUT / "voice_words.json").write_text(json.dumps(words, indent=1))
print(f"rate {rate} wpm, {len(words)} words, {len(pcm)/SR:.1f} s -> {OUT/'voice.wav'}")
