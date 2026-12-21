"""Builds one complete set of game sounds.

    python art/audio/build_sounds.py --set b --out .local/tmp/sounds/b

Set a: soft mallets. Set b: punchier, with breaking glass, thumps and chimes.
Offline tool, not part of the app build. Same input, same output. Everything is
generated here or comes from the CC0 recordings listed in README.md.
Needs NumPy and ffmpeg.
"""

import argparse
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

RATE = 44_100
SOURCES = Path(__file__).parent / "sources"
MAX_PEAK_DB = -1.0
MAX_LEAD_MS = 10
MAX_SECONDS = 1.6
NAMES = (
    "button", "selection", "placement", "invalid", "lineClear", "clearDouble",
    "clearTriple", "clearOverload", "timer2", "timer1", "defuse", "clutch",
    "freeze", "defusePowerUp", "explosion", "rubbleClear", "gameOver", "newBest",
    "star",
)  # fmt: skip


def seconds(duration):
    return np.arange(round(duration * RATE)) / RATE


def hertz(note):
    return 440 * 2 ** ((note - 69) / 12)


def load(name, semitones=0.0):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(SOURCES / name), "-ac", "1", "-ar", str(RATE)]
        + ["-f", "f64le", "-"],
        capture_output=True,
        check=True,
        timeout=30,
    ).stdout
    clip = np.frombuffer(raw, dtype="<f8").copy()
    clip = clip[np.flatnonzero(np.abs(clip) > 0.002)[0] :]
    clip /= np.max(np.abs(clip))
    rate = 2 ** (semitones / 12)
    return np.interp(np.arange(0, len(clip) - 1, rate), np.arange(len(clip)), clip)


def band(clip, low, high):
    """Keeps the frequencies between low and high, with soft shoulders."""
    size = len(clip) + RATE // 4
    spectrum = np.fft.rfft(clip, size)
    f = np.maximum(np.fft.rfftfreq(size, 1 / RATE), 1e-3)
    gain = 1 / np.sqrt((1 + (low / f) ** 4) * (1 + (f / high) ** 4))
    return np.fft.irfft(spectrum * gain, size)[: len(clip)]


def layer(*parts):
    """Adds (start seconds, gain, clip) parts together."""
    length = max(round(start * RATE) + len(clip) for start, _, clip in parts)
    out = np.zeros(length)
    for start, gain, clip in parts:
        at = round(start * RATE)
        out[at : at + len(clip)] += gain * clip
    return out


def room(clip, rng, wet=0.16, decay=0.32):
    """A short, soft tail so clips do not stop dead."""
    t = seconds(decay)
    tail = band(rng.normal(size=len(t)) * np.exp(-t / (decay / 5)), 300, 6_500)
    tail /= np.sqrt(np.sum(tail**2))
    size = len(clip) + len(tail)
    echo = np.fft.irfft(np.fft.rfft(clip, size) * np.fft.rfft(tail, size), size)
    out = np.zeros(size)
    out[: len(clip)] = clip
    return out + wet * echo


def mallet(note, decay=0.40, bright=1.0):
    """Wooden bar: the tuned overtones near 4x and 9x die away quickly."""
    t = seconds(decay)
    f = hertz(note)
    tone = np.sin(2 * np.pi * f * t) * np.exp(-t / (decay / 5))
    tone += 0.30 * bright * np.sin(2 * np.pi * 3.93 * f * t) * np.exp(-t / 0.035)
    tone += 0.10 * bright * np.sin(2 * np.pi * 9.2 * f * t) * np.exp(-t / 0.012)
    return tone * np.minimum(t / 0.0015, 1) * np.minimum((decay - t) / 0.02, 1)


def chime(note, decay=0.7, bright=1.0):
    """Small bell with a slight shimmer."""
    t = seconds(decay)
    f = hertz(note)
    tone = np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 1.003 * t)
    tone += 0.35 * bright * np.sin(2 * np.pi * 2.76 * f * t) * np.exp(-t / 0.12)
    tone += 0.18 * bright * np.sin(2 * np.pi * 5.4 * f * t) * np.exp(-t / 0.05)
    tone *= np.exp(-t / (decay / 4.5)) * np.minimum(t / 0.002, 1)
    return tone * np.minimum((decay - t) / 0.03, 1) / 1.5


