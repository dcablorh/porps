// Run: npx tsx src/features/console/tilt.check.ts : unit check of the tilt maths (no sensor, no RN).
import assert from 'node:assert/strict'

import { stepTilt } from './tilt-math'

const st = { bx: 0, by: 0, roll: 0, pitch: 0, init: false }
for (let i = 0; i < 90; i++) stepTilt(st, 0.1, 0.6) // resting pose: no tilt after 3 s of holding still
assert.ok(Math.abs(st.roll) < 0.01 && Math.abs(st.pitch) < 0.01)
for (let i = 0; i < 60; i++) stepTilt(st, 0.1 + 0.5, 0.6 - 0.5) // big tilt: clamps at ±1
assert.ok(st.roll > 0.95 && st.roll <= 1 && st.pitch < -0.95 && st.pitch >= -1)
for (let i = 0; i < 3000; i++) stepTilt(st, 0.6, 0.1) // held for a long time: drifts back to neutral
assert.ok(Math.abs(st.roll) < 0.01)
console.log('tilt maths OK')
