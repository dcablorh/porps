"""Side-by-side (mockup | build) composites + a TickBox v2 geometry probe for the console screenshots.
Usage: python3 scripts/console-compare.py [shotsDir]   (needs Pillow, numpy)"""
import sys
import numpy as np
from PIL import Image

shots = sys.argv[1] if len(sys.argv) > 1 else '/workspace/solgo-console-shots/v2'
mock = '/workspace/solgo-design/mockups/console'
pairs = [(f'console-{m}-360x800@3x.png', f'console-{m}-360x800.png') for m in ['updown', 'range', 'lucky', 'moonshot', 'arcade']]
pairs.append(('console-updown-lowdata-360x800@3x.png', 'console-updown-lowdata-360x800.png'))
pairs.append(('console-updown-seeker-1080x2400.png', 'console-updown-seeker-1080x2400.png'))
for mk, ours in pairs:
    a, b = Image.open(f'{mock}/{mk}').convert('RGB'), Image.open(f'{shots}/{ours}').convert('RGB')
    b = b.resize(a.size)
    c = Image.new('RGB', (a.width * 2 + 20, a.height), 'white')
    c.paste(a, (0, 0)); c.paste(b, (a.width + 20, 0))
    c.thumbnail((1200, 1400)); c.save(f'{shots}/compare-{ours}')

# Deck region (dp y 544..800 on 360x800) is the fixed-geometry part: mean abs channel diff vs the mockup (0 = identical).
print('deck-region mean |diff| (0-255), shell + keys + knobs + lever; text/labels differ by fonts:')
for m in ['updown', 'range', 'lucky', 'moonshot', 'arcade']:
    a = np.asarray(Image.open(f'{mock}/console-{m}-360x800@3x.png').convert('RGB'), dtype=float)
    b = np.asarray(Image.open(f'{shots}/console-{m}-360x800.png').convert('RGB').resize((a.shape[1], a.shape[0])), dtype=float)
    y0 = 544 * 3
    print(f'  {m:9s} deck {np.abs(a[y0:] - b[y0:]).mean():5.1f}   whole {np.abs(a - b).mean():5.1f}')

# Geometry probe at 360x800@3x (dp coords from console-geometry.json v2.0-tickbox): colour must match the mockup.
A = Image.open(f'{mock}/console-updown-360x800@3x.png').convert('RGB')
B = Image.open(f'{shots}/console-updown-360x800.png').convert('RGB').resize(A.size)
probe = {
    'screen top-left (24,70)': (24, 70),
    'bezel ink (12,300)': (12, 300),
    'deck bone (30,575)': (30, 575),
    'mode knob top (73,606)': (73, 606),
    'lever slot ink (177,600)': (177, 600),
    'stake knob top (284,606)': (284, 606),
    'press face (90,730)': (90, 730),
    'menu key (40,730)': (40, 730),
    'sound key (320,730)': (320, 730),
}
bad = 0
for name, (x, y) in probe.items():
    pa, pb = A.getpixel((x * 3, y * 3)), B.getpixel((x * 3, y * 3))
    d = max(abs(i - j) for i, j in zip(pa, pb))
    bad += d > 48
    print(f'  {name:26s} mock {pa} ours {pb} {"ok" if d <= 48 else "DIFF"}')
print('geometry probe:', 'OK' if bad == 0 else f'{bad} probe(s) differ')
