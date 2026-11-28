import { RepeatWrapping, type Texture } from 'three'

/**
 * A repeat-tiled copy of a loaded texture. `useLoader` caches one texture per file, so setting `repeat` on it
 * directly would leak into every other scene using the same file (the metal map is tiled differently on the lever
 * and the wheel). A clone shares the decoded image, so this costs no extra memory for pixels.
 */
export function tiled(base: Texture, repeatX: number, repeatY: number): Texture {
  const t = base.clone()
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeatX, repeatY)
  t.needsUpdate = true
  return t
}
