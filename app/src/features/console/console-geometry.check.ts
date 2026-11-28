// Run: npx tsx src/features/console/console-geometry.check.ts — compares against console-geometry.json v2.0-tickbox.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { consoleGeometry } from './console-geometry'

const near = (a: number, b: number, msg: string) => assert.ok(Math.abs(a - b) < 0.06, `${msg}: ${a} vs ${b}`)

const base = consoleGeometry(360, 800)
assert.deepEqual(base.screen, { x: 16, y: 64, w: 322, h: 464, r: 8 })
assert.deepEqual(base.insets, { left: 16, top: 64, right: 22, bottom: 272 })
assert.equal(base.deckY, 544)
assert.equal(base.bb - base.deckY, 226)
assert.deepEqual(base.bezel, { x: 10, y: 58, w: 334, h: 476, r: 14 })
assert.equal(base.mode.cx, 73.2)
assert.equal(base.stake.cx, 280.8)
assert.equal(base.mode.cy, 624)
assert.deepEqual([base.lever.up, base.lever.mid, base.lever.down, base.lever.travel], [578, 624, 670, 46])
assert.equal(base.lever.cx, 177)
assert.deepEqual(base.press, { x: 74, y: 704, w: 206, h: 52, depth: 6 })
assert.deepEqual([base.menuKey.cx, base.menuKey.cy, base.soundKey.cx, base.soundKey.cy], [44, 730, 310, 730])
assert.equal(base.press.w, base.fw - 140)

const seeker = consoleGeometry(1080 / 2.75, 2400 / 2.75)
near(seeker.screen.h, 536.73, 'seeker screen h')
near(seeker.deckY, 616.73, 'seeker deckY')
near(seeker.press.w, 238.73, 'seeker press w')
near(seeker.soundKey.cx, 342.73, 'seeker sound key x')
assert.equal(seeker.deckY + 226, seeker.bb)

// Taller phones only grow the screen.
const tall = consoleGeometry(360, 900)
assert.equal(tall.bb - tall.deckY, 226)
assert.equal(tall.screen.h - base.screen.h, 100)

// Cross-check against the Designer JSON when the design folder is on this machine.
const json = '/workspace/solgo-design/brand/console/console-geometry.json'
if (existsSync(json)) {
  const j = JSON.parse(readFileSync(json, 'utf8'))
  assert.equal(j.version, '2.0-tickbox')
  const b = j.baseline_360x800_dp
  assert.deepEqual(base.screen, b.screen)
  assert.deepEqual(base.press, b.press)
  assert.equal(base.lever.slotY, b.lever.slotY)
  assert.equal(base.mode.cx, b.modeDial.cx)
  const s = j.seeker_393x873_dp
  near(seeker.lever.cx, s.lever.cx, 'seeker lever cx')
  near(seeker.screen.h, s.screen.h, 'seeker screen h (json)')
}
console.log('console geometry v2.0-tickbox OK')
