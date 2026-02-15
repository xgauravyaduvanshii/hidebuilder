'use client'

import {
  CeilingNode,
  emitter,
  LevelNode,
  type LevelNode as LevelNodeType,
  RoofNode,
  SlabNode,
  useScene,
  WallNode,
  ZoneNode,
} from '@hide-builder/core'
import { useViewer } from '@hide-builder/viewer'
import useEditor, { type Mode, type Phase, type Tool } from '@/store/use-editor'

export type EditorAction = {
  type: string
  [key: string]: unknown
}

export type EditorActionExecutionSummary = {
  applied: string[]
  failed: string[]
}

const ACTION_BLOCK_REGEX = /```editor-actions\s*([\s\S]*?)```/i

const PHASE_VALUES: Phase[] = ['site', 'structure', 'furnish']
const MODE_VALUES: Mode[] = ['select', 'edit', 'delete', 'build']
const TOOL_VALUES: (Tool | null)[] = [
  null,
  'property-line',
  'wall',
  'room',
  'custom-room',
  'slab',
  'ceiling',
  'roof',
  'column',
  'stair',
  'item',
  'zone',
]
const CAMERA_MODE_VALUES = ['perspective', 'orthographic'] as const
const LEVEL_MODE_VALUES = ['stacked', 'exploded', 'solo', 'manual'] as const
const WALL_MODE_VALUES = ['up', 'cutaway', 'down'] as const

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function toNumber(value: unknown, fallback?: number) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

function toText(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function toPoint2(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length < 2) return null
  const x = toNumber(value[0])
  const z = toNumber(value[1])
  if (x === undefined || z === undefined) return null
  return [x, z]
}

function toPolygon2(value: unknown): Array<[number, number]> | null {
  if (!Array.isArray(value)) return null
  const points = value
    .map((point) => toPoint2(point))
    .filter((point): point is [number, number] => point !== null)
  if (points.length < 3) return null
  return points
}

function normalizeActions(value: unknown): EditorAction[] {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is EditorAction => isObject(item) && typeof item.type === 'string',
    )
  }
  if (isObject(value) && Array.isArray(value.actions)) {
    return value.actions.filter(
      (item): item is EditorAction => isObject(item) && typeof item.type === 'string',
    )
  }
  return []
}

export function extractEditorActions(content: string): {
  cleanContent: string
  actions: EditorAction[]
  parseError?: string
} {
  const blockMatch = content.match(ACTION_BLOCK_REGEX)
  if (!blockMatch) return { cleanContent: content, actions: [] }

  const rawJson = blockMatch[1]?.trim()
  if (!rawJson) {
    return {
      cleanContent: content.replace(ACTION_BLOCK_REGEX, '').trim(),
      actions: [],
      parseError: 'Action block was empty.',
    }
  }

  try {
    const parsed = JSON.parse(rawJson)
    const actions = normalizeActions(parsed)
    return {
      cleanContent: content.replace(ACTION_BLOCK_REGEX, '').trim(),
      actions,
    }
  } catch {
    return {
      cleanContent: content.replace(ACTION_BLOCK_REGEX, '').trim(),
      actions: [],
      parseError: 'Could not parse action JSON.',
    }
  }
}

function resolveActiveBuildingId(): string | null {
  const scene = useScene.getState()
  const viewer = useViewer.getState()
  const nodes = scene.nodes as Record<string, unknown>

  if (viewer.selection.buildingId) return viewer.selection.buildingId

  const siteNodeId = scene.rootNodeIds[0]
  if (!siteNodeId) return null

  const siteNode = nodes[siteNodeId]
  if (!siteNode || !isObject(siteNode) || siteNode.type !== 'site') return null
  if (!Array.isArray(siteNode.children)) return null

  const firstBuilding = siteNode.children
    .filter((childId): childId is string => typeof childId === 'string')
    .map((childId) => nodes[childId])
    .find((node) => isObject(node) && node.type === 'building')

  if (!firstBuilding || !isObject(firstBuilding) || firstBuilding.type !== 'building') return null

  const buildingId = toText(firstBuilding.id)
  if (!buildingId) return null
  useViewer.getState().setSelection({ buildingId: buildingId as any })
  return buildingId
}

