// @ts-nocheck
/* Porps design kit: inline SVG icons, chart, synth floor, countdown ring, shared demo data. Demo values only (devnet). */
/* eslint-disable */
// Ported from the Porps design kit (/workspace/porps-design/src/kit.js): SVG strings for icons, charts and rings.
export const K: any = {};
K.icon = {
  up: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 14 14"><path d="M7 1.6 13 12H1z" fill="${c}"/></svg>`,
  down: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 14 14"><path d="M7 12.4 1 2h12z" fill="${c}"/></svg>`,
  clock: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="1.8"><circle cx="8" cy="8" r="6.2"/><path d="M8 4.6V8l2.4 1.6" stroke-linecap="round"/></svg>`,
  users: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="1.8"><circle cx="6" cy="5.4" r="2.6"/><path d="M1.6 14c.4-2.6 2.2-4 4.4-4s4 1.4 4.4 4"/><path d="M10.6 3.2a2.4 2.4 0 0 1 0 4.6M12.2 10.2c1.2.5 2 1.8 2.2 3.8" stroke-linecap="round"/></svg>`,
  bars: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="${c}"><rect x="2" y="8" width="3" height="6" rx="1"/><rect x="6.5" y="4" width="3" height="10" rx="1"/><rect x="11" y="1.5" width="3" height="12.5" rx="1"/></svg>`,
  pool: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="1.8"><path d="M2 5c2-1.6 4-1.6 6 0s4 1.6 6 0M2 9c2-1.6 4-1.6 6 0s4 1.6 6 0M2 13c2-1.6 4-1.6 6 0s4 1.6 6 0" stroke-linecap="round"/></svg>`,
  close: (s = 16, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>`,
  back: (s = 16, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 8H3.5M7.5 3.5 3 8l4.5 4.5"/></svg>`,
  ext: (s = 12, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 12 12" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"><path d="M4 2h6v6M10 2 3 9"/></svg>`,
  wallet: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="1.8"><rect x="1.8" y="3.6" width="12.4" height="9.6" rx="2"/><path d="M10.4 8.4h3.8"/><circle cx="11" cy="8.4" r=".6" fill="${c}"/></svg>`,
  info: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="1.8"><circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v4M8 4.8v.2" stroke-linecap="round"/></svg>`,
  check: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5 6.5 12 13 4.5"/></svg>`,
  oracle: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="1.8"><circle cx="8" cy="8" r="2.2"/><path d="M3.2 3.2a6.8 6.8 0 0 0 0 9.6M12.8 3.2a6.8 6.8 0 0 1 0 9.6" stroke-linecap="round"/></svg>`,
  grid: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="${c}"><rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1.4"/><rect x="9" y="1.5" width="5.5" height="5.5" rx="1.4"/><rect x="1.5" y="9" width="5.5" height="5.5" rx="1.4"/><rect x="9" y="9" width="5.5" height="5.5" rx="1.4"/></svg>`,
  ticket: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="1.8"><path d="M2 4.2h12v2.4a1.6 1.6 0 0 0 0 3.2v2.4H2V9.8a1.6 1.6 0 0 0 0-3.2z" stroke-linejoin="round"/><path d="M9.6 4.4v7.4" stroke-dasharray="1.6 1.6"/></svg>`,
  stats: (s = 14, c = 'currentColor') => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1.8 12.6 6 8l3 3 5.2-6.4"/><path d="M10.6 4.6h3.6v3.6"/></svg>`,
};

/* seeded walk ending at `end` (only used by the landing device art) */
K.walk = (seed, n, start, end, vol) => {
  let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  const p = [start];
  for (let i = 1; i < n; i++) p.push(p[i - 1] + r() * vol);
  const drift = (end - p[n - 1]);
  return p.map((v, i) => +(v + drift * (i / (n - 1))).toFixed(3));
};

/* SynthGrid (console-screens SynthGrid): perspective floor that fades up into the panel */
K.synth = (w, h, { color = '#3dff9a', opacity = 0.22, fade = '#101614', id = 'sg' } = {}) => {
  const W = 400; let d = '';
  for (let i = 0; i < 17; i++) { const t = (i - 8) / 8; d += `M${W / 2 + t * 60} 0 L${W / 2 + t * 420} ${h} `; }
  const hs = [0.02, 0.09, 0.18, 0.3, 0.45, 0.64, 0.88].map(f => `<line x1="0" x2="${W}" y1="${f * h}" y2="${f * h}" stroke="${color}" stroke-opacity="${opacity}" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join('');
  return `<svg class="floor" width="${w}" height="${h}" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${fade}" stop-opacity="1"/><stop offset=".7" stop-color="${fade}" stop-opacity="0"/></linearGradient></defs><path d="${d}" stroke="${color}" stroke-opacity="${opacity}" stroke-width="1" vector-effect="non-scaling-stroke"/>${hs}<rect width="${W}" height="${h}" fill="url(#${id})"/></svg>`;
};

/* Sparkline (modes/sparkline): dashed grid, glowing lime line, sunburst end dot, labelled reference lines */
K.spark = (pts, w, h, { strike, strikeLabel, id = 'sp', padTop = 10, padBot = 10, labelSide = 'left', grid = true, area = true } = {}) => {
  const vals = [...pts, ...(strike != null ? [strike] : [])];
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.14; lo -= pad; hi += pad;
  const y = v => padTop + (1 - (v - lo) / (hi - lo)) * (h - padTop - padBot);
  const x0 = 8, x1 = w - 18; const step = (x1 - x0) / (pts.length - 1);
  const P = pts.map((v, i) => [x0 + i * step, y(v)]);
  const d = P.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  let g = '';
  if (grid) {
    for (let i = 1; i < 4; i++) g += `<line x1="0" x2="${w}" y1="${(h / 4) * i}" y2="${(h / 4) * i}" stroke="rgba(233,255,243,.16)" stroke-opacity=".6" stroke-dasharray="2 4"/>`;
    for (let i = 1; i < 6; i++) g += `<line y1="0" y2="${h}" x1="${(w / 6) * i}" x2="${(w / 6) * i}" stroke="rgba(233,255,243,.16)" stroke-opacity=".6" stroke-dasharray="2 4"/>`;
  }
  let s = '';
  if (strike != null) {
    const sy = y(strike); const lbl = strikeLabel || `STRIKE ${strike.toFixed(2)}`; const lw = lbl.length * 6.5 + 16;
    const lx = labelSide === 'left' ? 8 : w - lw - 8;
    // put the label on the side of the dashed line the price line is NOT on, under the label's span
    const span = P.filter(p => p[0] >= lx - 4 && p[0] <= lx + lw + 4);
    const above = span.filter(p => p[1] < sy - 2).length; const below = span.filter(p => p[1] > sy + 2).length;
    let ly = above > below ? sy + 4 : sy - 21;
    if (ly < 2) ly = sy + 4; if (ly + 17 > h - 2) ly = sy - 21;
    s = `<line x1="0" x2="${w}" y1="${sy}" y2="${sy}" stroke="#e9fff3" stroke-opacity=".55" stroke-width="1.5" stroke-dasharray="5 5"/>
      <rect x="${lx}" y="${ly}" width="${lw}" height="17" rx="8.5" fill="#17201d" stroke="rgba(233,255,243,.35)"/>
      <text x="${lx + lw / 2}" y="${ly + 12}" text-anchor="middle" font-family="Chakra Petch" font-weight="600" font-size="10" letter-spacing=".6" fill="#e9fff3">${lbl}</text>`;
  }
  const last = P[P.length - 1];
  const ar = area ? `<path d="${d}L${last[0]} ${h}L${x0} ${h}Z" fill="url(#${id}a)"/>` : '';
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>
    <linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3dff9a" stop-opacity=".16"/><stop offset="1" stop-color="#3dff9a" stop-opacity="0"/></linearGradient>
    <filter id="${id}g" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="3.2"/></filter></defs>
    ${g}${ar}
    <path d="${d}" fill="none" stroke="#3dff9a" stroke-width="5" stroke-opacity=".55" filter="url(#${id}g)"/>
    <path d="${d}" fill="none" stroke="#3dff9a" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>${s}
    <circle cx="${last[0]}" cy="${last[1]}" r="9" fill="#ffd23a" fill-opacity=".28"/><circle cx="${last[0]}" cy="${last[1]}" r="4.5" fill="#ffd23a"/></svg>`;
};

/* Countdown ring (CountdownBadge, with the SVG ring the spec asked for) */
K.ring = (size, left, total, text, { stroke = 4, color = '#3dff9a', font = 13 } = {}) => {
  const r = (size - stroke) / 2 - 1, c = 2 * Math.PI * r, f = left / total;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex:none"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="#080b0a" stroke="rgba(233,255,243,.16)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})" style="filter:drop-shadow(0 0 4px ${color})"/>
    <text x="50%" y="50%" dy=".36em" text-anchor="middle" font-family="Chakra Petch" font-weight="600" font-size="${font}" fill="#e9fff3" style="font-variant-numeric:tabular-nums">${text}</text></svg>`;
};

K.coin = (size, label = 'P', cls = '') => `<span class="coin ${cls}" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.44)}px">${label}</span>`;


export const I: any = K.icon;
