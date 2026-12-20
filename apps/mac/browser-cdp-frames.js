import { cdpOf, settleChildSessions } from './browser-cdp.js'

const collectOf = ({ frameTree, sessionId, frames }) => {
  if (frameTree === undefined || frameTree === null) return
  const frame = frameTree.frame
  if (frame !== undefined && typeof frame.id === 'string') {
    frames.set(frame.id, {
      frameId: frame.id,
      sessionId,
      parentId: typeof frame.parentId === 'string' ? frame.parentId : undefined,
      loaderId: typeof frame.loaderId === 'string' ? frame.loaderId : '',
      url: typeof frame.url === 'string' ? frame.url : '',
    })
  }
  for (const child of frameTree.childFrames ?? [])
    collectOf({ frameTree: child, sessionId, frames })
}

export const frameStateOf = async ({ webContents }) => {
  const cdp = await cdpOf(webContents)
  await settleChildSessions(cdp)
  const frames = new Map()
  for (const sessionId of [undefined, ...cdp.childSessions]) {
    try {
      const tree = await cdp.send('Page.getFrameTree', {}, sessionId)
      collectOf({ frameTree: tree?.frameTree, sessionId, frames })
    } catch {}
  }
  const mainFrameId = [...frames.values()].find((frame) => frame.parentId === undefined)?.frameId
  return { cdp, webContents, frames, mainFrameId }
}

export const frameOf = ({ frameState, frameId }) => frameState.frames.get(frameId)

export const sessionOfFrame = ({ frameState, frameId }) => frameState.frames.get(frameId)?.sessionId

export const quadRectOf = (quads) => {
  const quad = Array.isArray(quads) ? quads[0] : undefined
  if (!Array.isArray(quad) || quad.length < 8) return undefined
  const xs = [quad[0], quad[2], quad[4], quad[6]]
  const ys = [quad[1], quad[3], quad[5], quad[7]]
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  return {
    x: left,
    y: top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  }
}

export const coordinateRootOf = ({ frameState, frameId }) => {
  let current = frameState.frames.get(frameId)
  for (
    let step = 0;
    step < 32 && current !== undefined && current.parentId !== undefined;
    step += 1
  ) {
    const parent = frameState.frames.get(current.parentId)
    if (parent === undefined || parent.sessionId !== current.sessionId) return current
    current = parent
  }
  return current
}

export function readScroll() {
  return { x: Math.round(window.scrollX), y: Math.round(window.scrollY) }
}

export const mainScrollOf = async ({ frameState }) => {
  const frame = frameState.frames.get(frameState.mainFrameId)
  try {
    const answer = await frameState.cdp.send(
      'Runtime.evaluate',
      { expression: `(${readScroll.toString()})()`, returnByValue: true },
      frame?.sessionId,
    )
    const value = answer?.result?.value
    const x = Number(value?.x)
    const y = Number(value?.y)
    if (Number.isFinite(x) && Number.isFinite(y)) return { x, y }
  } catch {
    return { x: 0, y: 0 }
  }
  return { x: 0, y: 0 }
}

export const frameOffsetOf = async ({ frameState, frameId }) => {
  const frame = frameState.frames.get(frameId)
  if (frame === undefined || frame.parentId === undefined) return { x: 0, y: 0 }
  const parent = frameState.frames.get(frame.parentId)
  if (parent === undefined) return { x: 0, y: 0 }
  const outer = await frameOffsetOf({ frameState, frameId: parent.frameId })
  if (parent.sessionId === frame.sessionId) return outer
  try {
    const owner = await frameState.cdp.send('DOM.getFrameOwner', { frameId }, parent.sessionId)
    const quads = await frameState.cdp.send(
      'DOM.getContentQuads',
      { backendNodeId: owner.backendNodeId },
      parent.sessionId,
    )
    const rect = quadRectOf(quads?.quads)
    if (rect === undefined) return outer
    return { x: outer.x + rect.x, y: outer.y + rect.y }
  } catch {
    return outer
  }
}

export function readViewport() {
  return { width: window.innerWidth, height: window.innerHeight }
}

export const frameViewportOf = async ({ frameState, frameId }) => {
  const root = coordinateRootOf({ frameState, frameId })
  if (root === undefined) return undefined
  try {
    const world = await frameState.cdp.send(
      'Page.createIsolatedWorld',
      { frameId: root.frameId, worldName: 'atlas-metrics' },
      root.sessionId,
    )
    const answer = await frameState.cdp.send(
      'Runtime.evaluate',
      {
        expression: `(${readViewport.toString()})()`,
        returnByValue: true,
        contextId: world?.executionContextId,
      },
      root.sessionId,
    )
    const width = Number(answer?.result?.value?.width)
    const height = Number(answer?.result?.value?.height)
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)
      return { width: Math.floor(width), height: Math.floor(height) }
  } catch {
    return undefined
  }
  return undefined
}

export const ownerFrameOf = async ({ frameState, sessionId, backendNodeId }) => {
  try {
    const answer = await frameState.cdp.send(
      'DOM.describeNode',
      { backendNodeId, depth: 0 },
      sessionId,
    )
    const frameId = answer?.node?.frameId
    return typeof frameId === 'string' && frameId !== '' ? frameId : undefined
  } catch {
    return undefined
  }
}

export const frameOwnerBackendOf = async ({ frameState, frameId }) => {
  const frame = frameState.frames.get(frameId)
  if (frame === undefined || frame.parentId === undefined) return undefined
  const parent = frameState.frames.get(frame.parentId)
  if (parent === undefined) return undefined
  try {
    const owner = await frameState.cdp.send('DOM.getFrameOwner', { frameId }, parent.sessionId)
    return Number.isFinite(Number(owner?.backendNodeId)) ? Number(owner.backendNodeId) : undefined
  } catch {
    return undefined
  }
}

export const documentNodeOf = async ({ frameState, frameId }) => {
  const frame = frameState.frames.get(frameId)
  if (frame === undefined) return undefined
  const parent = frame.parentId === undefined ? undefined : frameState.frames.get(frame.parentId)
  try {
    if (parent !== undefined && parent.sessionId === frame.sessionId) {
      const owner = await frameState.cdp.send('DOM.getFrameOwner', { frameId }, parent.sessionId)
      const described = await frameState.cdp.send(
        'DOM.describeNode',
        { backendNodeId: owner?.backendNodeId, depth: 0 },
        parent.sessionId,
      )
      const nodeId = described?.node?.contentDocument?.nodeId
      if (Number.isFinite(Number(nodeId)))
        return { sessionId: parent.sessionId, nodeId: Number(nodeId) }
    }
    const document = await frameState.cdp.send('DOM.getDocument', { depth: 0 }, frame.sessionId)
    const nodeId = document?.root?.nodeId
    if (Number.isFinite(Number(nodeId)))
      return { sessionId: frame.sessionId, nodeId: Number(nodeId) }
  } catch {
    return undefined
  }
  return undefined
}
