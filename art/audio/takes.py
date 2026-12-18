"""Builds the nine sounds the owner asked to redo on 2026-12-17, from real recordings.

    python art/audio/takes.py --out .local/tmp/sounds/chosen
    python art/audio/takes.py --all --recordings <folder> --out .local/tmp/sounds/takes

Without --all it writes the take the owner chose for each sound on 2026-12-18, by
listening. Those are the files in assets/audio, byte for byte. With --all it writes
every take the owner was offered, into snd-t1 to snd-t4; that needs every recording
named in this file, and only the ones the chosen takes use are kept in recordings/
(see README.md for where the rest came from).

Each sound is layered from recordings (drum, vibraphone, harp, stones, ice, shears,
wood) instead of generated tones alone. The fuse warnings add made beeps and bass
notes to real wood: the owner found real clocks bland and asked for a game tick.
Needs NumPy and ffmpeg.
"""

import argparse
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
from build_sounds import RATE, band, glide, hertz, layer, mallet, phone_loudness, problems, seconds

NAMES = (
    "clutch", "defuse", "freeze", "defusePowerUp", "explosion", "rubbleClear",
    "timer2", "timer1", "invalid",
)  # fmt: skip
# Loudest moment on a phone speaker, so takes can be compared fairly.
LOUDNESS = {
    "clutch": -11.5, "defuse": -15.5, "freeze": -13.5, "defusePowerUp": -13.5, "explosion": -11.5,
    "rubbleClear": -15.0, "timer2": -15.5, "timer1": -13.0, "invalid": -16.5,
}  # fmt: skip
TAKES = {"timer2": 4, "timer1": 4, "defusePowerUp": 4}
# What the owner picked by ear. These are the sounds in the app.
CHOSEN = {
    "clutch": 1, "defuse": 3, "freeze": 1, "defusePowerUp": 2, "explosion": 1,
    "rubbleClear": 1, "timer2": 2, "timer1": 2, "invalid": 3,
}  # fmt: skip
VIBES = {60: "C3", 64: "E3", 67: "G3", 81: "A4", 84: "C5", 88: "E5"}
HARP = {72: "C5", 76: "E5", 83: "B5"}
ROOT = Path()


def recording(path, semitones=0.0, start=0.0, length=None):
    """A recording from its first audible moment, at full level, pitched by resampling."""
    source = ROOT / path
    if not source.exists():
        source = source.with_suffix(".flac")  # kept recordings are packed without loss
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(source), "-ac", "1", "-ar", str(RATE)]
        + ["-f", "f64le", "-"],
        capture_output=True,
        check=True,
        timeout=30,
    ).stdout
    clip = np.frombuffer(raw, dtype="<f8").copy()
    clip /= np.max(np.abs(clip))
    clip = clip[max(0, np.flatnonzero(np.abs(clip) > 0.03)[0] - 40) :][round(start * RATE) :]
    if semitones:
        steps = np.arange(0, len(clip) - 1, 2 ** (semitones / 12))
        clip = np.interp(steps, np.arange(len(clip)), clip)
    return fade(clip if length is None else clip[: round(length * RATE)])


def cut(clip, low, high, first=0.10):
    """Keeps one part of the sound, starts it on its first hit and levels it."""
    clip = band(clip, low, high)
    clip = clip / np.max(np.abs(clip))
    return fade(clip[max(0, np.flatnonzero(np.abs(clip) > first)[0] - 60) :])


def fade(clip, tail=0.06):
    clip = clip.copy()
    edge, end = min(60, len(clip)), min(round(tail * RATE), len(clip))
    clip[:edge] *= np.linspace(0, 1, edge)
    clip[-end:] *= np.cos(np.linspace(0, np.pi / 2, end)) ** 2
    return clip


def decay(clip, time):
    """Dies away to a third every `time` seconds, whatever the recording does."""
    return clip * np.exp(-np.arange(len(clip)) / RATE / time)


def note(samples, folder, pitch, length, ring, soft=20_000):
    """The nearest recorded note moved to the pitch wanted."""
    nearest = min(samples, key=lambda known: abs(known - pitch))
    clip = recording(folder.format(samples[nearest]), pitch - nearest, length=length)
    return decay(band(clip, 60, soft), ring)


def vibes(pitch, length=1.3, ring=0.45, soft=7_000):
    return note(VIBES, "vcsl/vibes_{}_v2.wav", pitch, length, ring, soft)


