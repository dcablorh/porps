# PORPS — "Arcade Sketchpad" design bible

Merged direction for the full redesign: **Aaply** (digital sketchpad, electric highlighter, light
gray canvas, everything flat and rounded, bold black type) + **Obscura** (8-bit arcade on cloud
paper, pixel display type, hairline cards, single signal-orange voice).

Replaces the current deep-dark neon handheld palette in `app/src/features/theme/pop-theme.ts`.
It does **not** change the handheld shell idea — the console becomes a light, paper-toned device
instead of a neon one.

---

## 1. Platform mode

**Cross-platform premium neutral** — safe-area discipline, one bottom tab bar, sheets for
secondary tasks. Pixel display type carries the arcade voice; everything readable is a
clean geometric sans.

## 2. Tokens — color

| Name | Value | Role |
| --- | --- | --- |
| Cloud Canvas | `#f2f2f2` | App background. Always carries the faint dot grid. |
| Sky Wash | `#e3f1fe` | Atmospheric tint blocks: hero bands, empty states, onboarding plates. |
| Paper White | `#ffffff` | Every card, sheet, row, key face. |
| Carbon Ink | `#000000` | Display type, icon strokes, black pill fills — the structural ink. |
| Graphite Ink | `#232629` | Body copy and numbers below display size. Never pure black. |
| Slate Pencil | `#5c6066` | Secondary copy, units, captions. |
| Ash Mist | `#989ea4` | Tertiary, placeholders, disabled. |
| Hairline | `#e6e6e6` | 1px borders, dividers, dot-grid color. |
| **Highlighter Yellow** | `#e6e51e` | Primary brand fill: CALL key, selected state, rank chips, highlight washes. |
| Sunbeam | `#fff705` | Highlight frame (2px) around grouped/featured blocks only. |
| **Signal Orange** | `#ff5e24` | The one loud accent: live/active indicator, primary confirm, focus ring. |
| Annotation Red | `#f34646` | Loss, DOWN, errors, destructive. |
| Signal Blue | `#466cf3` | Chart line, links, range band, neutral info. |
| Peach Wash | `#ff8562` | Soft wash behind grouped mockup/cluster blocks only — never a full screen. |
| Ember Crust | `#6c3200` | Exactly one dark band per app (the deck / console footer). |

**Up / Down semantics:** UP = Highlighter Yellow fill with Carbon ink. DOWN = Annotation Red fill
with Paper White ink. No green is introduced — yellow carries "gain" so the palette stays four
hues.

## 3. Tokens — type

| Family | Use |
| --- | --- |
| **Jersey 10** (pixel, Game Boy register) | Display only, ≥24px: prices, countdowns, multipliers, mode names, section titles, balance. Never body, labels, or buttons. |
| **Manrope** 400/500/600/700 | Everything readable: body, labels, buttons, tabs, captions, table rows. |

| Role | Family | Weight | Size | Tracking |
| --- | --- | --- | --- | --- |
| display | Jersey 10 | 400 | 48–56 | -0.03em |
| price / hero metric | Jersey 10 | 400 | 40–48 | -0.02em |
| heading | Jersey 10 | 400 | 28–32 | -0.02em |
| body | Manrope | 500 | 16 | normal |
| label / button | Manrope | 600 | 16 | normal |
| caption | Manrope | 500 | 13–14 | normal |

Rules: pixel type is a voice, not a texture — below 24px it is unreadable, so it is never shrunk to
fit. If a pixel headline won't fit, cut words. Minimum readable size anywhere: 13px.

## 4. Tokens — shape, space, elevation

- **Radius:** pill `9999` for every button, tag, chip, toggle and tab; cards `28`; large panels `32`;
  inputs `16`; pixel-art panels and mockup frames `8` (the only sharp-ish corner, it signals "8-bit").
- **Spacing:** 8px base. Card padding 20 (compact) / 24 (default) / 32 (hero). Section gap 32–48.
  Element gap 12–16. Generous, never cramped: one idea per screen block.
- **Elevation:** cards use the cool 4-layer soft stack
  `0 27px 11px rgba(15,34,52,.01), 0 15px 9px rgba(15,34,52,.02), 0 7px 7px rgba(15,34,52,.04), 0 2px 4px rgba(15,34,52,.04)`.
  The floating tab bar / nav uses the single `rgba(0,0,0,.2) 0 10px 10px -5px`. Never both on one
  element, never glows.
