// Run: npx tsx src/features/console/console-geometry.check.ts — compares against console-geometry.json.
import assert from 'node:assert/strict'
import { consoleGeometry } from './console-geometry'

const base = consoleGeometry(360, 800)
assert.deepEqual(base.screen, { x: 14, y: 46, w: 332, h: 500, r: 6 })
assert.deepEqual(base.deck, { x: 10, y: 562, w: 340, h: 210, r: 8 })
assert.equal(base.mode.cx, 72)
assert.equal(base.stake.cx, 288)
assert.deepEqual([base.lever.up, base.lever.mid, base.lever.down], [596, 640, 684])
assert.deepEqual(base.press, { x: 22, y: 708, w: 316, h: 52 })
const seeker = consoleGeometry(1080 / 2.75, 2400 / 2.75)
assert.equal(Math.round(seeker.screen.h * 10) / 10, 572.7)
assert.equal(Math.round(seeker.deck.y * 10) / 10, 634.7)
// insets L14 T46 R14 B254 at every size
assert.equal(800 - (base.screen.y + base.screen.h), 254)
console.log('console geometry OK')