def glide(start, end, duration, curve=0.03):
    """A tone that slides from one pitch to another."""
    t = seconds(duration)
    f = end + (start - end) * np.exp(-t / curve)
    shape = np.exp(-t / (duration / 5)) * np.minimum(t / 0.001, 1)
    return np.sin(2 * np.pi * np.cumsum(f) / RATE) * shape * np.minimum((duration - t) / 0.01, 1)


def thump(weight=1.0, duration=0.24):
    """Low hit with overtones, so small phone speakers still carry it."""
    body = glide(330, 95, duration, 0.035)
    return np.tanh(3.2 * weight * body) * 0.9


def hiss(rng, duration, low, high, attack=0.002):
    t = seconds(duration)
    clip = band(rng.normal(size=len(t)), low, high)
    clip *= np.minimum(t / attack, 1) * np.exp(-t / (duration / 5))
    return clip * np.minimum((duration - t) / 0.01, 1) / np.max(np.abs(clip))


GLASS = ("glass_001.ogg", "glass_002.ogg", "glass_004.ogg", "glass_005.ogg", "glass_006.ogg")


def shatter(rng, pieces, spread, gain=0.5):
    """Breaking glass that runs along the line, like the blocks on screen."""
    parts = []
    for index in range(pieces):
        clip = band(load(GLASS[index % len(GLASS)], 2 + 7 * rng.random()), 1_400, 9_500)
        clip = clip[: round(0.16 * RATE)].copy()
        clip *= np.exp(-seconds(0.16)[: len(clip)] / 0.045)
        parts.append((spread * index / pieces, gain * (0.65 + 0.35 * rng.random()), clip))
    return layer(*parts)


def run(voice, notes, step, gain=0.5, start=0.0, **options):
    return [(start + i * step, gain, voice(note, **options)) for i, note in enumerate(notes)]


def bells(notes, step=0.055, decay=0.31):
    """The plain mallet of set a."""
    t = seconds(decay)
    shape = np.minimum(t / 0.004, 1) * np.exp(-t / (decay / 5)) * np.minimum((decay - t) / 0.02, 1)
    parts = []
    for index, note in enumerate(notes):
        tone = np.sin(2 * np.pi * hertz(note) * t) + 0.16 * np.sin(4 * np.pi * hertz(note) * t)
        parts.append((index * step, 1.0, tone * shape))
    return layer(*parts)


def soft_noise(rng, duration):
    t = seconds(duration)
    noise = np.convolve(rng.uniform(-1, 1, len(t)), np.ones(28) / 28, mode="same")
    shape = np.minimum(t / 0.005, 1) * np.exp(-t / (duration / 5))
    shape *= np.minimum((duration - t) / 0.03, 1)
    return (noise * 1.4 + 0.17 * np.sin(2 * np.pi * (135 * t - 70 * t * t))) * shape


def set_a(name, rng):
    tunes = {
        "lineClear": [72, 76, 79],
        "clearDouble": [72, 76, 79, 84],
        "clearTriple": [72, 76, 79, 84, 88],
        "clearOverload": [72, 76, 79, 84, 88, 91],
        "defuse": [76, 79, 84],
        "clutch": [72, 76, 79, 84, 88],
        "freeze": [79, 76, 72],
        "defusePowerUp": [76, 79, 84, 79],
        "gameOver": [72, 67, 64],
        "newBest": [72, 76, 79, 84, 79, 88],
        "star": [79, 84, 91],
    }
    recordings = {"button": "click_003", "selection": "pluck_001", "placement": "drop_004"}
    if name in tunes:
        return bells(tunes[name], step=0.075 if name == "gameOver" else 0.055)
    if name in recordings:
        return band(load(f"{recordings[name]}.ogg"), 20, 3_500)
    if name == "explosion":
        return soft_noise(rng, 0.34)
    if name == "rubbleClear":
        return layer((0, 1, soft_noise(rng, 0.19)), (0, 0.06, bells([84, 88], 0.03, 0.16)))
    return band(load(f"project-{name}.wav"), 20, 1_800)