def harp(pitch, length=1.2, ring=0.40, soft=8_000):
    return note(HARP, "vcsl/harp_{}.wav", pitch, length, ring, soft)


def strum(voice, pitches, start, step, gain, **options):
    return [(start + i * step, gain, voice(pitch, **options)) for i, pitch in enumerate(pitches)]


def warm(clip, drive):
    """Adds overtones to a low sound, so a small speaker still carries the weight."""
    clip = clip / np.max(np.abs(clip))
    return np.tanh(drive * clip) / np.tanh(drive)


def drum(hit, semitones, length, ring, drive=2.5, high=700):
    """Concert bass drum. Raised about an octave, because phones cannot play 42 Hz."""
    clip = recording(f"vcsl/drum_{hit}.wav", semitones, length=length)
    return cut(decay(warm(clip, drive), ring), 45, high)


def stones(rng, count, start, spread, gain, files, low=250, high=3_800, semitones=(-7, 0)):
    """Single stones landing, closer together at first and quieter as they settle."""
    parts = []
    for index in range(count):
        place = (index + 0.6 * rng.random()) / count
        clip = recording(files[index % len(files)], rng.uniform(*semitones), length=0.22)
        level = gain * (1 - 0.75 * place) * rng.uniform(0.6, 1.0)
        parts.append((start + spread * place**1.3, level, cut(decay(clip, 0.06), low, high)))
    return parts


def hall(clip, rng, wet, size, high=4_500):
    """A soft room. High sounds fade first, as they do in a real one."""
    t = seconds(size)
    tail = np.zeros(len(t))
    for low, top, speed in ((120, 500, 5), (500, 1_800, 6), (1_800, high, 9)):
        tail += band(rng.normal(size=len(t)), low, top) * np.exp(-t * speed / size)
    tail *= np.minimum(t / 0.012, 1)
    tail /= np.sqrt(np.sum(tail**2))
    length = len(clip) + len(tail)
    out = np.fft.irfft(np.fft.rfft(clip, length) * np.fft.rfft(tail, length), length) * wet
    out[: len(clip)] += clip
    return out


def breath(length, gain=1.0):
    """A quick inhale before the save lands: real air played backwards."""
    clip = recording("x/sfx_100_v2/sfx100v2_air_03.ogg", -4, length=length)[::-1]
    clip = band(clip, 500, 4_500)
    return gain * fade(clip / np.max(np.abs(clip)) * np.linspace(0, 1, len(clip)) ** 2, 0.012)


def slow_down(clip, drop, time):
    """The pitch falls like a machine losing power."""
    t = np.arange(len(clip)) / RATE
    speed = 2 ** (-drop / 12 * np.minimum(t / time, 1) ** 1.2)
    steps = np.cumsum(speed)
    return np.interp(steps[steps < len(clip) - 1], np.arange(len(clip)), clip)


def shimmer(clip, speed, depth):
    return clip * (1 - depth / 2 + depth / 2 * np.cos(2 * np.pi * speed * np.arange(len(clip)) / RATE))


def found(pack, *names):
    folders = {"rpg": "x/80-CC0-RPG-SFX_0", "one": "x/100-CC0-SFX_0", "two": "x/sfx_100_v2"}
    base = ROOT / folders[pack]
    return [next(base.rglob(f"{name}.ogg")).relative_to(ROOT).as_posix() for name in names]


def clutch(take, rng):
    hit = 0.15
    if take == 1:
        parts = [(0, 0.20, breath(0.10)), (hit, 1.3, drum("mf1", 17, 0.7, 0.14, 3.5, 900))]
        parts += [(hit, 0.50, cut(recording(found("two", "sfx100v2_hit_02")[0], -3), 80, 1_500))]
        parts += strum(vibes, (60, 67, 72, 76), hit + 0.03, 0.028, 0.46, ring=0.55)
        parts += strum(harp, (84, 88, 91), hit + 0.16, 0.055, 0.26, ring=0.45)
        return hall(layer(*parts), rng, 0.30, 0.8)
    if take == 2:
        swell = vibes(67, 0.14, 0.05)[::-1]
        parts = [(0, 0.30, swell), (hit, 1.5, drum("mf1", 15, 0.9, 0.18, 4.5, 1_100))]
        parts += [(hit, 0.70, cut(recording(found("one", "slam_02")[0], -2), 60, 1_800))]
        parts += strum(vibes, (48, 60, 64, 67, 72, 76, 79), hit + 0.02, 0.018, 0.40, ring=0.6)
        parts += strum(vibes, (84, 88), hit + 0.20, 0.07, 0.30, ring=0.5)
        return hall(layer(*parts), rng, 0.34, 0.9)
    hit = 0.11
    parts = [(0, 0.14, breath(0.08)), (hit, 0.80, drum("mp1", 18, 0.5, 0.11, 2.4))]
    parts += strum(harp, (60, 67, 72, 76, 79), hit + 0.01, 0.035, 0.42, ring=0.5)
    parts += strum(vibes, (72, 76), hit + 0.05, 0.09, 0.26, ring=0.5)
    return hall(layer(*parts), rng, 0.30, 0.8)


