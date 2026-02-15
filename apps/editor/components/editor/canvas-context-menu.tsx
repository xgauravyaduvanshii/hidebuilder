'use client'

import {
  type AnyNode,
  type AnyNodeId,
  emitter,
  type GridEvent,
  generateId,
  type ItemNode,
  pointInPolygon,
  resolveLevelId,
  sceneRegistry,
  useScene,
} from '@hide-builder/core'
import { useViewer } from '@hide-builder/viewer'
import {
  CheckSquare,
  ClipboardCopy,
  ClipboardPaste,
  Move,
  Scissors,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Vector3 } from 'three'
import { sfxEmitter } from '@/lib/sfx-bus'
import useAIAssistant from '@/store/use-ai-assistant'
import useEditor from '@/store/use-editor'

type CopyableNodeType = Extract<
  AnyNode['type'],
  'item' | 'wall' | 'slab' | 'ceiling' | 'roof' | 'zone'
>
type CopyableNode = Extract<AnyNode, { type: CopyableNodeType }>
type NodeMap = Record<string, AnyNode>

const COPYABLE_TYPES: Set<CopyableNodeType> = new Set([
  'item',
  'wall',
  'slab',
  'ceiling',
  'roof',
  'zone',
])

type SceneClipboard = {
  rootIds: AnyNodeId[]
  nodesById: Record<string, CopyableNode>
  anchor: { x: number; z: number } | null
}

type MenuState = {
  open: boolean
  x: number
  y: number
  worldPosition: { x: number; y: number; z: number } | null
}

function isCopyableNode(
  node: AnyNode | null | undefined,
): node is AnyNode & { type: CopyableNodeType } {
  if (!node) return false
  return COPYABLE_TYPES.has(node.type as CopyableNodeType)
}

function toNodeId(value: string | null | undefined): AnyNodeId | null {
  return value ? (value as AnyNodeId) : null
}

function getChildIds(node: AnyNode | CopyableNode): AnyNodeId[] {
  switch (node.type) {
    case 'site':
      return node.children.map((child) =>
        typeof child === 'string' ? child : child.id,
      ) as AnyNodeId[]
    case 'building':
    case 'level':
    case 'wall':
    case 'ceiling':
      return [...node.children] as AnyNodeId[]
    default:
      return []
  }
}

function cloneData<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value)
  }
  return JSON.parse(JSON.stringify(value)) as T
}

function averagePoint(points: Array<{ x: number; z: number }>): { x: number; z: number } | null {
  if (points.length === 0) return null
  let sumX = 0
  let sumZ = 0
  for (const point of points) {
    sumX += point.x
    sumZ += point.z
  }
  return {
    x: sumX / points.length,
    z: sumZ / points.length,
  }
}

function toPolygonAnchor(points: [number, number][]): { x: number; z: number } | null {
  if (points.length === 0) return null
  const mapped = points.map(([x, z]) => ({ x, z }))
  return averagePoint(mapped)
}

function getNodeAnchor(node: AnyNode): { x: number; z: number } | null {
  switch (node.type) {
    case 'item':
      return { x: node.position[0], z: node.position[2] }
    case 'wall':
      return {
        x: (node.start[0] + node.end[0]) / 2,
        z: (node.start[1] + node.end[1]) / 2,
      }
    case 'slab':
    case 'ceiling':
    case 'zone':
      return toPolygonAnchor(node.polygon)
    case 'roof':
      return { x: node.position[0], z: node.position[2] }
    default:
      return null
  }
}

function getTargetIdsFromSelection(
  selection: ReturnType<typeof useViewer.getState>['selection'],
  nodes: NodeMap,
): AnyNodeId[] {
  if (selection.selectedIds.length > 0) {
    return selection.selectedIds.filter((id): id is AnyNodeId => Boolean(nodes[id]))
  }
  if (selection.zoneId && nodes[selection.zoneId]) {
    return [selection.zoneId as AnyNodeId]
  }
  return []
}

function normalizeRootIds(ids: AnyNodeId[], nodes: NodeMap): AnyNodeId[] {
  const idSet = new Set(ids)
  return ids.filter((id) => {
    let parentId = toNodeId(nodes[id]?.parentId)
    while (parentId) {
      if (idSet.has(parentId)) return false
      parentId = toNodeId(nodes[parentId]?.parentId)
    }
    return true
  })
}