def clear_hit(rng, lines):
    notes = [72, 76, 79, 84, 88, 91][: lines + 2]
    top = notes[-1]
    parts = [
        (0.0, 0.55 + 0.13 * lines, thump(0.7 + 0.2 * lines, 0.18 + 0.04 * lines)),
        (0.0, 0.22 + 0.05 * lines, hiss(rng, 0.10 + 0.03 * lines, 900, 7_000)),
        (0.012, 0.75, shatter(rng, 6 + 2 * lines, 0.16 + 0.04 * lines, 0.40 + 0.06 * lines)),
        *run(mallet, notes, 0.050, 0.52, 0.02, decay=0.46),
    ]
    if lines >= 2:
        parts += run(chime, [top, top + 12], 0.07, 0.16 + 0.04 * lines, 0.05 * len(notes))
    if lines >= 3:
        parts += run(mallet, [60], 0.0, 0.45, 0.0, decay=0.5)
    if lines >= 4:
        parts += run(chime, [84, 88, 91, 96, 100], 0.045, 0.22, 0.34)
    return room(layer(*parts), rng, 0.14 + 0.02 * lines, 0.30 + 0.05 * lines)


def set_b(name, rng):
    if name == "button":
        return layer((0, 0.8, glide(900, 620, 0.06, 0.01)), (0, 0.3, hiss(rng, 0.02, 2_000, 8_000)))
    if name == "selection":
        return layer((0, 1, glide(360, 820, 0.10, 0.022)), (0, 0.18, load("tick_002.ogg")))
    if name == "placement":
        knock = band(load("drop_002.ogg"), 120, 5_000)
        return room(layer((0, 0.55, thump(0.9, 0.12)), (0, 0.8, knock), (0.002, 0.55, mallet(67, 0.15))), rng, 0.06, 0.16)
    if name == "invalid":
        low = [np.tanh(2.5 * glide(start, end, 0.13)) for start, end in ((420, 300), (350, 235))]
        return layer((0, 0.9, low[0]), (0.09, 0.8, low[1]))
    if name in ("lineClear", "clearDouble", "clearTriple", "clearOverload"):
        tiers = {"lineClear": 1, "clearDouble": 2, "clearTriple": 3, "clearOverload": 4}
        return clear_hit(rng, tiers[name])
    if name == "timer2":
        return layer((0, 0.8, mallet(76, 0.12, 1.4)), (0.11, 0.6, mallet(76, 0.12, 1.4)))
    if name == "timer1":
        beats = [(0.0, 0.9, 81), (0.085, 0.9, 81), (0.17, 1.0, 84)]
        return layer(*[(at, gain, mallet(note, 0.13, 1.7)) for at, gain, note in beats])
    if name == "defuse":
        return room(layer((0, 0.4, hiss(rng, 0.09, 2_500, 9_000)), *run(chime, [79, 84, 88], 0.065, 0.55, 0.01)), rng)
    if name == "clutch":
        rise = hiss(rng, 0.15, 700, 6_000)[::-1]
        notes = run(mallet, [67, 72, 76, 79, 84], 0.042, 0.50, 0.14, decay=0.4)
        bells_on_top = run(chime, [88, 91, 96], 0.075, 0.48, 0.34, decay=0.85)
        return room(layer((0, 0.40, rise), (0.14, 0.85, thump(1.2, 0.26)), *notes, *bells_on_top), rng, 0.22, 0.42)
    if name == "freeze":
        ice = run(chime, [96, 91, 88, 84], 0.060, 0.45, 0.02, bright=1.5)
        return room(layer((0, 0.45, shatter(rng, 5, 0.18, 0.5)), *ice), rng, 0.24, 0.42)
    if name == "defusePowerUp":
        return room(layer((0, 0.6, glide(240, 1_300, 0.16, 0.06)), *run(chime, [79, 84, 91], 0.06, 0.5, 0.09)), rng)
    if name == "explosion":
        boom = np.tanh(4.0 * glide(260, 62, 0.62, 0.07))
        debris = [(0.10 + 0.34 * rng.random(), 0.13, hiss(rng, 0.05, 500, 3_500)) for _ in range(9)]
        return room(layer((0, 1.0, boom), (0, 1.0, hiss(rng, 0.50, 250, 2_200)), (0, 0.35, hiss(rng, 0.07, 1_000, 6_000)), *debris), rng, 0.20, 0.40)
    if name == "rubbleClear":
        grains = [(0.02 * i, 0.4 * (0.6 + 0.4 * rng.random()), hiss(rng, 0.05, 400, 4_000)) for i in range(7)]
        return room(layer(*grains, *run(mallet, [79, 84], 0.05, 0.45, 0.07)), rng, 0.12, 0.24)
    if name == "gameOver":
        return room(layer(*run(mallet, [72, 67, 64, 60], 0.14, 0.6, decay=0.6), (0.42, 0.4, mallet(48, 0.7))), rng, 0.24, 0.5)
    if name == "newBest":
        tune = run(mallet, [72, 76, 79, 84], 0.085, 0.5, decay=0.45)
        chord = [(0.36, 0.36, chime(note, 0.95)) for note in (84, 88, 91, 96)]
        return room(layer((0, 0.35, thump(0.8)), *tune, (0.36, 0.40, thump(1.1)), *chord), rng, 0.22, 0.45)
    return room(layer((0, 0.35, hiss(rng, 0.06, 3_000, 10_000)), *run(chime, [84, 91, 96], 0.075, 0.6, 0.005, decay=0.8)), rng, 0.20, 0.38)