def defuse(take, rng):
    if take == 1:
        parts = strum(vibes, (67, 72, 76), 0, 0.04, 0.5, length=0.7, ring=0.20)
        parts += [(0, 0.35, drum("pp1", 18, 0.25, 0.06, 1.8))]
        return hall(layer(*parts), rng, 0.20, 0.45)
    if take == 2:
        parts = strum(vibes, (60, 67, 72, 76), 0, 0.022, 0.5, length=0.8, ring=0.22)
        parts += [(0, 0.60, drum("mp1", 15, 0.3, 0.08, 2.4))]
        return hall(layer(*parts), rng, 0.22, 0.5)
    parts = strum(harp, (72, 76, 79), 0, 0.045, 0.5, length=0.7, ring=0.20)
    return hall(layer(*parts), rng, 0.20, 0.45)


def freeze(take, rng):
    """Only ice: it creaks, spreads and sets. No notes, as the owner asked on 2026-12-18."""
    crackle = [f"x/IceShatters_0/IceShatters/LedasLuzta{n}.ogg" for n in ("", "33", "4", "5")]
    if take == 1:
        parts = [(0, 0.80, cut(decay(recording("one/freeze.wav", -2, start=0.80, length=0.95), 0.55), 220, 6_500))]
        parts += [(0, 0.55, cut(recording("x/icespells/ice.wav", -5, length=0.55), 500, 7_000))]
        parts += [(0.34, 0.34, cut(recording(crackle[3], -6, length=0.75), 500, 6_000))]
        return hall(layer(*parts), rng, 0.26, 0.7, 6_500)
    if take == 2:
        parts = [(0, 0.85, cut(recording("x/icespells/coldsnap.wav", -8, length=0.8), 300, 5_500))]
        parts += [(0.02, 0.85, cut(decay(recording("one/freeze.wav", -7, start=0.80, length=1.05), 0.6), 160, 4_200))]
        parts += [(0.42, 0.30, cut(recording(crackle[1], -9, length=0.6), 350, 4_500))]
        return hall(layer(*parts), rng, 0.30, 0.85, 5_000)
    frost = band(rng.normal(size=round(1.1 * RATE)), 1_800, 5_500)
    frost *= np.sin(np.linspace(0, np.pi, len(frost))) ** 1.5 * (0.6 + 0.4 * np.sin(np.linspace(0, 26, len(frost))))
    parts = [(0, 0.16, fade(frost / np.max(np.abs(frost)))), (0, 0.60, cut(recording(crackle[2], -4, length=0.9), 600, 6_500))]
    parts += [(0.30, 0.40, cut(recording(crackle[0], -7, length=0.55), 600, 6_000))]
    parts += [(0.52, 0.34, cut(recording(crackle[3], -3, length=0.7), 700, 7_000))]
    return hall(layer(*parts), rng, 0.28, 0.7, 7_000)


def power_down(take, rng):
    """Snip, power going down, one warm note. Take 4 is take 1 without the note."""
    bare, take = take == 4, 1 if take == 4 else take
    tool, pitch = (("garden_shears_01", -3), ("garden_shears_02", -6), ("hair_scissors_02", -4))[take - 1]
    snip = cut(recording(f"one/{tool}.mp3", pitch, length=0.24), 500, 7_000)
    base, drop = ((55, 12), (48, 14), (60, 9))[take - 1]
    hum = layer(*[(0, 0.5, vibes(base + step, 0.75, 0.5, 2_200)) for step in (0, 7)])
    parts = [(0, 0.95, snip), (0.17, 0.38, fade(slow_down(warm(hum, 1.6), drop, 0.36), 0.12)[: round(0.40 * RATE)])]
    if take == 2:
        parts += [(0.17, 0.55, drum("mp1", 16, 0.4, 0.10))]
        parts += strum(vibes, (60, 72, 76), 0.52, 0.02, 0.36, length=0.9, ring=0.32)
    elif take == 1:
        parts += [(0.17, 0.30, drum("pp1", 15, 0.3, 0.08, 2.0))]
        parts += [] if bare else strum(vibes, (72, 76), 0.50, 0.03, 0.42, length=0.9, ring=0.32)
    else:
        parts += strum(harp, (76,), 0.46, 0, 0.55, length=0.9, ring=0.32)
    return hall(layer(*parts), rng, 0.22, 0.5)


