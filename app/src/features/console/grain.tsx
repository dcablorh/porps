/**
 * Surface grain for the 2D controls. The PNGs come from scripts/gen-textures.py: white/black specks
 * with alpha, so laying one over a coloured cap adds texture without shifting its colour (React Native
 * has no multiply blend). The wrapper clips to the cap shape, so pass the cap's own radius.
 */
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native'

export type GrainKind = 'rubber' | 'plastic' | 'leather' | 'paper' | 'metal'

const SOURCES: Record<GrainKind, ImageSourcePropType> = {
  rubber: require('../../../assets/textures/rubber-grain.png'),
  plastic: require('../../../assets/textures/plastic-grain.png'),
  leather: require('../../../assets/textures/leather-grain.png'),
  paper: require('../../../assets/textures/paper-grain.png'),
  metal: require('../../../assets/textures/metal-grain.png'),
}

/** How strong each material reads by default: plastic is nearly smooth, rubber is the grainiest. */
const STRENGTH: Record<GrainKind, number> = { rubber: 0.55, plastic: 0.35, leather: 0.6, paper: 0.35, metal: 0.5 }

interface GrainProps {
  kind: GrainKind
  width: number
  height: number
  radius: number
  /** Override the material's default strength (0..1). */
  strength?: number
}

export function Grain({ kind, width, height, radius, strength }: GrainProps) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height, borderRadius: radius, overflow: 'hidden' }]}>
      <Image source={SOURCES[kind]} resizeMode="repeat" style={{ width, height, opacity: strength ?? STRENGTH[kind] }} />
    </View>
  )
}