function resolveActiveLevelId(): LevelNodeType['id'] | null {
  const scene = useScene.getState()
  const viewer = useViewer.getState()
  const nodes = scene.nodes as Record<string, unknown>

  if (viewer.selection.levelId) return viewer.selection.levelId

  const buildingId = resolveActiveBuildingId()
  if (!buildingId) return null

  const buildingNode = nodes[buildingId]
  if (!buildingNode || !isObject(buildingNode) || buildingNode.type !== 'building') return null
  if (!Array.isArray(buildingNode.children)) return null

  const levelNode =
    buildingNode.children
      .filter((childId): childId is string => typeof childId === 'string')
      .map((childId) => nodes[childId])
      .find((node) => isObject(node) && node.type === 'level' && node.level === 0) ??
    buildingNode.children
      .filter((childId): childId is string => typeof childId === 'string')
      .map((childId) => nodes[childId])
      .find((node) => isObject(node) && node.type === 'level')

  if (!levelNode || !isObject(levelNode) || levelNode.type !== 'level') return null

  const levelId = toText(levelNode.id)
  if (!levelId) return null
  useViewer.getState().setSelection({ levelId: levelId as LevelNodeType['id'] })
  return levelId as LevelNodeType['id']
}

type PlacementBounds = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  width: number
  depth: number
}

type LevelPlacementContext = {
  center: [number, number]
  bounds: PlacementBounds
  source: 'level' | 'site' | 'default'
}

type WallSegment = {
  id: string
  start: [number, number]
  end: [number, number]
}

function pointKey(point: [number, number]) {
  return `${point[0].toFixed(3)},${point[1].toFixed(3)}`
}

function pointsEqual(a: [number, number], b: [number, number], epsilon = 0.001) {
  return Math.abs(a[0] - b[0]) <= epsilon && Math.abs(a[1] - b[1]) <= epsilon
}

function segmentMatches(
  segment: { start: [number, number]; end: [number, number] },
  a: [number, number],
  b: [number, number],
) {
  return (
    (pointsEqual(segment.start, a) && pointsEqual(segment.end, b)) ||
    (pointsEqual(segment.start, b) && pointsEqual(segment.end, a))
  )
}

function createBoundsFromPoints(points: Array<[number, number]>): PlacementBounds {
  if (points.length === 0) {
    return {
      minX: -15,
      maxX: 15,
      minZ: -15,
      maxZ: 15,
      width: 30,
      depth: 30,
    }
  }

  const firstPoint = points[0]
  if (!firstPoint) {
    return {
      minX: -15,
      maxX: 15,
      minZ: -15,
      maxZ: 15,
      width: 30,
      depth: 30,
    }
  }

  let minX = firstPoint[0]
  let maxX = firstPoint[0]
  let minZ = firstPoint[1]
  let maxZ = firstPoint[1]

  for (const [x, z] of points) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minZ = Math.min(minZ, z)
    maxZ = Math.max(maxZ, z)
  }

  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: Math.max(maxX - minX, 0.5),
    depth: Math.max(maxZ - minZ, 0.5),
  }
}

function rectangleFromCenter(center: [number, number], width: number, depth: number) {
  const halfWidth = width / 2
  const halfDepth = depth / 2

  return [
    [center[0] - halfWidth, center[1] - halfDepth],
    [center[0] + halfWidth, center[1] - halfDepth],
    [center[0] + halfWidth, center[1] + halfDepth],
    [center[0] - halfWidth, center[1] + halfDepth],
  ] as Array<[number, number]>
}

function resolveSitePolygonPoints(nodes: Record<string, unknown>, rootNodeIds: string[]) {
  const siteNodeId = rootNodeIds[0]
  if (!siteNodeId) return [] as Array<[number, number]>

  const siteNode = nodes[siteNodeId]
  if (!siteNode || !isObject(siteNode) || siteNode.type !== 'site') {
    return []
  }

  if (!isObject(siteNode.polygon) || !Array.isArray(siteNode.polygon.points)) {
    return []
  }

  return siteNode.polygon.points
    .map((point) => toPoint2(point))
    .filter((point): point is [number, number] => point !== null)
}

