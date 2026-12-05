"""Synthesise the PORPS console sound cues (console-spec §8.2) from scratch: sines, noise and envelopes only,
no samples, nothing downloaded. Mono 16-bit 22.05 kHz WAV, each well under 30 KB, soft plastic + paper
character (thock, not click; a marimba-ish chime; nothing casino-like).
Run: python3 scripts/gen-sfx.py   (needs numpy). Deterministic: fixed RNG seed."""
import os
import struct
import wave
import numpy as np

SR = 22050
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sfx')
rng = np.random.default_rng(58)
TARGET_RMS = 10 ** (-17 / 20)  # roughly -14 LUFS-ish loudness for short blips once peak-limited
PEAK = 0.89


def t(sec):
    return np.arange(int(SR * sec)) / SR


def env(n, attack=0.002, decay=0.05):
    x = np.arange(n) / SR
    a = np.minimum(1, x / max(attack, 1e-4))
    return a * np.exp(-x / decay)


def sine(freq, sec, decay, attack=0.002, f_end=None, amp=1.0):
    n = int(SR * sec)
    f = np.linspace(freq, f_end if f_end else freq, n)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return amp * np.sin(ph) * env(n, attack, decay)


def square(freq, sec, decay, f_end=None, amp=1.0):
    # soft square: sum of a few odd harmonics, band-limited
    n = int(SR * sec)
    f = np.linspace(freq, f_end if f_end else freq, n)
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = sum(np.sin((2 * k + 1) * ph) / (2 * k + 1) for k in range(3))
    return amp * s * env(n, 0.002, decay)


def lowpass(x, cutoff):
    a = 1 - np.exp(-2 * np.pi * cutoff / SR)
    y = np.zeros_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc += a * (v - acc)
        y[i] = acc
    return y


def highpass(x, cutoff):
    return x - lowpass(x, cutoff)


def noise(sec, decay, lp=4000, hp=0, amp=1.0, attack=0.001):
    n = int(SR * sec)
    x = rng.standard_normal(n)
    if lp:
        x = lowpass(x, lp)
    if hp:
        x = highpass(x, hp)
    return amp * x * env(n, attack, decay)


def mix(total, *parts):
    out = np.zeros(int(SR * total))
    for start, x, g in parts:
        i = int(SR * start)
        j = min(len(out), i + len(x))
        out[i:j] += g * x[: j - i]
    return out


def marimba(freq, sec=0.35, amp=1.0):
    return amp * (sine(freq, sec, 0.09) + 0.35 * sine(freq * 4, sec, 0.025) + 0.12 * sine(freq * 9.2, sec, 0.012))


def finish(x, fade_ms=6):
    x = np.asarray(x, dtype=float)
    x -= x.mean()
    n = int(SR * fade_ms / 1000)
    x[-n:] *= np.linspace(1, 0, n)
    rms = np.sqrt(np.mean(x**2)) or 1
    x = x * (TARGET_RMS / rms)
    x = np.tanh(x * 1.1) / np.tanh(1.1)  # gentle limiter
    x *= PEAK / max(np.abs(x).max(), 1e-6)
    return x


def thock(f0=150, f1=65, sec=0.09, tone=1.0, click=0.5):
    return mix(sec + 0.01, (0, sine(f0, sec, 0.03, f_end=f1, amp=tone), 1.0), (0, noise(0.02, 0.004, lp=2600, hp=300, amp=click), 1.0))


CUES = {}

CUES['key-thock-down'] = thock(165, 62, 0.1, 1.0, 0.7)
CUES['key-thock-up'] = thock(230, 130, 0.07, 0.6, 0.35)
CUES['key-tick-down'] = mix(0.05, (0, sine(1250, 0.04, 0.008, f_end=900), 0.8), (0, noise(0.012, 0.003, lp=5000, hp=900), 0.5))
CUES['key-locked-thud'] = mix(0.2, (0, sine(95, 0.1, 0.035, f_end=58), 1.0), (0.075, sine(80, 0.1, 0.03, f_end=52), 0.8), (0, noise(0.02, 0.004, lp=900), 0.5))
CUES['lever-grab'] = mix(0.07, (0, sine(260, 0.05, 0.014, f_end=190), 0.8), (0, noise(0.015, 0.003, lp=3000, hp=500), 0.4))


def clack(f, ring=0.12):
    return mix(ring + 0.02, (0, noise(0.025, 0.005, lp=3600, hp=700), 0.9), (0, sine(f, ring, 0.035, f_end=f * 0.8), 0.7), (0, sine(f * 2.4, ring, 0.015), 0.25))


