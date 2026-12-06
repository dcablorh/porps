/**
 * Retired: the Three.js dressing for the Lucky wheel (leather rim, brushed-metal hub, glass sheen).
 *
 * The "arcade sketchpad" system is flat — no gradients, no metal, no glass — so the wheel is now a plain SVG disc:
 * flat segments, a Carbon rim and one Signal Orange pointer. The file is kept as a no-op so the opt-in
 * `EXPO_PUBLIC_CONSOLE_3D` import path in lucky-wheel.tsx keeps compiling and the decision stays documented in code.
 * The real replacement is in mode/ui.tsx (flat disc) and lucky-wheel.tsx (segment palette).
 */
export function Wheel3D({ onFail: _onFail }: { size: number; onFail: () => void }) {
  return null
}
