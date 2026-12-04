// Run: npx tsx src/features/console/console-geometry.check.ts — sanity checks for the neon deck geometry.
import assert from 'node:assert/strict'
import { consoleGeometry, type Rect } from './console-geometry'

const inside = (a: Rect, W: number, H: number, msg: string) => assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= W && a.y + a.h <= H, `${msg} off the window`)
const apart = (a: Rect, b: Rect, msg: string) =>
  assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${msg} overlap`)

for (const [W, H] of [
  [360, 800],
  [1080 / 2.75, 2400 / 2.75],
  [412, 915],
  [320, 640],
]) {
  const g = consoleGeometry(W, H)
  const keys: [string, Rect][] = [
    ['up', g.up],
    ['down', g.down],
    ['act', g.act],
    ['wheelSlot', g.wheelSlot],
    ['menu', g.menu],
    ['home', g.home],
    ['stakeWin', g.stakeWin],
  ]
  for (const [n, r] of keys) inside(r, W, H, `${n} @${W}x${H}`)
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) apart(keys[i][1], keys[j][1], `${keys[i][0]}/${keys[j][0]} @${W}x${H}`)
  // the action key sits in the notch, below the content area and right of the strip
  assert.ok(g.act.y >= g.notch.y && g.act.x >= g.notch.x, `act in notch @${W}x${H}`)
  assert.ok(g.content.h > 300, `content tall enough @${W}x${H}: ${g.content.h}`)
  assert.ok(g.strip.w > 150 && g.strip.h > 60, `strip room @${W}x${H}`)
  assert.ok(g.stakeWin.w >= 48, `stake window wide enough @${W}x${H}: ${g.stakeWin.w}`)
}
console.log('console geometry (neon deck) OK')