# How loud each set b clip is on a phone speaker. Bigger clears are louder. The
# final balance between sounds is set in src/config/audioManifest.ts.
LOUDNESS_B = {
    "button": -15.0, "selection": -14.0, "placement": -13.0, "invalid": -12.0,
    "lineClear": -11.5, "clearDouble": -10.5, "clearTriple": -9.5, "clearOverload": -8.5,
    "clutch": -9.0, "explosion": -9.5, "gameOver": -12.0, "newBest": -9.5,
}  # fmt: skip


def balance(clip, target):
    """Presses the peaks down just enough to reach the loudness, never hard."""
    for drive in np.arange(0.5, 4.5, 0.25):
        done = finish(clip, -1.5, drive)
        gap = target - phone_loudness(done)
        if gap <= 0:
            return done * 10 ** (gap / 20)
    return done


def finish(clip, peak_db, drive=0.0):
    clip = clip - np.mean(clip)
    clip = clip / np.max(np.abs(clip))
    if drive:
        clip = np.tanh(drive * clip) / np.tanh(drive)
    loud = np.flatnonzero(np.abs(clip) > 0.0025)
    clip = clip[max(0, loud[0] - 44) : loud[-1] + 220]
    if len(clip) < 0.05 * RATE:
        clip = np.pad(clip, (0, round(0.05 * RATE) - len(clip)))
    edge = np.linspace(0, 1, 44)
    clip[:44] *= edge
    clip[-220:] *= np.linspace(1, 0, 220)
    return clip * 10 ** (peak_db / 20) / np.max(np.abs(clip))


def phone_loudness(clip):
    """Loudest 120 ms of what a small phone speaker can carry (above ~350 Hz)."""
    heard = band(np.pad(clip, (0, RATE // 4)), 350, 12_000) ** 2
    window = round(0.12 * RATE)
    return 10 * np.log10(np.max(np.convolve(heard, np.ones(window) / window, mode="valid")))


def problems(name, clip):
    peak = 20 * np.log10(np.max(np.abs(clip)))
    lead = np.flatnonzero(np.abs(clip) > 0.001)[0] / RATE * 1000
    length = len(clip) / RATE
    if peak > MAX_PEAK_DB:
        yield f"{name}: peak {peak:.1f} dB is over {MAX_PEAK_DB}"
    if lead > MAX_LEAD_MS:
        yield f"{name}: starts with {lead:.0f} ms of silence"
    if length > MAX_SECONDS:
        yield f"{name}: {length:.2f} s is over {MAX_SECONDS}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--set", required=True, choices=("a", "b"), dest="which")
    parser.add_argument("--out", required=True, type=Path)
    options = parser.parse_args()
    options.out.mkdir(parents=True, exist_ok=True)
    found = []
    for index, name in enumerate(NAMES):
        rng = np.random.default_rng(7_400 + index)
        raw = set_a(name, rng) if options.which == "a" else set_b(name, rng)
        if options.which == "a":
            clip = finish(raw, -4.0)
        else:
            clip = balance(raw, LOUDNESS_B.get(name, -10.5))
        found += problems(name, clip)
        with wave.open(str(options.out / f"{name}.wav"), "wb") as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(RATE)
            out.writeframes(np.rint(clip * 32767).astype("<i2").tobytes())
        print(f"{name:14s} {len(clip) / RATE:5.2f} s  on a phone {phone_loudness(clip):6.1f} dB")
    for problem in found:
        print(problem, file=sys.stderr)
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
