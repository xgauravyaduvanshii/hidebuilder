import { type RoofNode, useRegistry } from '@hide-builder/core'
import { useRef } from 'react'
import type { Mesh } from 'three'
import { useNodeEvents } from '../../../hooks/use-node-events'
import { useThemeMode } from '../../../hooks/use-theme-mode'

export const RoofRenderer = ({ node }: { node: RoofNode }) => {
  const ref = useRef<Mesh>(null!)
  const isDarkMode = useThemeMode()

  useRegistry(node.id, 'roof', ref)

  const handlers = useNodeEvents(node, 'roof')
  const roofColor = isDarkMode ? '#3a4049' : '#ffffff'

  return (
    <mesh
      ref={ref}
      castShadow
      receiveShadow
      position={node.position}
      rotation-y={node.rotation}
      visible={node.visible}
      {...handlers}
    >
      {/* RoofSystem will replace this geometry in the next frame */}
      <boxGeometry args={[0, 0, 0]} />
      <meshStandardMaterial color={roofColor} />
    </mesh>
  )
}