function collectSubtreeIds(nodeId: AnyNodeId, nodes: NodeMap, collected: Set<string>) {
  if (collected.has(nodeId)) return
  const node = nodes[nodeId]
  if (!node) return

  collected.add(nodeId)

  for (const childId of getChildIds(node)) {
    if (nodes[childId]) {
      collectSubtreeIds(childId, nodes, collected)
    }
  }
}

function buildClipboard(targetIds: AnyNodeId[], nodes: NodeMap): SceneClipboard | null {
  const copyableIds = targetIds.filter((id) => isCopyableNode(nodes[id]))
  if (copyableIds.length === 0) return null

  const rootIds = normalizeRootIds(copyableIds, nodes)
  const collected = new Set<string>()
  for (const rootId of rootIds) {
    collectSubtreeIds(rootId, nodes, collected)
  }

  const nodesById: Record<string, CopyableNode> = {}
  for (const id of collected) {
    const node = nodes[id]
    if (!node || !isCopyableNode(node)) continue
    nodesById[id] = cloneData(node)
  }

  const anchors: Array<{ x: number; z: number }> = []
  for (const rootId of rootIds) {
    const node = nodes[rootId]
    if (!node) continue
    const anchor = getNodeAnchor(node)
    if (anchor) anchors.push(anchor)
  }

  return {
    rootIds,
    nodesById,
    anchor: averagePoint(anchors),
  }
}

function buildCreationOrder(
  rootIds: AnyNodeId[],
  nodesById: Record<string, CopyableNode>,
): AnyNodeId[] {
  const order: AnyNodeId[] = []
  const visited = new Set<string>()

  const visit = (id: AnyNodeId) => {
    if (visited.has(id)) return
    const node = nodesById[id]
    if (!node) return
    visited.add(id)
    order.push(id)

    for (const childId of getChildIds(node)) {
      if (nodesById[childId]) {
        visit(childId)
      }
    }
  }

  for (const rootId of rootIds) {
    visit(rootId)
  }

  for (const nodeId of Object.keys(nodesById)) {
    visit(nodeId as AnyNodeId)
  }

  return order
}

function offsetPolygon(points: [number, number][], dx: number, dz: number): [number, number][] {
  return points.map(([x, z]) => [x + dx, z + dz])
}

function applyOffset(
  node: CopyableNode,
  originalParentId: AnyNodeId | null,
  oldToNewId: Record<string, AnyNodeId>,
  dx: number,
  dz: number,
) {
  if (dx === 0 && dz === 0) return

  switch (node.type) {
    case 'item': {
      const attachTo = node.asset.attachTo
      const parentWasCloned = originalParentId ? Boolean(oldToNewId[originalParentId]) : false
      const isAttached = attachTo === 'wall' || attachTo === 'wall-side' || attachTo === 'ceiling'

      // Keep attached clones in place unless the parent surface was cloned too.
      if (isAttached && !parentWasCloned) return

      node.position = [node.position[0] + dx, node.position[1], node.position[2] + dz]
      return
    }
    case 'wall':
      node.start = [node.start[0] + dx, node.start[1] + dz]
      node.end = [node.end[0] + dx, node.end[1] + dz]
      return
    case 'slab':
      node.polygon = offsetPolygon(node.polygon, dx, dz)
      node.holes = node.holes.map((hole) => offsetPolygon(hole, dx, dz))
      return
    case 'ceiling':
      node.polygon = offsetPolygon(node.polygon, dx, dz)
      return
    case 'zone':
      node.polygon = offsetPolygon(node.polygon, dx, dz)
      return
    case 'roof':
      node.position = [node.position[0] + dx, node.position[1], node.position[2] + dz]
      return
  }
}