def explosion(take, rng):
    gravel = found("rpg", "stones_01", "stones_02", "item_stone_01") + found("two", "sfx100v2_stones_01")
    thunder = recording("x/sfx_100_v2/sfx100v2_thunder_01.ogg", 2, start=0.9, length=1.0)
    if take == 1:
        parts = [(0, 1.0, drum("mf1", 20, 0.8, 0.15, 3.0, 1_000)), (0, 0.75, cut(decay(thunder, 0.24), 150, 900))]
        parts += [(0, 0.55, cut(recording(found("two", "sfx100v2_hit_01")[0], -4), 120, 1_100))]
        parts += stones(rng, 10, 0.22, 0.75, 0.42, gravel, 250, 2_800)
        return band(hall(layer(*parts), rng, 0.22, 0.7, 2_500), 100, 3_500)
    if take == 2:
        parts = [(0, 1.0, drum("mf1", 18, 0.9, 0.18, 3.5, 1_300)), (0, 0.90, cut(decay(thunder, 0.34), 120, 1_200))]
        parts += [(0, 0.80, cut(recording(found("one", "slam_03")[0], -3), 110, 2_000))]
        parts += [(0.05, 0.35, cut(recording(gravel[2], -4), 120, 2_000))]
        parts += stones(rng, 15, 0.16, 0.85, 0.60, gravel, 220, 3_200)
        return band(hall(layer(*parts), rng, 0.26, 0.8, 3_000), 85, 4_000)
    parts = [(0, 1.0, drum("mp1", 21, 0.7, 0.13, 2.6, 750)), (0, 0.50, cut(decay(thunder, 0.22), 140, 700))]
    parts += stones(rng, 7, 0.24, 0.60, 0.28, gravel, 250, 2_200)
    return band(hall(layer(*parts), rng, 0.20, 0.6, 2_000), 105, 2_600)


def rubble(take, rng):
    pile = found("rpg", "stones_03", "stones_02", "stones_01")
    loose = found("rpg", "stones_01", "stones_04") + found("two", "sfx100v2_stones_01", "sfx100v2_stones_02")
    sweep = cut(recording(found("two", "sfx100v2_air_02")[0], -7, length=0.5), 500, 3_800)
    if take == 1:
        parts = [(0, 0.75, cut(recording(pile[0], -4, length=0.6), 250, 4_500)), (0.06, 0.22, sweep)]
        parts += stones(rng, 5, 0.18, 0.30, 0.35, loose, 300, 4_500, (-5, 2))
        return hall(layer(*parts), rng, 0.12, 0.3)
    if take == 2:
        parts = [(0, 0.80, cut(recording(found("rpg", "item_stone_01")[0], -2), 90, 2_500))]
        parts += [(0.03, 0.70, cut(recording(pile[1], -6, length=0.65), 200, 4_000)), (0.10, 0.20, sweep)]
        parts += stones(rng, 7, 0.16, 0.36, 0.42, loose, 220, 4_000, (-8, -1))
        return hall(layer(*parts), rng, 0.14, 0.35)
    parts = [(0, 0.30, sweep), *stones(rng, 6, 0.0, 0.32, 0.60, loose, 350, 4_500, (-3, 3))]
    return hall(layer(*parts), rng, 0.10, 0.25)


def knock(pitch, ring=0.16, bright=1.0):
    """A game tick: real wood for the snap, a tuned bar for body, a quick drop in pitch."""
    wood = cut(recording("vcsl/wood_click_mp.wav", pitch - 74, length=0.10), 500, 7_500)
    drop = glide(hertz(pitch + 12), hertz(pitch), 0.07, 0.007)
    return layer((0, 0.85 * bright, wood), (0, 0.70, mallet(pitch, ring, bright)), (0, 0.35, drop))


