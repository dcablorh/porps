"""Synthesise the PORPS control textures from scratch: filtered noise and periodic patterns only,
nothing downloaded, no licences. Every map is seamlessly tileable (FFT noise is periodic by
construction) and deterministic (fixed RNG seed).

Per material it writes two 256x256 PNGs into assets/textures/:
  <name>-tone.png    greyscale, mean ~0.5. Used as a multiply/overlay on 2D keys and as the
                     colour/roughness detail map under Three.js (tinted by the material colour).
  <name>-normal.png  tangent-space normal map derived from the same height field.
  <name>-grain.png   RGBA overlay for flat 2D surfaces (React Native has no multiply blend): white where the
                     tone is above mid-grey, black where below, alpha = strength. Averages out to no colour shift.

Materials (what each control uses):
  rubber   matte fine grain          keypad keys, round keys
  plastic  glossy moulded speckle    PRESS pill, main bet/confirm buttons
  metal    brushed, anisotropic      lever stem, dial rim plate
  knurl    diamond knurling          dial skirt
  leather  pebbled grain             Lucky wheel rim, lever ball
  paper    riso fibre / ink grain    flat overlay on the paper-style 2D surfaces

Run: python scripts/gen-textures.py   (needs numpy + Pillow)."""
import os

import numpy as np
from PIL import Image

N = 256
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'textures')
rng = np.random.default_rng(58)


def noise():
    return rng.standard_normal((N, N))


def bandpass(img, lo, hi, ax=1.0, ay=1.0):
    """Keep spatial frequencies between lo and hi (cycles per tile). ax/ay stretch the filter to make it anisotropic."""
    f = np.fft.fft2(img)
    fx = np.fft.fftfreq(N)[None, :] * N / ax
    fy = np.fft.fftfreq(N)[:, None] * N / ay
    r = np.hypot(fx, fy)
    mask = ((r >= lo) & (r <= hi)).astype(float)
    # soften the band edges so there is no ringing
    mask = np.fft.ifft2(np.fft.fft2(mask) * np.fft.fft2(np.outer(np.hanning(5), np.hanning(5)), s=(N, N))).real
    mask = mask / (mask.max() or 1)
    return np.fft.ifft2(f * mask).real


def norm(h):
    h = h - h.min()
    return h / (h.max() or 1)


def to_tone(h, contrast):
    """Height 0..1 -> greyscale around 0.5 so it multiplies/overlays without shifting the base colour."""
    # centre on the field's own mean (not 0.5) so every map averages ~0.5 and never shifts the base colour
    return np.clip(0.5 + (h - h.mean()) * contrast, 0, 1)


def to_normal(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    nz = np.ones_like(h)
    ln = np.sqrt(gx**2 + gy**2 + nz**2)
    return np.stack([(-gx / ln) * 0.5 + 0.5, (-gy / ln) * 0.5 + 0.5, nz / ln * 0.5 + 0.5], axis=-1)


def save(name, height, contrast, strength):
    os.makedirs(OUT, exist_ok=True)
    h = norm(height)
    Image.fromarray((to_tone(h, contrast) * 255).astype(np.uint8), 'L').save(os.path.join(OUT, f'{name}-tone.png'), optimize=True)
    Image.fromarray((to_normal(h, strength) * 255).astype(np.uint8), 'RGB').save(os.path.join(OUT, f'{name}-normal.png'), optimize=True)
    d = to_tone(h, contrast) - 0.5
    alpha = np.clip(np.abs(d) * 2.4, 0, 1)
    rgb = np.where(d[..., None] >= 0, 255, 0).astype(np.uint8).repeat(3, axis=-1)
    Image.fromarray(np.dstack([rgb, (alpha * 255).astype(np.uint8)]), 'RGBA').save(os.path.join(OUT, f'{name}-grain.png'), optimize=True)


def rubber():
    # fine isotropic grain with a little coarser mottling
    return norm(bandpass(noise(), 40, 120)) * 0.75 + norm(bandpass(noise(), 6, 20)) * 0.25


def plastic():
    # mostly smooth with sparse moulding speckle and very slow surface waviness
    sp = bandpass(noise(), 60, 128)
    sp = np.where(sp > np.percentile(sp, 97.5), sp, 0)
    return norm(norm(bandpass(noise(), 1, 4)) * 0.55 + norm(sp) * 0.45)


def metal():
    # brushed: strong stretching along x (low horizontal frequency, high vertical frequency)
    a = bandpass(noise(), 0, 128, ax=0.06, ay=1.0)
    b = bandpass(noise(), 0, 128, ax=0.18, ay=1.0)
    return norm(norm(a) * 0.7 + norm(b) * 0.3)


def knurl():
    # diamond knurling: two crossed periodic ridges (exact integer cycles keeps it tileable)
    y, x = np.mgrid[0:N, 0:N] / N
    k = 16
    d = (np.cos(2 * np.pi * k * (x + y)) + np.cos(2 * np.pi * k * (x - y))) / 2
    return norm(d + 0.08 * bandpass(noise(), 40, 100))


def leather():
    # pebbled: cell-like blobs from the ridge of a band-passed field
    base = bandpass(noise(), 8, 22)
    cells = 1.0 - np.abs(norm(base) - 0.5) * 2
    return norm(cells**1.6 * 0.8 + norm(bandpass(noise(), 40, 110)) * 0.2)


def paper():
    # riso: short random fibres plus ink-grain
    fib = bandpass(noise(), 0, 110, ax=0.35, ay=1.0) + bandpass(noise(), 0, 110, ax=1.0, ay=0.35)
    return norm(norm(fib) * 0.6 + norm(bandpass(noise(), 50, 128)) * 0.4)


# name, builder, tone contrast, normal strength
MATERIALS = [
    ('rubber', rubber, 0.9, 2.2),
    ('plastic', plastic, 0.55, 1.2),
    ('metal', metal, 0.8, 1.6),
    ('knurl', knurl, 1.0, 3.4),
    ('leather', leather, 0.95, 3.0),
    ('paper', paper, 0.7, 1.0),
]

if __name__ == '__main__':
    for name, build, contrast, strength in MATERIALS:
        save(name, build(), contrast, strength)
        print('wrote', name)