function resolveRootPasteParent(
  node: CopyableNode,
  originalParentId: AnyNodeId | null,
  oldToNewId: Record<string, AnyNodeId>,
  nodes: NodeMap,
  activeLevelId: AnyNodeId | null,
): AnyNodeId | undefined {
  if (originalParentId && oldToNewId[originalParentId]) {
    return oldToNewId[originalParentId]
  }

  if (
    node.type === 'item' &&
    originalParentId &&
    nodes[originalParentId] &&
    (node.asset.attachTo === 'wall' ||
      node.asset.attachTo === 'wall-side' ||
      node.asset.attachTo === 'ceiling')
  ) {
    return originalParentId
  }

  if (
    activeLevelId &&
    (node.type === 'item' ||
      node.type === 'wall' ||
      node.type === 'slab' ||
      node.type === 'ceiling' ||
      node.type === 'roof' ||
      node.type === 'zone')
  ) {
    return activeLevelId
  }

  return originalParentId ?? undefined
}

function nodeLabel(node: AnyNode): string {
  switch (node.type) {
    case 'item':
      return `${node.asset.name} (${node.id})`
    case 'zone':
      return `${node.name} (${node.id})`
    default:
      return `${node.type} (${node.id})`
  }
}

function isNodeInZone(node: AnyNode, zone: Extract<AnyNode, { type: 'zone' }>): boolean {
  switch (node.type) {
    case 'item': {
      const object = sceneRegistry.nodes.get(node.id)
      if (object) {
        const position = new Vector3()
        object.getWorldPosition(position)
        return pointInPolygon(position.x, position.z, zone.polygon)
      }
      return pointInPolygon(node.position[0], node.position[2], zone.polygon)
    }
    case 'wall':
      return (
        pointInPolygon(node.start[0], node.start[1], zone.polygon) ||
        pointInPolygon(node.end[0], node.end[1], zone.polygon)
      )
    case 'slab':
    case 'ceiling':
      return node.polygon.some(([x, z]) => pointInPolygon(x, z, zone.polygon))
    case 'roof':
      return pointInPolygon(node.position[0], node.position[2], zone.polygon)
    default:
      return false
  }
}

type ActionItemProps = {
  icon: ReactNode
  label: string
  shortcut?: string
  disabled?: boolean
  onClick: () => void
}

function ActionItem({ icon, label, shortcut, disabled = false, onClick }: ActionItemProps) {
  return (
    <button
      type="button"
      className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45"
      disabled={disabled}
      onClick={onClick}
    >
      <span className="flex items-center gap-2 text-zinc-100">
        <span className="text-zinc-300">{icon}</span>
        <span>{label}</span>
      </span>
      {shortcut && <span className="text-[11px] text-zinc-400">{shortcut}</span>}
    </button>
  )
}