function readLevelWallSegments(levelId: string): WallSegment[] {
  const scene = useScene.getState()
  const nodes = scene.nodes as Record<string, unknown>
  const levelNode = nodes[levelId]
  if (!levelNode || !isObject(levelNode) || levelNode.type !== 'level') return []
  if (!Array.isArray(levelNode.children)) return []

  const segments: WallSegment[] = []
  for (const childId of levelNode.children) {
    if (typeof childId !== 'string') continue
    const childNode = nodes[childId]
    if (!childNode || !isObject(childNode) || childNode.type !== 'wall') continue

    const start = toPoint2(childNode.start)
    const end = toPoint2(childNode.end)
    if (!start || !end) continue

    segments.push({
      id: toText(childNode.id, childId),
      start,
      end,
    })
  }

  return segments
}

function resolveLevelPlacementContext(levelId: string): LevelPlacementContext {
  const scene = useScene.getState()
  const nodes = scene.nodes as Record<string, unknown>
  const levelNode = nodes[levelId]

  const points: Array<[number, number]> = []

  if (
    levelNode &&
    isObject(levelNode) &&
    levelNode.type === 'level' &&
    Array.isArray(levelNode.children)
  ) {
    for (const childId of levelNode.children) {
      if (typeof childId !== 'string') continue

      const childNode = nodes[childId]
      if (!childNode || !isObject(childNode)) continue

      if (childNode.type === 'wall') {
        const start = toPoint2(childNode.start)
        const end = toPoint2(childNode.end)
        if (start) points.push(start)
        if (end) points.push(end)
        continue
      }

      if (
        (childNode.type === 'slab' || childNode.type === 'zone' || childNode.type === 'ceiling') &&
        Array.isArray(childNode.polygon)
      ) {
        for (const point of childNode.polygon) {
          const parsed = toPoint2(point)
          if (parsed) points.push(parsed)
        }
        continue
      }

      if (
        childNode.type === 'roof' &&
        Array.isArray(childNode.position) &&
        childNode.position.length >= 3
      ) {
        const x = toNumber(childNode.position[0])
        const z = toNumber(childNode.position[2])
        if (x !== undefined && z !== undefined) points.push([x, z])
      }
    }
  }

  if (points.length > 0) {
    const bounds = createBoundsFromPoints(points)
    return {
      center: [(bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2],
      bounds,
      source: 'level',
    }
  }

  const sitePoints = resolveSitePolygonPoints(nodes, scene.rootNodeIds)
  if (sitePoints.length > 0) {
    const bounds = createBoundsFromPoints(sitePoints)
    return {
      center: [(bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2],
      bounds,
      source: 'site',
    }
  }

  const fallbackBounds = createBoundsFromPoints([])
  return {
    center: [0, 0],
    bounds: fallbackBounds,
    source: 'default',
  }
}

function resolveRectDimensions(action: EditorAction, context: LevelPlacementContext) {
  const fallbackWidth = Math.max(Math.min(context.bounds.width * 0.35, 8), 3)
  const fallbackDepth = Math.max(Math.min(context.bounds.depth * 0.35, 8), 3)

  let width = toNumber(action.width, toNumber(action.length, toNumber(action.size, fallbackWidth)))
  let depth = toNumber(action.depth, toNumber(action.lengthZ, toNumber(action.size, fallbackDepth)))

  if (width === undefined) width = fallbackWidth
  if (depth === undefined) depth = fallbackDepth

  width = Math.max(width, 0.5)
  depth = Math.max(depth, 0.5)

  if (toText(action.shape).toLowerCase() === 'square') {
    depth = width
  }

  return { width, depth }
}

function resolveActionPolygon(action: EditorAction, context: LevelPlacementContext) {
  const explicitPolygon = toPolygon2(action.points) ?? toPolygon2(action.polygon)
  if (explicitPolygon) {
    return {
      polygon: explicitPolygon,
      inferred: false,
    }
  }

  const center = toPoint2(action.center) ?? context.center
  const { width, depth } = resolveRectDimensions(action, context)

  return {
    polygon: rectangleFromCenter(center, width, depth),
    inferred: true,
  }
}

function resolveAutoWallSegmentFromExisting(levelId: string) {
  const walls = readLevelWallSegments(levelId)
  if (walls.length === 0) return null as { start: [number, number]; end: [number, number] } | null

  if (walls.length === 2) {
    const wallA = walls[0]
    const wallB = walls[1]
    if (!wallA || !wallB) return null

    const endpointsA = [wallA.start, wallA.end] as Array<[number, number]>
    const endpointsB = [wallB.start, wallB.end] as Array<[number, number]>

    let sharedPoint: [number, number] | null = null
    let uniqueA: [number, number] | null = null
    let uniqueB: [number, number] | null = null

    for (const pointA of endpointsA) {
      const match = endpointsB.find((pointB) => pointsEqual(pointA, pointB))
      if (match) {
        sharedPoint = pointA
      } else {
        uniqueA = pointA
      }
    }

    for (const pointB of endpointsB) {
      if (!sharedPoint || !pointsEqual(pointB, sharedPoint)) {
        uniqueB = pointB
      }
    }

    if (sharedPoint && uniqueA && uniqueB) {
      const oppositeCorner: [number, number] = [
        uniqueA[0] + uniqueB[0] - sharedPoint[0],
        uniqueA[1] + uniqueB[1] - sharedPoint[1],
      ]

      const candidateA = { start: uniqueA, end: oppositeCorner }
      const candidateB = { start: uniqueB, end: oppositeCorner }

      const hasCandidateA = walls.some((wall) =>
        segmentMatches(wall, candidateA.start, candidateA.end),
      )
      const hasCandidateB = walls.some((wall) =>
        segmentMatches(wall, candidateB.start, candidateB.end),
      )

      if (!hasCandidateA) return candidateA
      if (!hasCandidateB) return candidateB
    }
  }

  const endpointCounts = new Map<string, { count: number; point: [number, number] }>()
  for (const wall of walls) {
    const startKey = pointKey(wall.start)
    endpointCounts.set(startKey, {
      count: (endpointCounts.get(startKey)?.count ?? 0) + 1,
      point: wall.start,
    })

    const endKey = pointKey(wall.end)
    endpointCounts.set(endKey, {
      count: (endpointCounts.get(endKey)?.count ?? 0) + 1,
      point: wall.end,
    })
  }

  const openEndpoints = [...endpointCounts.values()]
    .filter((entry) => entry.count === 1)
    .map((entry) => entry.point)

  if (openEndpoints.length === 2) {
    const firstEndpoint = openEndpoints[0]
    const secondEndpoint = openEndpoints[1]
    if (!firstEndpoint || !secondEndpoint) return null

    return {
      start: firstEndpoint,
      end: secondEndpoint,
    }
  }

  return null
}

function resolveWallEndpoints(
  action: EditorAction,
  context: LevelPlacementContext,
  levelId: string,
) {
  const start = toPoint2(action.start)
  const end = toPoint2(action.end)
  if (start && end) {
    return {
      start,
      end,
      inferred: false,
      reason: 'explicit' as const,
    }
  }

  const autoFromExisting = resolveAutoWallSegmentFromExisting(levelId)
  if (autoFromExisting) {
    return {
      start: autoFromExisting.start,
      end: autoFromExisting.end,
      inferred: true,
      reason: 'existing' as const,
    }
  }

  const center = toPoint2(action.center) ?? context.center
  const fallbackLength = Math.max(
    Math.min(Math.max(context.bounds.width, context.bounds.depth) * 0.4, 10),
    3,
  )
  const length = Math.max(
    toNumber(action.length, toNumber(action.width, fallbackLength)) ?? fallbackLength,
    0.5,
  )
  const halfLength = length / 2

  const direction = toText(action.direction, '').toLowerCase()
  const axis = toText(action.axis, '').toLowerCase()
  const angleRaw = toNumber(action.angle)

  let dx = halfLength
  let dz = 0

  if (angleRaw !== undefined) {
    const angleInRadians = Math.abs(angleRaw) > Math.PI * 2 ? (angleRaw * Math.PI) / 180 : angleRaw
    dx = Math.cos(angleInRadians) * halfLength
    dz = Math.sin(angleInRadians) * halfLength
  } else if (
    axis === 'z' ||
    direction === 'z' ||
    direction.includes('vertical') ||
    direction.includes('north') ||
    direction.includes('south') ||
    direction === 'ns'
  ) {
    dx = 0
    dz = halfLength
  } else if (direction.includes('diagonal') || direction.includes('45')) {
    dx = halfLength / Math.sqrt(2)
    dz = halfLength / Math.sqrt(2)
  }

  if (start && !end) {
    return {
      start,
      end: [start[0] + dx * 2, start[1] + dz * 2] as [number, number],
      inferred: true,
      reason: 'extended_from_start' as const,
    }
  }

  if (!start && end) {
    return {
      start: [end[0] - dx * 2, end[1] - dz * 2] as [number, number],
      end,
      inferred: true,
      reason: 'extended_to_end' as const,
    }
  }

  return {
    start: [center[0] - dx, center[1] - dz] as [number, number],
    end: [center[0] + dx, center[1] + dz] as [number, number],
    inferred: true,
    reason: 'center_default' as const,
  }
}

function summarizeActiveLevelGeometry(levelId: string | null) {
  if (!levelId) return null

  const scene = useScene.getState()
  const nodes = scene.nodes as Record<string, unknown>
  const levelNode = nodes[levelId]
  if (!levelNode || !isObject(levelNode) || levelNode.type !== 'level') return null
  if (!Array.isArray(levelNode.children)) return null

  const wallSegments = readLevelWallSegments(levelId)
    .slice(0, 12)
    .map((wall) => ({
      id: wall.id,
      start: wall.start,
      end: wall.end,
    }))

  let slabCount = 0
  let zoneCount = 0
  let ceilingCount = 0
  let roofCount = 0

  for (const childId of levelNode.children) {
    if (typeof childId !== 'string') continue
    const childNode = nodes[childId]
    if (!childNode || !isObject(childNode)) continue
    if (childNode.type === 'slab') slabCount += 1
    if (childNode.type === 'zone') zoneCount += 1
    if (childNode.type === 'ceiling') ceilingCount += 1
    if (childNode.type === 'roof') roofCount += 1
  }

  const placement = resolveLevelPlacementContext(levelId)
  return {
    levelId,
    center: placement.center,
    bounds: placement.bounds,
    source: placement.source,
    wallSegments,
    counts: {
      walls: readLevelWallSegments(levelId).length,
      slabs: slabCount,
      zones: zoneCount,
      ceilings: ceilingCount,
      roofs: roofCount,
    },
  }
}

function executeSingleAction(action: EditorAction): string {
  const scene = useScene.getState()
  const viewer = useViewer.getState()
  const editor = useEditor.getState()

  switch (action.type) {
    case 'set_phase': {
      const phase = action.phase
      if (!PHASE_VALUES.includes(phase as Phase)) {
        throw new Error('Invalid `phase` value.')
      }
      editor.setPhase(phase as Phase)
      return `Phase set to ${phase}.`
    }

    case 'set_mode': {
      const mode = action.mode
      if (!MODE_VALUES.includes(mode as Mode)) {
        throw new Error('Invalid `mode` value.')
      }
      editor.setMode(mode as Mode)
      return `Mode set to ${mode}.`
    }

    case 'set_tool': {
      const tool = (action.tool ?? null) as Tool | null
      if (!TOOL_VALUES.includes(tool)) {
        throw new Error('Invalid `tool` value.')
      }
      editor.setTool(tool)
      return tool ? `Tool set to ${tool}.` : 'Tool cleared.'
    }

    case 'set_camera_mode': {
      const cameraMode = action.cameraMode
      if (!CAMERA_MODE_VALUES.includes(cameraMode as (typeof CAMERA_MODE_VALUES)[number])) {
        throw new Error('Invalid `cameraMode` value.')
      }
      viewer.setCameraMode(cameraMode as (typeof CAMERA_MODE_VALUES)[number])
      return `Camera mode set to ${cameraMode}.`
    }

    case 'set_level_mode': {
      const levelMode = action.levelMode
      if (!LEVEL_MODE_VALUES.includes(levelMode as (typeof LEVEL_MODE_VALUES)[number])) {
        throw new Error('Invalid `levelMode` value.')
      }
      viewer.setLevelMode(levelMode as (typeof LEVEL_MODE_VALUES)[number])
      return `Level mode set to ${levelMode}.`
    }

    case 'set_wall_mode': {
      const wallMode = action.wallMode
      if (!WALL_MODE_VALUES.includes(wallMode as (typeof WALL_MODE_VALUES)[number])) {
        throw new Error('Invalid `wallMode` value.')
      }
      viewer.setWallMode(wallMode as (typeof WALL_MODE_VALUES)[number])
      return `Wall mode set to ${wallMode}.`
    }

    case 'set_show_scans': {
      const visible = Boolean(action.visible)
      viewer.setShowScans(visible)
      return `Scans ${visible ? 'shown' : 'hidden'}.`
    }

    case 'set_show_guides': {
      const visible = Boolean(action.visible)
      viewer.setShowGuides(visible)
      return `Guides ${visible ? 'shown' : 'hidden'}.`
    }

    case 'camera_top_view': {
      emitter.emit('camera-controls:top-view')
      return 'Moved camera to top view.'
    }

    case 'camera_orbit': {
      const direction = toText(action.direction, 'cw').toLowerCase()
      if (direction === 'ccw' || direction === 'left') {
        emitter.emit('camera-controls:orbit-ccw')
        return 'Orbited camera left.'
      }
      emitter.emit('camera-controls:orbit-cw')
      return 'Orbited camera right.'
    }

    case 'add_level': {
      const buildingId = resolveActiveBuildingId()
      if (!buildingId) throw new Error('No active building found.')

      const nodes = scene.nodes as Record<string, unknown>
      const building = nodes[buildingId]
      if (!building || !isObject(building) || building.type !== 'building') {
        throw new Error('Active building is invalid.')
      }
      if (!Array.isArray(building.children))
        throw new Error('Active building has no children list.')

      const levels = building.children
        .filter((childId): childId is string => typeof childId === 'string')
        .map((childId) => nodes[childId])
        .filter(
          (node): node is LevelNodeType =>
            isObject(node) && node.type === 'level' && typeof node.level === 'number',
        )

      const highestLevel = levels.reduce((highest, level) => Math.max(highest, level.level), -1)
      const nextLevelNumber = highestLevel + 1
      const name = toText(action.name, `Level ${nextLevelNumber}`)

      const level = LevelNode.parse({
        name,
        level: nextLevelNumber,
        children: [],
      })

      scene.createNode(level, buildingId as Parameters<typeof scene.createNode>[1])
      viewer.setSelection({ buildingId: buildingId as any, levelId: level.id })

      return `Added ${name}.`
    }

    case 'add_wall': {
      const levelId = resolveActiveLevelId()
      if (!levelId) throw new Error('No active level found.')

      const placementContext = resolveLevelPlacementContext(levelId)
      const resolvedWall = resolveWallEndpoints(action, placementContext, levelId)
      const { start, end } = resolvedWall

      const wall = WallNode.parse({
        name: toText(action.name, 'Wall'),
        start,
        end,
        thickness: toNumber(action.thickness, 0.15),
        height: toNumber(action.height, 2.5),
      })

      scene.createNode(wall, levelId)
      viewer.setSelection({ selectedIds: [wall.id] })

      const suffix =
        resolvedWall.reason === 'existing'
          ? ' (auto-completed from existing walls).'
          : resolvedWall.inferred
            ? ' (auto-placed from context).'
            : '.'
      return `Added wall from (${start[0]}, ${start[1]}) to (${end[0]}, ${end[1]})${suffix}`
    }

    case 'add_slab': {
      const levelId = resolveActiveLevelId()
      if (!levelId) throw new Error('No active level found.')

      const placementContext = resolveLevelPlacementContext(levelId)
      const { polygon, inferred } = resolveActionPolygon(action, placementContext)

      const slab = SlabNode.parse({
        name: toText(action.name, 'Slab'),
        polygon,
        elevation: toNumber(action.elevation, 0.05),
      })

      scene.createNode(slab, levelId)
      viewer.setSelection({ selectedIds: [slab.id] })

      return inferred
        ? `Added slab with ${polygon.length} points (auto-generated rectangle).`
        : `Added slab with ${polygon.length} points.`
    }

    case 'add_zone': {
      const levelId = resolveActiveLevelId()
      if (!levelId) throw new Error('No active level found.')

      const placementContext = resolveLevelPlacementContext(levelId)
      const { polygon, inferred } = resolveActionPolygon(action, placementContext)

      const zone = ZoneNode.parse({
        name: toText(action.name, 'Zone'),
        polygon,
        color: toText(action.color, '#3b82f6'),
      })

      scene.createNode(zone, levelId)
      viewer.setSelection({ zoneId: zone.id })

      return inferred
        ? `Added zone "${zone.name}" (auto-generated rectangle).`
        : `Added zone "${zone.name}".`
    }

    case 'add_roof': {
      const levelId = resolveActiveLevelId()
      if (!levelId) throw new Error('No active level found.')

      const placementContext = resolveLevelPlacementContext(levelId)
      const center = toPoint2(action.center) ?? placementContext.center
      const width = Math.max(toNumber(action.width, 3) ?? 3, 0.5)
      const slopeWidth = width / 2
      const roof = RoofNode.parse({
        name: toText(action.name, 'Roof'),
        position: [center[0], 0, center[1]],
        length: Math.max(toNumber(action.length, 4) ?? 4, 0.5),
        height: Math.max(toNumber(action.height, 1.5) ?? 1.5, 0.2),
        leftWidth: Math.max(toNumber(action.leftWidth, slopeWidth) ?? slopeWidth, 0.2),
        rightWidth: Math.max(toNumber(action.rightWidth, slopeWidth) ?? slopeWidth, 0.2),
        rotation: toNumber(action.rotation, 0),
      })

      scene.createNode(roof, levelId)
      viewer.setSelection({ selectedIds: [roof.id] })

      return 'Added roof.'
    }

    case 'add_ceiling': {
      const levelId = resolveActiveLevelId()
      if (!levelId) throw new Error('No active level found.')

      const placementContext = resolveLevelPlacementContext(levelId)
      const { polygon, inferred } = resolveActionPolygon(action, placementContext)

      const ceiling = CeilingNode.parse({
        name: toText(action.name, 'Ceiling'),
        polygon,
        height: toNumber(action.height, 2.5),
      })

      scene.createNode(ceiling, levelId)
      viewer.setSelection({ selectedIds: [ceiling.id] })

      return inferred
        ? `Added ceiling with ${polygon.length} points (auto-generated rectangle).`
        : `Added ceiling with ${polygon.length} points.`
    }

    case 'delete_selected': {
      const selectedIds = viewer.selection.selectedIds as string[]
      if (selectedIds.length > 0) {
        scene.deleteNodes(selectedIds as Parameters<typeof scene.deleteNodes>[0])
        viewer.setSelection({ selectedIds: [] })
        return `Deleted ${selectedIds.length} selected node(s).`
      }

      if (viewer.selection.zoneId) {
        scene.deleteNode(viewer.selection.zoneId)
        viewer.setSelection({ zoneId: null })
        return 'Deleted selected zone.'
      }

      return 'Nothing selected to delete.'
    }

    default:
      throw new Error(`Unsupported action type: ${action.type}`)
  }
}

export function executeEditorActions(actions: EditorAction[]): EditorActionExecutionSummary {
  const applied: string[] = []
  const failed: string[] = []

  for (const action of actions) {
    try {
      const result = executeSingleAction(action)
      applied.push(result)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown action failure.'
      failed.push(`${action.type}: ${message}`)
    }
  }

  return {
    applied,
    failed,
  }
}

export function buildEditorContextSnapshot() {
  const scene = useScene.getState()
  const viewer = useViewer.getState()
  const editor = useEditor.getState()
  const activeLevelId = viewer.selection.levelId ?? resolveActiveLevelId()
  const activeLevelGeometry = summarizeActiveLevelGeometry(activeLevelId ?? null)

  const nodeCounts = Object.values(scene.nodes).reduce<Record<string, number>>((acc, node) => {
    acc[node.type] = (acc[node.type] ?? 0) + 1
    return acc
  }, {})

  const selectedNodeSummaries = viewer.selection.selectedIds
    .map((nodeId) => (scene.nodes as Record<string, unknown>)[nodeId])
    .filter((node) => Boolean(node))
    .map((node) => (isObject(node) ? `${String(node.type)}:${String(node.id)}` : 'unknown'))

  return JSON.stringify(
    {
      editorState: {
        phase: editor.phase,
        mode: editor.mode,
        tool: editor.tool,
        structureLayer: editor.structureLayer,
      },
      viewerState: {
        cameraMode: viewer.cameraMode,
        levelMode: viewer.levelMode,
        wallMode: viewer.wallMode,
        showScans: viewer.showScans,
        showGuides: viewer.showGuides,
        selection: viewer.selection,
      },
      sceneState: {
        rootCount: scene.rootNodeIds.length,
        totalNodeCount: Object.keys(scene.nodes).length,
        nodeCounts,
        selectedNodeSummaries,
      },
      geometryGuidance: {
        activeLevelId: activeLevelId ?? null,
        activeLevelGeometry,
        defaults: {
          note: 'If points are omitted for add_wall/add_slab/add_zone/add_ceiling, editor will auto-place using active level center and bounds.',
          siteFallbackCenter: [0, 0],
        },
      },
    },
    null,
    2,
  )
}
