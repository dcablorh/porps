/**
 * Three.js dressing for the Lucky wheel (opt-in: EXPO_PUBLIC_CONSOLE_3D=1, native only). The wheel face (16 coloured
 * slots + labels) stays SVG and keeps spinning on RN's native driver, so the spin, tick haptics and landing logic are
 * untouched. This canvas sits above the face and does NOT rotate: a leather rim, a brushed-metal hub ring, and a
 * glass sheen that only adds light (additive blending), so the fixed highlight stays put while the face spins under it.
 *
 * Units: orthographic, zoom 1 → 1 world unit = 1dp. Canvas is SIZE x (SIZE+22); the wheel centre is at canvas
 * (SIZE/2, 22+SIZE/2), so world y = (SIZE+22)/2 - (22+SIZE/2) = -11.
 */
import { Canvas, useLoader } from '@react-three/fiber/native'
import { Component, useMemo, type ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import { AdditiveBlending, TextureLoader } from 'three'
import { tiled } from '../../console/three-textures'

const LEATHER_NORMAL = require('../../../../assets/textures/leather-normal.png')
const METAL_NORMAL = require('../../../../assets/textures/metal-normal.png')

const CENTER_Y = -11

interface Props {
  size: number
  onFail: () => void
}

function Scene({ size }: { size: number }) {
  const [leatherBase, metalBase] = useLoader(TextureLoader, [LEATHER_NORMAL, METAL_NORMAL])
  const leather = useMemo(() => tiled(leatherBase, 36, 1.5), [leatherBase])
  const metal = useMemo(() => tiled(metalBase, 10, 1), [metalBase])
  const outer = size / 2

  return (
    <>
      <ambientLight intensity={0.9} />
      <directionalLight position={[-120, 160, 220]} intensity={2.4} />
      <directionalLight position={[140, -90, 120]} intensity={0.5} color="#8584bd" />

      {/* leather rim around the wheel face (wheel disc radius is 149, ink edge to 150) */}
      <mesh position={[0, CENTER_Y, 4]}>
        <torusGeometry args={[outer + 1, 6, 16, 120]} />
        <meshStandardMaterial color="#2a2950" roughness={0.6} metalness={0.05} normalMap={leather} />
      </mesh>
      {/* thin ink keyline outside the rim to match the riso outlines */}
      <mesh position={[0, CENTER_Y, 2]}>
        <torusGeometry args={[outer + 7, 1.4, 8, 120]} />
        <meshBasicMaterial color="#1a1a1a" />
      </mesh>
      {/* brushed-metal ring around the hub button (the SVG inner ring ends at r=48) */}
      <mesh position={[0, CENTER_Y, 4]}>
        <torusGeometry args={[46, 3.2, 12, 72]} />
        <meshStandardMaterial color="#cfcbc7" roughness={0.3} metalness={0.85} normalMap={metal} />
      </mesh>
      {/* glass sheen: a very shallow dome that contributes only specular light (black base + additive blend) */}
      <mesh position={[0, CENTER_Y, 6]} rotation={[Math.PI / 2, 0, 0]}>
        <sphereGeometry args={[700, 64, 12, 0, Math.PI * 2, 0, Math.asin((outer - 2) / 700)]} />
        <meshPhysicalMaterial
          color="#000000"
          roughness={0.12}
          metalness={0}
          clearcoat={1}
          clearcoatRoughness={0.1}
          transparent
          opacity={0.55}
          blending={AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </>
  )
}

class Boundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    console.warn('[wheel-3d] falling back to SVG', e)
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export function Wheel3D({ size, onFail }: Props) {
  return (
    <Boundary onFail={onFail}>
      <Canvas
        pointerEvents="none"
        style={{ ...StyleSheet.absoluteFill, width: size, height: size + 22 }}
        orthographic
        camera={{ position: [0, 0, 400], zoom: 1, near: 0.1, far: 1500 }}
        gl={{ alpha: true, antialias: true }}
        onCreated={(state) => state.gl.setClearColor(0x000000, 0)}
      >
        <Scene size={size} />
      </Canvas>
    </Boundary>
  )
}
