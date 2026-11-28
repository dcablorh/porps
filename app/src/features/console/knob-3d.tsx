/**
 * Three.js body for the DetentDial knobs (opt-in: EXPO_PUBLIC_CONSOLE_3D=1, native only).
 * Replaces the SVG "base" + "spin" layers only. The face (smiley) and top (gloss, stake value) layers stay SVG
 * and are drawn above this canvas, so text stays crisp. DetentDial keeps all gesture, detent, haptic and sound logic;
 * this only reads its animated rotation (degrees) and press sink (0..1).
 *
 * Units: orthographic camera, zoom 1 → 1 world unit = 1dp. The canvas is 100x110 with the knob centre at canvas
 * (50,50), i.e. world (0, +5). The visible side is built the way the SVG art does it: a shorter disc offset 7dp down.
 */
import { Canvas, useFrame, useLoader } from '@react-three/fiber/native'
import { Component, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { Animated, StyleSheet } from 'react-native'
import { TextureLoader, type Group } from 'three'
import { tiled } from './three-textures'

const KNURL_NORMAL = require('../../../assets/textures/knurl-normal.png')
const RUBBER_NORMAL = require('../../../assets/textures/rubber-normal.png')

const R = 36
const H = 7
const CENTER_Y = 5 // canvas (50,50) in a 100x110 canvas centred at (50,55)

interface Props {
  rot: Animated.Value
  sink: Animated.Value
  kind: 'mode' | 'stake'
  top: string
  side: string
  onFail: () => void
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

function Scene({ rot, sink, kind, top, side }: Omit<Props, 'onFail'>) {
  const [knurlBase, rubberBase] = useLoader(TextureLoader, [KNURL_NORMAL, RUBBER_NORMAL])
  const knurl = useMemo(() => tiled(knurlBase, 6, 1), [knurlBase])
  const rubber = useMemo(() => tiled(rubberBase, 2, 2), [rubberBase])
  const rotRef = useAnimatedRef(rot, 0)
  const sinkRef = useAnimatedRef(sink, 0)
  const cap = useRef<Group>(null)
  const spin = useRef<Group>(null)

  useFrame(() => {
    if (cap.current) cap.current.position.y = CENTER_Y - sinkRef.current * 2
    // RN rotates clockwise for +deg; three rotates counter-clockwise for +z
    if (spin.current) spin.current.rotation.z = -(rotRef.current * Math.PI) / 180
  })

  return (
    <>
      <ambientLight intensity={0.85} />
      <directionalLight position={[-50, 70, 100]} intensity={2.4} />
      <directionalLight position={[60, -40, 50]} intensity={0.45} color="#8584bd" />

      {/* soft contact shadow */}
      <mesh position={[2, CENTER_Y - H - 4, -12]} scale={[1, 0.9, 1]}>
        <circleGeometry args={[R + 2, 40]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.22} />
      </mesh>
      {/* ink outline + side wall (stays put while the cap sinks) */}
      <mesh position={[0, CENTER_Y - H, -10]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[R + 2.5, R + 2.5, 2, 48]} />
        <meshBasicMaterial color="#1a1a1a" />
      </mesh>
      <mesh position={[0, CENTER_Y - H, -6]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[R, R, 8, 48]} />
        <meshStandardMaterial color={side} roughness={0.55} normalMap={rubber} />
      </mesh>

      <group ref={cap} position={[0, CENTER_Y, 0]}>
        {/* ink outline of the cap */}
        <mesh position={[0, 0, -1]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[R + 2.5, R + 2.5, 2, 48]} />
          <meshBasicMaterial color="#1a1a1a" />
        </mesh>
        <group ref={spin}>
          {/* domed top */}
          <mesh scale={[1, 1, 0.3]} position={[0, 0, 0]}>
            <sphereGeometry args={[R, 48, 32]} />
            <meshStandardMaterial color={top} roughness={0.38} metalness={0.05} normalMap={rubber} />
          </mesh>
          {/* knurled skirt: spins with the knob so the knurl visibly turns */}
          <mesh position={[0, 0, 5]}>
            <torusGeometry args={[R - 2.6, 2.3, 12, 64]} />
            <meshStandardMaterial color={top} roughness={0.5} metalness={0.1} normalMap={knurl} />
          </mesh>
          {/* position marker */}
          {kind === 'mode' ? (
            <mesh position={[0, 20, 9]}>
              <coneGeometry args={[5, 9, 3]} />
              <meshStandardMaterial color="#1a1a1a" roughness={0.6} />
            </mesh>
          ) : (
            <mesh position={[0, 20.5, 9]}>
              <sphereGeometry args={[4, 20, 14]} />
              <meshStandardMaterial color="#f9f5f2" roughness={0.4} />
            </mesh>
          )}
        </group>
      </group>
    </>
  )
}

class Boundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    console.warn('[knob-3d] falling back to SVG', e)
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export function Knob3D({ onFail, ...scene }: Props) {
  return (
    <Boundary onFail={onFail}>
      <Canvas
        pointerEvents="none"
        style={{ ...StyleSheet.absoluteFill, width: 100, height: 110 }}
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
