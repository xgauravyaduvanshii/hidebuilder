'use client'

import { CeilingSystem, ItemSystem, RoofSystem, SlabSystem, WallSystem } from '@hide-builder/core'
import { Bvh } from '@react-three/drei'
import { Canvas, extend, type ThreeToJSXElements, useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import * as ThreeCore from 'three'
import * as THREE from 'three/webgpu'
import { GuideSystem } from '../../systems/guide/guide-system'
import { LevelSystem } from '../../systems/level/level-system'
import { ScanSystem } from '../../systems/scan/scan-system'
import { WallCutout } from '../../systems/wall/wall-cutout'
import { ZoneSystem } from '../../systems/zone/zone-system'
import { SceneRenderer } from '../renderers/scene-renderer'
import { Lights } from './lights'
import PostProcessing from './post-processing'
import { SelectionManager } from './selection-manager'
import { ViewerCamera } from './viewer-camera'

declare module '@react-three/fiber' {
  interface ThreeElements extends ThreeToJSXElements<typeof THREE> {}
}

extend(THREE as any)

interface ViewerProps {
  children?: React.ReactNode
  selectionManager?: 'default' | 'custom'
}

const FALLBACK_VIEWER_BACKGROUND = '#fafafa'
const DARK_FALLBACK_VIEWER_BACKGROUND = '#101318'
const ENABLE_BVH_ACCELERATION = false
const ENABLE_WEBGPU_POST_PROCESSING = false

const getViewerBackground = () => {
  if (typeof window === 'undefined') {
    return FALLBACK_VIEWER_BACKGROUND
  }

  const root = document.documentElement
  const background = getComputedStyle(document.documentElement)
    .getPropertyValue('--viewer-background')
    .trim()

  if (background) {
    return background
  }

  return root.classList.contains('dark')
    ? DARK_FALLBACK_VIEWER_BACKGROUND
    : FALLBACK_VIEWER_BACKGROUND
}

const SceneBackground = ({ color }: { color: string }) => {
  const { gl, scene } = useThree()

  useEffect(() => {
    scene.background = new ThreeCore.Color(color)

    // WebGPU renderer can still use clear color; this ensures canvas fallback area follows theme.
    if (typeof (gl as any).setClearColor === 'function') {
      ;(gl as any).setClearColor(color, 1)
    }
  }, [color, gl, scene])

  return null
}

const ViewerContent = () => {
  if (ENABLE_BVH_ACCELERATION) {
    return (
      <Bvh>
        <SceneRenderer />
      </Bvh>
    )
  }

  return <SceneRenderer />
}

const ConditionalPostProcessing = () => {
  const { gl } = useThree()
  if (!ENABLE_WEBGPU_POST_PROCESSING) return null

  if ((gl as any).isWebGPURenderer) {
    return <PostProcessing />
  }

  return null
}

const createRenderer = async (props: unknown) => {
  const supportsWebGPU =
    typeof navigator !== 'undefined' &&
    'gpu' in navigator &&
    typeof THREE.WebGPURenderer === 'function'

  if (supportsWebGPU) {
    try {
      const renderer = new THREE.WebGPURenderer(props as any)
      await renderer.init()
      if (typeof (renderer as any).setClearColor === 'function') {
        ;(renderer as any).setClearColor(getViewerBackground(), 1)
      }
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 0.9
      return renderer
    } catch (error) {
      console.warn('[Viewer] WebGPU initialization failed. Falling back to WebGL renderer.', error)
    }
  }

  const fallbackRenderer = new ThreeCore.WebGLRenderer(props as ThreeCore.WebGLRendererParameters)
  fallbackRenderer.toneMapping = ThreeCore.ACESFilmicToneMapping
  fallbackRenderer.toneMappingExposure = 0.9
  fallbackRenderer.setClearColor(getViewerBackground(), 1)
  return fallbackRenderer
}

const Viewer: React.FC<ViewerProps> = ({ children, selectionManager = 'default' }) => {
  const [backgroundColor, setBackgroundColor] = useState(FALLBACK_VIEWER_BACKGROUND)

  useEffect(() => {
    const updateBackground = () => {
      setBackgroundColor(getViewerBackground())
    }

    updateBackground()

    const observer = new MutationObserver(updateBackground)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    })

    return () => observer.disconnect()
  }, [])

  return (
    <Canvas
      dpr={[1, 1.5]}
      className={'h-full w-full'}
      style={{ backgroundColor }}
      gl={createRenderer}
      shadows={{
        type: ThreeCore.PCFShadowMap,
        enabled: true,
      }}
      camera={{ position: [50, 50, 50], fov: 50 }}
    >
      <SceneBackground color={backgroundColor} />
      <ViewerCamera />

      {/* <directionalLight position={[10, 10, 5]} intensity={0.5} castShadow
        /> */}
      <Lights />
      <ViewerContent />

      {/* Default Systems */}
      <LevelSystem />
      <GuideSystem />
      <ScanSystem />
      <WallCutout />
      {/* Core systems */}
      <CeilingSystem />
      <ItemSystem />
      <RoofSystem />
      <SlabSystem />
      <WallSystem />
      <ZoneSystem />
      <ConditionalPostProcessing />

      {selectionManager === 'default' && <SelectionManager />}
      {children}
    </Canvas>
  )
}

export default Viewer
