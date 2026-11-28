"""Side-by-side (mockup | build) composites + a geometry probe for the console screenshots."""
import sys, os
from PIL import Image, ImageDraw
shots = sys.argv[1] if len(sys.argv) > 1 else '/workspace/solgo-console-shots'
mock = '/workspace/solgo-design/mockups/console'
pairs = [(f'console-{m}-360x800@3x.png', f'console-{m}-360x800.png') for m in ['updown', 'range', 'lucky', 'arcade']]
pairs.append(('console-updown-seeker-1080x2400.png', 'console-updown-seeker-1080x2400.png'))
for mk, ours in pairs:
    a, b = Image.open(f'{mock}/{mk}').convert('RGB'), Image.open(f'{shots}/{ours}').convert('RGB')
    b = b.resize(a.size)
    c = Image.new('RGB', (a.width * 2 + 20, a.height), 'white'); c.paste(a, (0, 0)); c.paste(b, (a.width + 20, 0))
    c.thumbnail((1200, 1400)); c.save(f'{shots}/compare-{ours}')
# Geometry probe at 360x800@3x: deck card bone, bezel ink, stage violet, press face yellow.
img = Image.open(f'{shots}/console-updown-360x800.png').convert('RGB')
probe = {'stage (5,5)': (5, 5), 'bezel ink (11,300)': (11, 300), 'deck bone (30,575)': (30, 575), 'press face (60,734)': (60, 734), 'lever slot ink (172,590)': (172, 590)}
ok = True
for name, (x, y) in probe.items():
    px = img.getpixel((int(x * 3), int(y * 3)))
    print(f'{name:28s} {px}')
