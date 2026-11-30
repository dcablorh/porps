/**
 * Three.js lever (opt-in: EXPO_PUBLIC_CONSOLE_3D=1, native only). Pure visuals: SwitchLever keeps the gesture,
 * detents, haptics and sound, and passes its animated Y here. If GL fails to start, the error boundary swaps
 * back to the SVG ball + stem.
 *
 * Units: an orthographic camera with zoom 1 makes 1 world unit = 1dp, so this matches the SVG geometry
 * (ball r=19, stem 9 wide, pivot at the slot centre). +Y is up in three, the lever's Y is down, so it is negated.
 */
import { Canvas, useFrame, useLoader } from '@react-three/fiber/native'
import { Component, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { Animated, StyleSheet } from 'react-native'
import { TextureLoader, type Group, type Mesh } from 'three'
import { tiled } from './three-textures'

const LEATHER_NORMAL = require('../../../assets/textures/leather-normal.png')
const METAL_NORMAL = require('../../../assets/textures/metal-normal.png')

interface Props {
  y: Animated.Value
  grab: Animated.Value
  /** Ball colours from the console theme. */
  ball: string
  /** Called if WebGL cannot start, so the caller can render the SVG lever instead. */
  onFail: () => void
  width: number
  height: number
  travel: number
}

function useAnimatedRef(v: Animated.Value, initial: number) {
  const ref = useRef(initial)
  useEffect(() => {
    const id = v.addListener(({ value }) => {
      ref.current = value
    })
    return () => v.removeListener(id)
  }, [v])
  return ref
}

function Scene({ y, grab, ball, travel }: Pick<Props, 'y' | 'grab' | 'ball' | 'travel'>) {
  const [leatherBase, metalBase] = useLoader(TextureLoader, [LEATHER_NORMAL, METAL_NORMAL])
  const leather = useMemo(() => tiled(leatherBase, 1.5, 1.5), [leatherBase])
  const metal = useMemo(() => tiled(metalBase, 0.5, 2), [metalBase])
  const yRef = useAnimatedRef(y, 0)
  const grabRef = useAnimatedRef(grab, 1)
  const ballRef = useRef<Group>(null)
  const stemRef = useRef<Mesh>(null)

  useFrame(() => {
    const py = -yRef.current // three: +Y up
    const thrown = Math.min(1, Math.abs(yRef.current) / travel)
    const s = grabRef.current * (1 - 0.06 * thrown)
    if (ballRef.current) {
      ballRef.current.position.y = py
      ballRef.current.scale.setScalar(s)
      // the knob leans a little into the throw, like a real lever head
      ballRef.current.rotation.x = (yRef.current / travel) * 0.35
    }
    if (stemRef.current) {
      const len = Math.max(0.001, Math.abs(py))
      stemRef.current.position.y = py / 2
      stemRef.current.scale.y = len
    }
  })

  return (
    <>
      <ambientLight intensity={0.9} />
      <directionalLight position={[-40, 60, 90]} intensity={2.2} />
      <directionalLight position={[50, -30, 40]} intensity={0.5} color="#d9d1ea" />
      {/* pivot boss */}
      <mesh position={[0, 0, -4]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[9, 9, 4, 24]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.5} metalness={0.2} />
      </mesh>
      {/* stem: unit-height cylinder scaled to the throw */}
      <mesh ref={stemRef} position={[0, 0, -2]}>
        <cylinderGeometry args={[4.5, 4.5, 1, 16]} />
        <meshStandardMaterial color="#2c2c31" roughness={0.35} metalness={0.8} normalMap={metal} />
      </mesh>
      <group ref={ballRef}>
        <mesh>
          <sphereGeometry args={[19, 40, 28]} />
          <meshStandardMaterial color={ball} roughness={0.55} metalness={0.05} normalMap={leather} />
        </mesh>
      </group>
    </>
  )
}

interface BoundaryProps {
  onFail: () => void
  children: ReactNode
}
class Boundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    console.warn('[lever-3d] falling back to SVG', e)
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export function Lever3D({ width, height, onFail, ...scene }: Props) {
  return (
    <Boundary onFail={onFail}>
      <Canvas
        pointerEvents="none"
        style={{ ...StyleSheet.absoluteFill, width, height }}
        orthographic
        camera={{ position: [0, 0, 100], zoom: 1, near: 0.1, far: 400 }}
        gl={{ alpha: true, antialias: true }}
        onCreated={(state) => state.gl.setClearColor(0x000000, 0)}
      >
        <Scene {...scene} />
      </Canvas>
    </Boundary>
  )
}
