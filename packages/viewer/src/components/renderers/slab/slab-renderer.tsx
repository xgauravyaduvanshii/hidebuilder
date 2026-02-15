import { type SlabNode, useRegistry } from '@hide-builder/core'
import { useRef } from 'react'
import type { Mesh } from 'three'
import { useNodeEvents } from '../../../hooks/use-node-events'
import { useThemeMode } from '../../../hooks/use-theme-mode'

export const SlabRenderer = ({ node }: { node: SlabNode }) => {
  const ref = useRef<Mesh>(null!)
  const isDarkMode = useThemeMode()

  useRegistry(node.id, 'slab', ref)

  const handlers = useNodeEvents(node, 'slab')
  const slabColor = isDarkMode ? '#2f3540' : '#e5e5e5'

  return (
    <mesh ref={ref} castShadow receiveShadow {...handlers} visible={node.visible}>
      {/* SlabSystem will replace this geometry in the next frame */}
      <boxGeometry args={[0, 0, 0]} />
      <meshStandardMaterial color={slabColor} />
    </mesh>
  )
}
