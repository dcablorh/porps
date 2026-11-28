/** Pure tilt maths (no React Native imports so it can be unit-checked with tsx). See tilt.tsx. */
export const TILT_G = 0.3 // ±0.3 g = full deflection
export const TILT_DEG = 3
export const TILT_PARALLAX_DP = 1.5
const ALPHA = 0.15
const REST_ALPHA = 0.005
export const STEP = 0.01 // don't restart an animation for changes smaller than this

const clamp = (v: number) => Math.max(-1, Math.min(1, v))

/** Pure maths so it can be unit-checked: one accelerometer sample -> smoothed normalised deviation. */
export function stepTilt(
  st: { bx: number; by: number; roll: number; pitch: number; init: boolean },
  x: number,
  y: number,
) {
  if (!st.init) {
    st.bx = x
    st.by = y
    st.init = true
  }
  st.bx += REST_ALPHA * (x - st.bx)
  st.by += REST_ALPHA * (y - st.by)
  st.roll += ALPHA * (clamp((x - st.bx) / TILT_G) - st.roll)
  st.pitch += ALPHA * (clamp((y - st.by) / TILT_G) - st.pitch)
  return st
}