export function CanvasContextMenu() {
  const selection = useViewer((state) => state.selection)
  const nodes = useScene((state) => state.nodes) as NodeMap
  const phase = useEditor((state) => state.phase)
  const structureLayer = useEditor((state) => state.structureLayer)

  const [menuState, setMenuState] = useState<MenuState>({
    open: false,
    x: 0,
    y: 0,
    worldPosition: null,
  })
  const [mounted, setMounted] = useState(false)
  const [clipboardVersion, setClipboardVersion] = useState(0)

  const menuRef = useRef<HTMLDivElement>(null)
  const clipboardRef = useRef<SceneClipboard | null>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  const closeMenu = useCallback(() => {
    setMenuState((current) => ({ ...current, open: false }))
  }, [])

  useEffect(() => {
    const onGridContextMenu = (event: GridEvent) => {
      const nativeEvent = event.nativeEvent as unknown as MouseEvent
      if (!nativeEvent.ctrlKey || nativeEvent.button !== 2) return
      nativeEvent.preventDefault()
      nativeEvent.stopPropagation()

      const hoveredId = useViewer.getState().hoveredId
      const sceneNodes = useScene.getState().nodes as NodeMap
      if (hoveredId && sceneNodes[hoveredId] && isCopyableNode(sceneNodes[hoveredId])) {
        const hoveredNode = sceneNodes[hoveredId]
        if (hoveredNode.type === 'zone') {
          useViewer.getState().setSelection({
            zoneId: hoveredNode.id as Extract<AnyNode, { type: 'zone' }>['id'],
            selectedIds: [],
          })
        } else {
          useViewer.getState().setSelection({ selectedIds: [hoveredNode.id] })
        }
      }

      setMenuState({
        open: true,
        x: nativeEvent.clientX,
        y: nativeEvent.clientY,
        worldPosition: {
          x: event.position[0],
          y: event.position[1],
          z: event.position[2],
        },
      })
    }

    emitter.on('grid:context-menu', onGridContextMenu)
    return () => {
      emitter.off('grid:context-menu', onGridContextMenu)
    }
  }, [])

  useEffect(() => {
    if (!menuState.open) return

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) {
        closeMenu()
        return
      }
      if (!menuRef.current?.contains(target)) {
        closeMenu()
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeMenu()
      }
    }

    const onBlur = () => closeMenu()

    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onBlur)
    window.addEventListener('scroll', onBlur, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onBlur)
      window.removeEventListener('scroll', onBlur, true)
    }
  }, [closeMenu, menuState.open])

  const targetIds = useMemo(() => getTargetIdsFromSelection(selection, nodes), [nodes, selection])
  const targetNodes = useMemo(
    () => targetIds.map((id) => nodes[id]).filter((node): node is AnyNode => Boolean(node)),
    [nodes, targetIds],
  )

  const canCopy = targetNodes.length > 0 && targetNodes.every((node) => isCopyableNode(node))
  const canCut = canCopy
  const canDelete = targetNodes.length > 0
  const canPaste = clipboardVersion > 0 && clipboardRef.current !== null
  const selectedId = selection.selectedIds[0] as AnyNodeId | undefined
  const canMove = Boolean(selectedId && nodes[selectedId]?.type === 'item')
  const canAddToAI = targetNodes.length > 0
  const canSelectAll = phase !== 'site' && Boolean(selection.levelId)

  const menuPosition = useMemo(() => {
    if (!mounted) return { x: menuState.x, y: menuState.y }
    const menuWidth = 220
    const menuHeight = 280
    const margin = 8
    return {
      x: Math.max(margin, Math.min(menuState.x, window.innerWidth - menuWidth - margin)),
      y: Math.max(margin, Math.min(menuState.y, window.innerHeight - menuHeight - margin)),
    }
  }, [mounted, menuState.x, menuState.y])

  const onCopy = useCallback(() => {
    const sceneNodes = useScene.getState().nodes as NodeMap
    const selected = useViewer.getState().selection
    const ids = getTargetIdsFromSelection(selected, sceneNodes)
    const clipboard = buildClipboard(ids, sceneNodes)
    if (!clipboard) {
      closeMenu()
      return
    }
    clipboardRef.current = clipboard
    setClipboardVersion((value) => value + 1)
    closeMenu()
  }, [closeMenu])

  const onDelete = useCallback(() => {
    const sceneNodes = useScene.getState().nodes as NodeMap
    const selected = useViewer.getState().selection
    const ids = normalizeRootIds(getTargetIdsFromSelection(selected, sceneNodes), sceneNodes)
    if (ids.length === 0) {
      closeMenu()
      return
    }

    if (ids.length === 1) {
      const firstId = ids[0]
      const node = firstId ? sceneNodes[firstId] : undefined
      if (node?.type === 'item') {
        sfxEmitter.emit('sfx:item-delete')
      } else {
        sfxEmitter.emit('sfx:structure-delete')
      }
    } else {
      sfxEmitter.emit('sfx:structure-delete')
    }

    useScene.getState().deleteNodes(ids)
    useViewer.getState().setSelection({ selectedIds: [], zoneId: null })
    closeMenu()
  }, [closeMenu])

  const onCut = useCallback(() => {
    onCopy()
    const sceneNodes = useScene.getState().nodes as NodeMap
    const selected = useViewer.getState().selection
    const ids = normalizeRootIds(getTargetIdsFromSelection(selected, sceneNodes), sceneNodes)
    if (ids.length > 0) {
      useScene.getState().deleteNodes(ids)
      useViewer.getState().setSelection({ selectedIds: [], zoneId: null })
    }
    closeMenu()
  }, [closeMenu, onCopy])

  const onPaste = useCallback(() => {
    const clipboard = clipboardRef.current
    if (!clipboard) {
      closeMenu()
      return
    }

    const scene = useScene.getState()
    const sceneNodes = scene.nodes as NodeMap
    const activeLevelId = useViewer.getState().selection.levelId as AnyNodeId | null

    const creationOrder = buildCreationOrder(clipboard.rootIds, clipboard.nodesById)
    const oldToNewId: Record<string, AnyNodeId> = {}
    for (const oldId of creationOrder) {
      const oldNode = clipboard.nodesById[oldId]
      if (!oldNode) continue
      oldToNewId[oldId] = generateId(oldNode.type)
    }

    const pasteAnchor = clipboard.anchor
    const pasteTarget = menuState.worldPosition
    const dx =
      pasteAnchor && pasteTarget ? Number.parseFloat((pasteTarget.x - pasteAnchor.x).toFixed(4)) : 0
    const dz =
      pasteAnchor && pasteTarget ? Number.parseFloat((pasteTarget.z - pasteAnchor.z).toFixed(4)) : 0

    const ops: { node: AnyNode; parentId?: AnyNodeId }[] = []

    for (const oldId of creationOrder) {
      const source = clipboard.nodesById[oldId]
      const newId = oldToNewId[oldId]
      if (!source || !newId) continue

      const cloned = cloneData(source)
      const originalParentId = toNodeId(source.parentId)

      let parentId: AnyNodeId | undefined
      if (originalParentId && oldToNewId[originalParentId]) {
        parentId = oldToNewId[originalParentId]
      } else if (clipboard.rootIds.includes(oldId)) {
        parentId = resolveRootPasteParent(
          cloned,
          originalParentId,
          oldToNewId,
          sceneNodes,
          activeLevelId,
        )
      } else if (originalParentId) {
        parentId = originalParentId
      }

      cloned.id = newId as typeof cloned.id
      cloned.parentId = parentId ?? null

      if ((cloned.type === 'wall' || cloned.type === 'ceiling') && Array.isArray(cloned.children)) {
        cloned.children = cloned.children
          .map((childId) => oldToNewId[childId])
          .filter((childId): childId is ItemNode['id'] => Boolean(childId))
      }

      applyOffset(cloned, originalParentId, oldToNewId, dx, dz)

      ops.push({ node: cloned as AnyNode, parentId })
    }

    if (ops.length === 0) {
      closeMenu()
      return
    }

    scene.createNodes(ops)
    const nextNodes = useScene.getState().nodes as NodeMap

    const pastedRootIds = clipboard.rootIds
      .map((oldId) => oldToNewId[oldId])
      .filter((id): id is AnyNodeId => Boolean(id))

    const pastedZoneIds = pastedRootIds.filter((id) => nextNodes[id]?.type === 'zone')
    const pastedSelectableIds = pastedRootIds.filter((id) => nextNodes[id]?.type !== 'zone')

    if (pastedSelectableIds.length > 0) {
      useViewer.getState().setSelection({ selectedIds: pastedSelectableIds, zoneId: null })
    } else if (pastedZoneIds.length > 0) {
      useViewer.getState().setSelection({
        zoneId: pastedZoneIds[0] as Extract<AnyNode, { type: 'zone' }>['id'],
        selectedIds: [],
      })
    }

    closeMenu()
  }, [closeMenu, menuState.worldPosition])

  const onMove = useCallback(() => {
    const selectedId = useViewer.getState().selection.selectedIds[0]
    if (!selectedId) {
      closeMenu()
      return
    }
    const node = (useScene.getState().nodes as NodeMap)[selectedId]
    if (!node || node.type !== 'item') {
      closeMenu()
      return
    }

    sfxEmitter.emit('sfx:item-pick')
    useEditor.getState().setMovingNode(node as ItemNode)
    useViewer.getState().setSelection({ selectedIds: [] })
    closeMenu()
  }, [closeMenu])

  const onSelectAll = useCallback(() => {
    const editor = useEditor.getState()
    const viewer = useViewer.getState()
    const sceneNodes = useScene.getState().nodes as NodeMap
    const activeLevelId = viewer.selection.levelId

    if (!activeLevelId) {
      closeMenu()
      return
    }

    if (editor.phase === 'structure' && editor.structureLayer === 'zones') {
      const zones = Object.values(sceneNodes).filter(
        (node): node is Extract<AnyNode, { type: 'zone' }> =>
          node.type === 'zone' && node.parentId === activeLevelId,
      )
      const firstZone = zones[0]
      if (firstZone) {
        viewer.setSelection({ zoneId: firstZone.id, selectedIds: [] })
      }
      closeMenu()
      return
    }

    const zoneFilter =
      viewer.selection.zoneId && sceneNodes[viewer.selection.zoneId]?.type === 'zone'
        ? (sceneNodes[viewer.selection.zoneId] as Extract<AnyNode, { type: 'zone' }>)
        : null

    const nextIds: AnyNodeId[] = []
    for (const node of Object.values(sceneNodes)) {
      const levelId = resolveLevelId(node, sceneNodes as Record<AnyNodeId, AnyNode>)
      if (levelId !== activeLevelId) continue

      if (editor.phase === 'furnish') {
        if (node.type !== 'item') continue
        if (node.asset.category === 'door' || node.asset.category === 'window') continue
      } else if (editor.phase === 'structure') {
        if (
          node.type === 'wall' ||
          node.type === 'slab' ||
          node.type === 'ceiling' ||
          node.type === 'roof'
        ) {
          // Keep
        } else if (
          node.type === 'item' &&
          (node.asset.category === 'door' || node.asset.category === 'window')
        ) {
          // Keep
        } else {
          continue
        }
      } else {
        continue
      }

      if (zoneFilter && !isNodeInZone(node, zoneFilter)) continue
      nextIds.push(node.id)
    }

    viewer.setSelection({ selectedIds: nextIds })
    closeMenu()
  }, [closeMenu])

  const onAddToAI = useCallback(() => {
    const sceneNodes = useScene.getState().nodes as NodeMap
    const selected = useViewer.getState().selection
    const ids = getTargetIdsFromSelection(selected, sceneNodes)

    const lines = ids
      .map((id) => sceneNodes[id])
      .filter((node): node is AnyNode => Boolean(node))
      .slice(0, 8)
      .map((node) => `- ${nodeLabel(node)}`)

    const contextBlock =
      lines.length > 0
        ? `Use these selected nodes as context:\n${lines.join('\n')}\n\n`
        : 'Use the current scene selection as context.\n\n'

    const ai = useAIAssistant.getState()
    ai.setPanelOpen(true)
    ai.setPendingPrompt(`${contextBlock}Please help me edit this design:`)
    closeMenu()
  }, [closeMenu])

  if (!mounted || !menuState.open) return null

  return createPortal(
    <div
      ref={menuRef}
      className="fixed z-[90] min-w-[220px] rounded-xl border border-white/15 bg-[#080d18]/95 p-1.5 shadow-[0_16px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl"
      style={{
        left: menuPosition.x,
        top: menuPosition.y,
      }}
    >
      <ActionItem
        icon={<ClipboardCopy className="h-4 w-4" />}
        label="Copy"
        shortcut="Ctrl+C"
        disabled={!canCopy}
        onClick={onCopy}
      />
      <ActionItem
        icon={<ClipboardPaste className="h-4 w-4" />}
        label="Paste"
        shortcut="Ctrl+V"
        disabled={!canPaste}
        onClick={onPaste}
      />
      <ActionItem
        icon={<Scissors className="h-4 w-4" />}
        label="Cut"
        shortcut="Ctrl+X"
        disabled={!canCut}
        onClick={onCut}
      />
      <ActionItem
        icon={<Trash2 className="h-4 w-4" />}
        label="Delete"
        shortcut="Del"
        disabled={!canDelete}
        onClick={onDelete}
      />

      <div className="my-1 h-px bg-white/10" />

      <ActionItem
        icon={<Move className="h-4 w-4" />}
        label="Move"
        disabled={!canMove}
        onClick={onMove}
      />
      <ActionItem
        icon={<Sparkles className="h-4 w-4" />}
        label="Add to AI"
        disabled={!canAddToAI}
        onClick={onAddToAI}
      />
      <ActionItem
        icon={<CheckSquare className="h-4 w-4" />}
        label="Select All"
        shortcut="Ctrl+A"
        disabled={!canSelectAll}
        onClick={onSelectAll}
      />
    </div>,
    document.body,
  )
}
