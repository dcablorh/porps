"""Regenerates src/byte/watch.ts from src/byte/watch.html (the spectator page is embedded so the bundle stays one file)."""
import json, os
d = os.path.join(os.path.dirname(__file__), '..', 'src', 'byte')
html = open(os.path.join(d, 'watch.html')).read()
open(os.path.join(d, 'watch.ts'), 'w').write('// Generated from watch.html by scripts/byte-gen-watch.py — edit the .html, then regenerate.\nexport const WATCH_HTML = ' + json.dumps(html) + '\n')
