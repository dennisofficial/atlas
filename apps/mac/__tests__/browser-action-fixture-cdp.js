const laterOf = (state) => state.snapshots > 1

export const emitNavigation = (state) => {
  for (const handler of state.handlers['did-start-navigation'] ?? [])
    handler({ url: state.url, isMainFrame: true, isSameDocument: false })
  for (const handler of state.handlers['did-stop-loading'] ?? []) handler()
}

const frameOf = ({ state, frameId, loaderId, url, parentId, childFrames = [] }) => ({
  frame: {
    id: frameId,
    loaderId,
    url,
    ...(parentId === undefined ? {} : { parentId }),
  },
  childFrames,
})

const frameTreeOf = (state, sessionId) => {
  if (sessionId !== undefined) {
    return state.sessionTrees?.[sessionId] ?? { frame: { id: sessionId, loaderId: 'L1', url: '' } }
  }
  return (
    state.frameTree ??
    frameOf({ state, frameId: 'F1', loaderId: state.loaderId ?? 'L1', url: state.url })
  )
}

const axOf = (state, params, sessionId) => {
  if (params?.frameId !== undefined) return state.frameAx?.[params.frameId] ?? []
  if (sessionId !== undefined) return state.sessionAx?.[sessionId] ?? []
  state.snapshots += 1
  const later = laterOf(state)
  return (later ? (state.afterAx ?? state.ax) : state.ax) ?? []
}

const quadsOf = (state, params) => {
  state.quadsBackend = params.backendNodeId
  const next = state.points !== undefined ? state.points.shift() : state.point
  if (next === undefined) return [[0, 0, 10, 0, 10, 10, 0, 10]]
  if (next.error !== undefined) return []
  return [
    [
      next.x - 5,
      next.y - 5,
      next.x + 5,
      next.y - 5,
      next.x + 5,
      next.y + 5,
      next.x - 5,
      next.y + 5,
    ],
  ]
}

const callResultOf = (state, params) => {
  const code = params.functionDeclaration ?? ''
  if (code.includes('atlasFocus')) return state.focus ?? { focused: true, password: false }
  if (code.includes('atlasRead'))
    return state.field ?? { value: 'hello', length: 5, password: false }
  if (code.includes('atlasText')) return state.elementText ?? 'Element text'
  if (code.includes('atlasChoose')) return state.option ?? { label: 'Canada' }
  if (code.includes('atlasScroll')) return state.scrollTo ?? { x: 0, y: 120 }
  if (code.includes('atlasOverlaps')) return state.overlaps ?? true
  if (code.includes('atlasPageInfo')) return null
  if (code.includes('isConnected')) return state.connected ?? true
  return null
}

const describedOf = (state, params) => {
  if (params.nodeId !== undefined && state.nodes?.[params.nodeId] !== undefined)
    return state.nodes[params.nodeId]
  if (params.backendNodeId !== undefined && state.nodeInfo?.[params.backendNodeId] !== undefined)
    return { backendNodeId: params.backendNodeId, ...state.nodeInfo[params.backendNodeId] }
  const attributes = state.attributes?.[params.backendNodeId] ?? []
  return {
    backendNodeId: params.backendNodeId,
    attributes,
    ...(state.frameIds?.[params.backendNodeId] === undefined
      ? {}
      : { frameId: state.frameIds[params.backendNodeId] }),
    ...(state.contentDocuments?.[params.backendNodeId] === undefined
      ? {}
      : { contentDocument: { nodeId: state.contentDocuments[params.backendNodeId] } }),
  }
}

export const cdpDefaultOf =
  (state) =>
  async ({ method, params, sessionId }) => {
    if (method === 'Page.getFrameTree') return { frameTree: frameTreeOf(state, sessionId) }
    if (method === 'Accessibility.getFullAXTree') return { nodes: axOf(state, params, sessionId) }
    if (method === 'Accessibility.getPartialAXTree')
      return { nodes: state.partialAx?.[params.backendNodeId] ?? [] }
    if (method === 'Page.createIsolatedWorld') return { executionContextId: 1 }
    if (method === 'Runtime.evaluate') {
      if (typeof state.evaluate === 'function') {
        const custom = state.evaluate({ params, sessionId })
        if (custom !== undefined) return custom
      }
      if (String(params.expression).includes('data-atlas-scan'))
        return { result: { value: { candidates: state.candidates ?? [] } } }
      if (String(params.expression).includes('innerText'))
        return { result: { value: state.pageText ?? 'Fixture page text' } }
      if (String(params.expression).includes('innerWidth')) return { result: { value: state.size } }
      if (String(params.expression).includes('atlasPageInfo')) {
        state.snapshots += 0
        return {
          result: {
            value: {
              title:
                laterOf(state) && state.afterTitle !== undefined
                  ? state.afterTitle
                  : (state.title ?? 'Fixture'),
              url: laterOf(state) && state.afterUrl !== undefined ? state.afterUrl : state.url,
              scrollY: 0,
              scrollMax: state.scrollMax ?? 0,
            },
          },
        }
      }
      return { result: { value: null } }
    }
    if (method === 'DOM.getDocument') return { root: { nodeId: 1, backendNodeId: 1 } }
    if (method === 'DOM.querySelectorAll') return { nodeIds: [] }
    if (method === 'DOM.querySelector') return { nodeId: 0 }
    if (method === 'DOM.describeNode') return { node: describedOf(state, params) }
    if (method === 'DOM.getContentQuads') return { quads: quadsOf(state, params) }
    if (method === 'DOM.scrollIntoViewIfNeeded') return {}
    if (method === 'DOM.resolveNode')
      return { object: { objectId: `obj-${params.backendNodeId ?? params.nodeId}` } }
    if (method === 'Runtime.callFunctionOn')
      return { result: { value: callResultOf(state, params) } }
    if (method === 'DOM.getNodeForLocation') {
      const hit = state.hits !== undefined ? state.hits.shift() : state.hit
      return {
        backendNodeId:
          hit?.target === true ? state.quadsBackend : (hit?.backendNodeId ?? state.quadsBackend),
        frameId: hit?.frameId ?? state.hitFrame ?? state.frameId ?? 'F1',
      }
    }
    if (method === 'DOM.getFrameOwner')
      return { backendNodeId: state.frameOwners?.[params.frameId] ?? 0 }
    return {}
  }