def beep(pitch, length):
    """The beep of a game bomb, rounded so it is not shrill, with a click to start it."""
    t = seconds(length)
    tone = sum(np.sin(2 * np.pi * hertz(pitch) * n * t) / n for n in (1, 3, 5))
    tone += 0.5 * np.sin(np.pi * hertz(pitch) * t)
    tone *= np.minimum(t / 0.002, 1) * np.minimum((length - t) / 0.018, 1)
    click = cut(recording("vcsl/wood_click_mp.wav", 2, length=0.05), 900, 8_000)
    return layer((0, 0.55, band(tone, 180, 3_600)), (0, 0.60, click))


def pulse(pitch, length=0.20):
    """A short, dark bass note with overtones a phone can play."""
    t = seconds(length)
    tone = sum(np.sin(2 * np.pi * hertz(pitch) * n * t) * np.exp(-t * 4 * n) / n for n in range(1, 8))
    shape = np.minimum(t / 0.003, 1) * np.exp(-t / (length / 3)) * np.minimum((length - t) / 0.02, 1)
    return band(np.tanh(1.8 * tone) * shape, 90, 2_200)


def sizzle(rng, length, start, end):
    """A burning fuse that grows from one level to the other."""
    t = seconds(length)
    spit = np.repeat(rng.uniform(0.35, 1.0, len(t) // 400 + 1), 400)[: len(t)]
    spit = np.convolve(spit, np.ones(220) / 220, mode="same")
    clip = band(rng.normal(size=len(t)), 1_800, 7_000)
    clip = clip / np.max(np.abs(clip)) * spit * np.linspace(start, end, len(t))
    return clip * np.minimum(t / 0.03, 1) * np.minimum((length - t) / 0.03, 1)


def run(voice, times, pitches, gains):
    return [(at, gain, voice(pitch)) for at, pitch, gain in zip(times, pitches, gains)]


def timer2(take, rng):
    """A game warning: tense, still holding back. The owner found real clocks bland."""
    if take == 1:
        parts = run(knock, np.arange(4) * 0.24, (76, 71, 76, 71), (0.75, 0.65, 0.9, 0.8))
        parts += run(pulse, (0, 0.48), (45, 45), (0.35, 0.45))
        return hall(layer(*parts), rng, 0.10, 0.25, 5_000)
    if take == 2:
        parts = run(lambda pitch: beep(pitch, 0.085), (0, 0.42, 0.84), (76, 76, 76), (0.8, 0.85, 0.95))
        parts += run(pulse, (0, 0.42, 0.84), (45, 45, 45), (0.45, 0.50, 0.60))
        return hall(layer(*parts), rng, 0.10, 0.3, 4_000)
    if take == 3:
        times = np.arange(6) * 0.18
        parts = run(pulse, times, (57, 57, 58, 57, 57, 58), (0.75, 0.50, 0.75, 0.60, 0.65, 0.85))
        parts += run(lambda pitch: knock(pitch, 0.08), times, (83, 78, 83, 78, 83, 78), np.linspace(0.45, 0.65, 6))
        return hall(layer(*parts), rng, 0.12, 0.3, 4_000)
    parts = [(0, 0.22, sizzle(rng, 1.05, 0.4, 1.0))]
    parts += run(knock, (0.04, 0.36, 0.68), (71, 72, 73), (0.75, 0.85, 1.0))
    return hall(layer(*parts), rng, 0.10, 0.25, 6_000)


def timer1(take, rng):
    """The same voice as the fuse at 2, faster, harder and climbing."""
    if take == 1:
        times = np.cumsum([0, 0.17, 0.155, 0.14, 0.125, 0.11, 0.10, 0.09])
        parts = run(knock, times, (76, 71, 77, 72, 78, 73, 79, 80), np.linspace(0.55, 1.0, 8))
        parts += run(pulse, times[::2], (45, 46, 47, 48), (0.45, 0.50, 0.60, 0.70))
        return hall(layer(*parts), rng, 0.10, 0.25, 5_000)
    if take == 2:
        times = np.cumsum([0, 0.20, 0.17, 0.145, 0.12, 0.10, 0.085])
        parts = run(lambda pitch: beep(pitch, 0.06), times, [81] * 7, np.linspace(0.6, 0.95, 7))
        parts += [(times[-1] + 0.085, 1.0, beep(83, 0.30))]
        parts += run(pulse, (*times[::2], times[-1] + 0.085), (45, 45, 46, 46, 47), np.linspace(0.45, 0.80, 5))
        return hall(layer(*parts), rng, 0.10, 0.3, 4_500)
    if take == 3:
        times = np.arange(10) * 0.108
        parts = run(pulse, times, (57, 57, 58, 58, 59, 59, 60, 60, 61, 62), np.linspace(0.50, 0.85, 10))
        parts += run(lambda pitch: knock(pitch, 0.08), times, (83, 78) * 5, np.linspace(0.45, 0.85, 10))
        return hall(layer(*parts), rng, 0.12, 0.3, 4_500)
    times = 0.03 + np.cumsum([0, 0.19, 0.165, 0.14, 0.12, 0.10, 0.085])
    parts = [(0, 0.42, sizzle(rng, 1.0, 0.35, 1.0))]
    parts += run(knock, times, range(73, 80), np.linspace(0.6, 1.0, 7))
    return hall(layer(*parts), rng, 0.10, 0.25, 6_500)


def invalid(take, rng):
    if take == 1:
        knock = [cut(recording("vcsl/wood_click_mp.wav", drop, length=0.12), 120, 1_300) for drop in (-14, -17)]
        body = [cut(recording("x/sfx_100_v2/sfx100v2_wood_hit_02.ogg", up, length=0.12), 120, 900) for up in (3, 1)]
        parts = [(0, 0.7, knock[0]), (0, 0.5, body[0]), (0.105, 0.6, knock[1]), (0.105, 0.45, body[1])]
        return hall(layer(*parts), rng, 0.06, 0.15)
    if take == 2:
        box = found("one", "wooden_01")[0]
        knock = [cut(decay(recording(box, drop, length=0.14), 0.05), 90, 1_400) for drop in (-2, -5)]
        return hall(layer((0, 0.8, knock[0]), (0.12, 0.75, knock[1])), rng, 0.06, 0.15)
    step = "x/sfx_100_v2/sfx100v2_footstep_wood_03.ogg"
    knock = [cut(recording(step, up, length=0.10), 150, 1_300) for up in (7, 4)]
    return hall(layer((0, 0.8, knock[0]), (0.10, 0.7, knock[1])), rng, 0.05, 0.12)


MAKE = {
    "clutch": clutch, "defuse": defuse, "freeze": freeze, "defusePowerUp": power_down,
    "explosion": explosion, "rubbleClear": rubble, "timer2": timer2, "timer1": timer1,
    "invalid": invalid,
}  # fmt: skip


def press(clip, ceiling):
    """Turns loud moments down smoothly. It never clips them, which sounds cheap."""
    half = round(0.004 * RATE)
    padded = np.pad(np.abs(clip), half)
    peaks = np.max(np.lib.stride_tricks.sliding_window_view(padded, 2 * half + 1), axis=1)
    gain = np.minimum(1, ceiling / np.maximum(peaks, 1e-9))
    shape = np.hanning(2 * half + 1)
    return clip * np.convolve(np.pad(gain, half, mode="edge"), shape / shape.sum(), mode="valid")


def master(clip, target):
    clip = clip - np.mean(clip)
    clip = clip / np.max(np.abs(clip))
    for _ in range(4):
        clip = press(clip * 10 ** ((target - phone_loudness(clip)) / 20), 10 ** (-1.6 / 20))
    loud = np.flatnonzero(np.abs(clip) > 0.002)
    return fade(clip[max(0, loud[0] - 44) : loud[-1] + 1][: round(1.58 * RATE)], 0.12)


def main():
    global ROOT
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--recordings", type=Path, default=Path(__file__).parent / "recordings")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--all", action="store_true", help="every take, not only the chosen ones")
    options = parser.parse_args()
    ROOT = options.recordings
    issues = []
    for index, name in enumerate(NAMES):
        takes = range(1, TAKES.get(name, 3) + 1) if options.all else (CHOSEN[name],)
        for take in takes:
            clip = master(MAKE[name](take, np.random.default_rng(9_100 + 10 * index + take)), LOUDNESS[name])
            issues += problems(f"{name} take {take}", clip)
            folder = options.out / f"snd-t{take}" if options.all else options.out
            folder.mkdir(parents=True, exist_ok=True)
            with wave.open(str(folder / f"{name}.wav"), "wb") as out:
                out.setnchannels(1)
                out.setsampwidth(2)
                out.setframerate(RATE)
                out.writeframes(np.rint(clip * 32767).astype("<i2").tobytes())
    for issue in issues:
        print(issue, file=sys.stderr)
    return 1 if issues else 0


if __name__ == "__main__":
    sys.exit(main())