CUES['lever-clack-up'] = clack(560)
CUES['lever-clack-down'] = clack(380)
CUES['lever-return-tick'] = mix(0.05, (0, sine(980, 0.03, 0.007), 0.6), (0, noise(0.01, 0.002, lp=4500, hp=1500), 0.3))
CUES['lever-fire'] = mix(0.26, (0, clack(500, 0.08), 1.0), (0.05, square(440, 0.14, 0.07, f_end=880), 0.25))
CUES['dial-tick'] = mix(0.04, (0, sine(1900, 0.03, 0.005), 0.7), (0, noise(0.01, 0.002, lp=6000, hp=1800), 0.4))
CUES['knob-end-bump'] = mix(0.16, (0, sine(120, 0.12, 0.04, f_end=70), 1.0), (0, noise(0.02, 0.004, lp=1400), 0.6), (0.012, sine(310, 0.08, 0.02), 0.25))
CUES['knob-locked'] = mix(0.24, (0, square(310, 0.09, 0.045, f_end=270), 0.35), (0.1, square(250, 0.11, 0.05, f_end=200), 0.35))


def whoosh():
    n = int(SR * 0.28)
    x = rng.standard_normal(n)
    out = np.zeros(n)
    # sweep a one-pole band by moving the cutoff up then down
    sweep = 500 + 2600 * np.sin(np.linspace(0, np.pi, n)) ** 1.2
    lo = hi = 0.0
    for i in range(n):
        a = 1 - np.exp(-2 * np.pi * sweep[i] / SR)
        lo += a * (x[i] - lo)
        hi += 0.02 * (lo - hi)
        out[i] = lo - hi
    return out * np.sin(np.linspace(0, np.pi, n)) ** 1.6


CUES['mode-switch-whoosh'] = whoosh()


def boot_hum():
    tt = t(0.5)
    a = np.sin(np.pi * tt / 0.5) ** 1.5
    return a * (np.sin(2 * np.pi * 110 * tt) + 0.5 * np.sin(2 * np.pi * 165 * tt) + 0.25 * np.sin(2 * np.pi * 55 * tt)) * (1 + 0.15 * np.sin(2 * np.pi * 9 * tt)) * np.linspace(0.6, 1, len(tt))


CUES['boot-hum'] = boot_hum()
CUES['boot-chime'] = mix(0.6, (0.0, marimba(523.25, 0.4), 0.8), (0.1, marimba(659.25, 0.4), 0.8), (0.2, marimba(783.99, 0.4), 0.8), (0.3, marimba(1046.5, 0.3), 0.7))
CUES['win-stamp'] = mix(0.6, (0, thock(120, 55, 0.14, 1.0, 1.0), 1.0), (0, noise(0.06, 0.012, lp=2200, hp=400), 0.5), (0.1, marimba(659.25, 0.3), 0.55), (0.18, marimba(783.99, 0.3), 0.55), (0.26, marimba(1046.5, 0.32), 0.6))


def flutter():
    n = int(SR * 0.5)
    x = highpass(lowpass(rng.standard_normal(n), 7500), 2200)
    # irregular little paper flaps
    gate = np.zeros(n)
    for c in sorted(rng.uniform(0, 0.42, 14)):
        i = int(c * SR)
        m = int(SR * rng.uniform(0.012, 0.03))
        gate[i : i + m] += np.hanning(m)[: n - i] * rng.uniform(0.4, 1)
    return x * np.minimum(gate, 1) * np.linspace(1, 0.3, n)


CUES['confetti-flutter'] = flutter()
CUES['loss-boop'] = mix(0.55, (0, marimba(392.0, 0.3, 0.9), 1.0), (0.14, marimba(329.63, 0.3, 0.9), 0.85), (0.28, marimba(261.63, 0.3, 0.9), 0.8))
CUES['wheel-ratchet'] = mix(0.03, (0, sine(1400, 0.02, 0.004), 0.7), (0, noise(0.008, 0.0015, lp=5000, hp=1200), 0.5))


def ink_roll():
    n = int(SR * 0.5)
    x = lowpass(rng.standard_normal(n), 420)
    drum = 0.55 + 0.45 * np.sin(2 * np.pi * 26 * t(0.5) - 1.0)
    return x * drum * np.sin(np.pi * np.arange(n) / n) ** 0.7


CUES['ink-roll'] = ink_roll()
# Extra (not in spec §8.2): the Lucky wheel settling on its segment; a soft thock + one marimba note.
CUES['wheel-land'] = mix(0.4, (0, thock(140, 70, 0.1, 1.0, 0.8), 1.0), (0.04, marimba(587.33, 0.3), 0.7))

os.makedirs(OUT, exist_ok=True)
total = 0
for name, x in CUES.items():
    y = (finish(x) * 32767).astype('<i2')
    path = os.path.join(OUT, f'{name}.wav')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(y.tobytes())
    size = os.path.getsize(path)
    total += size
    assert size < 30 * 1024, (name, size)
    print(f'{name:20s} {len(y) / SR * 1000:5.0f} ms {size / 1024:5.1f} KB')
print(f'{len(CUES)} cues, {total / 1024:.0f} KB total')