- **Texture:** 20px dot grid in `#e6e6e6` on the canvas. Flat fills everywhere else — no gradients,
  no glass, no neon.

## 5. Navigation

Bottom tab bar (pill, white, single shadow) — **Play · Modes · Board · You**. Mode screens and
sheets stack over it. The handheld console shell (deck + keys) stays as the signature device, but
re-skinned light: Paper White body, Signal Orange rim, Highlighter Yellow key faces, Ember Crust
band for the deck.

## 6. Signature devices (must repeat on every screen)

1. **Pixel display trio** — every screen has exactly one Jersey 10 focal metric (price / multiplier
   / countdown / rank), set large, in Carbon ink.
2. **Yellow–black pill pair** — the decisive action is always Highlighter Yellow fill + Carbon text,
   paired with a Carbon fill + Paper White text companion. Never split, never restyle.
3. **Dot-grid cloud canvas** — `#f2f2f2` + dot grid, with Sky Wash blocks and 2–3 8-bit pixel cloud
   sprites drifting in margins (never centered, never behind text, ≤120px).
4. **Highlight wash** — the active/selected card gets a Highlighter Yellow wash at full fill, not a
   thin outline; featured groups get the 2px Sunbeam frame.

## 7. Per-screen intent

| Screen | One focal point | Notes |
| --- | --- | --- |
| Onboarding 1/3 connect | Pixel headline | Sky wash plate, wallet pill, "how it works" ghost |
| Onboarding 2/3 gate | Toggle cells | 18+, play money, loss limit; single white card |
| Onboarding 3/3 how a round works | 3-step pixel numbering | one image, short copy |
| Home / mode grid | Live price ticker | Up/Down, Range, Lucky, Moonshot tiles, Yellow wash on the last played |
| Up / Down | Price + countdown | UP yellow / DOWN red keys, stake pills, CALL pair |
| Range | Band visual | Signal Blue band, same key logic |
| Lucky wheel | The wheel | Yellow/black segments, one SPIN pair |
| Moonshot | Multiplier ladder | Pixel multiplier as the hero metric |
| Arcade (candle recall / tick sniper) | The puzzle | Keeping arcade chrome minimal: timer + one input |
| Leaderboard | Top-3 podium | Rank rows, yellow rank chips |
| Bets / history | Result rows | Win = yellow chip, loss = red chip, no green |
| Settings | Grouped cells | Manrope list, pill toggles |
| States (offline / paused / tx failed) | One message + one action | Sky wash, single CTA |

## 8. Banned

Dark backgrounds, neon glow, purple-blue gradients, glassmorphism, fixed-width website layouts,
nested cards inside cards, more than 4 hues, shadows on cards *and* nav, pixel type under 24px,
body copy under 13px, green as a fifth accent, second brand color, Emoji-as-standalone-decoration
outside headlines.

---

## 9. Handheld + cartridge — the Playdate merge

A third reference (Playdate) settled the last open question: the app should read as a **physical handheld game
system**, and it should be **colourful** without becoming noisy. Three changes only.

**Warmth.** Sunbeam Yellow `#ffc500` replaces the acid highlighter `#e6e51e` as the brand fill, and Carbon moves
from `#000000` to warm `#312f27` so it sits on yellow and white without vibrating. Recessed surfaces are Fog
`#efefef`; Sand `#e9e4d9` is available for callouts.

**A voice for interaction.** Electric Violet `#7700ff` takes over everything *interactive that is not the primary
action*: glyphs, links, focus rings, the active console key outline, menu arrowheads. Signal Orange `#ff5e24` is
demoted to **LIVE / urgency only** (the live dot, the running clock). The primary action stays Sunbeam.

**Cartridges.** Each game owns one hue, used as a 6px band and a tinted glyph — never body text, never a full fill:

| Mode | Cartridge | Hex |
| --- | --- | --- |
| Up / Down | Sunbeam | `#ffc500` |
| Range | Electric Violet | `#7700ff` |
| Lucky | Signal Orange | `#ff5e24` |
| Moonshot | Signal Blue | `#466cf3` |
| Arcade | Peach | `#ff8562` |
| Ranks | Carbon | `#312f27` |

The cartridge shows up three times and nowhere else: the band on each home tile, the label band under the
handheld's wordmark (reflecting the active mode), and the left edge of each row in the console menu.

**Unchanged:** Jersey 10 for every number, Manrope for everything readable, pills for anything you press, 28px
cards, one soft card shadow, no gradients, no glow.
