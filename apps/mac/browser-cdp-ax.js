import { refFor } from './browser-cdp-refs.js'
import { ownerFrameOf } from './browser-cdp-frames.js'
import { scanIntoItems } from './browser-cdp-scan.js'

import {
  CONTROL_ROLES,
  ITEM_CAP,
  LANDMARK_ROLES,
  MAX_FRAME_DEPTH,
  NAME_LIMIT,
  OPTION_LIMIT,
  SCOPED_OPTION_LIMIT,
  TEXT_LIMIT,
  cap,
  describeOf,
  lineOf,
  optionLineOf,
  passwordOf,
  propsOf,
  roleOf,
  squash,
  statesOf,
  textOfNode,
  frameNodeOf,
  cellNameOf,
  collectOptions,
  controlsIn,
  subtreeHasControl,
} from './browser-cdp-ax-lines.js'

const frameOwnerOfNode = async ({ frameState, node, sessionId }) => {
  if (!Number.isFinite(Number(node.backendDOMNodeId))) return undefined
  return ownerFrameOf({ frameState, sessionId, backendNodeId: node.backendDOMNodeId })
}

export const axFrameOf = async ({
  frameState,
  frameId,
  frameDepth = 0,
  scopedBackendNodeId,
  visited = new Set(),
  includeScan = true,
}) => {
  if (visited.has(frameId)) return { items: [], placements: new Map(), emitted: new Set() }
  visited.add(frameId)
  const source = await frameNodeOf({ frameState, frameId, scopedBackendNodeId })
  if (source.missing === true) return { missing: true }
  const { frame, byId, root } = source
  const items = []
  const placements = new Map()
  const emitted = new Set()
  const consumed = new Set()
  const optionsLimitOf = (node) =>
    node.backendDOMNodeId === scopedBackendNodeId ? SCOPED_OPTION_LIMIT : OPTION_LIMIT

  const place = ({ node, childDepth }) => {
    const entry = { childDepth, startIndex: items.length, endIndex: items.length }
    if (node !== null && node !== undefined) {
      placements.set(node.nodeId, entry)
      if (Number.isFinite(Number(node.backendDOMNodeId)))
        placements.set(`b:${node.backendDOMNodeId}`, entry)
    }
    return entry
  }

  const push = ({ depth, kind, line, backendNodeId }) => {
    if (items.length >= ITEM_CAP) return undefined
    items.push({ depth, kind, line, backendNodeId })
    return items.at(-1)
  }

  const childrenOf = (node) =>
    (node.childIds ?? []).map((id) => byId.get(id)).filter((child) => child !== undefined)

  const refOfNode = ({ node, describe }) =>
    refFor({
      webContents: frameState.webContents,
      frameId,
      loaderId: frame.loaderId,
      backendNodeId: node.backendDOMNodeId,
      describe,
    })

  const emitNode = (node) => {
    if (Number.isFinite(Number(node.backendDOMNodeId))) emitted.add(Number(node.backendDOMNodeId))
  }

  const walk = async ({ node, depth }) => {
    if (node === undefined) return
    if (items.length >= ITEM_CAP) return
    if (consumed.has(node.nodeId)) return
    if (node.ignored === true) {
      const entry = place({ node, childDepth: depth })
      for (const child of childrenOf(node)) await walk({ node: child, depth })
      entry.endIndex = items.length
      return
    }
    const role = roleOf(node)
    const name = cap({ text: textOfNode(node), limit: NAME_LIMIT })
    if (role === 'rootwebarea' || role === 'webarea') {
      const entry = place({ node: null, childDepth: depth })
      for (const child of childrenOf(node)) await walk({ node: child, depth })
      entry.endIndex = items.length
      return
    }
    if (role === 'statictext') {
      const text = squash(node.name?.value).slice(0, TEXT_LIMIT)
      const entry = place({ node, childDepth: depth })
      if (text !== '')
        push({ depth, kind: 'text', line: `text: ${text}`, backendNodeId: node.backendDOMNodeId })
      entry.endIndex = items.length
      return
    }
    if (role === 'heading') {
      const level = Number(propsOf(node).get('level'))
      const mark = `[h${Number.isFinite(level) ? level : 2}]`
      const shown =
        name !== ''
          ? name
          : cap({ text: childrenOf(node).map(textOfNode).join(' '), limit: NAME_LIMIT })
      const controls = controlsIn({ node, childrenOf })
      const [only] = controls
      const onlyName =
        only === undefined ? '' : cap({ text: textOfNode(only), limit: NAME_LIMIT }) || shown
      const merges = controls.length === 1 && onlyName.toLowerCase() === shown.toLowerCase()
      const entry = place({ node, childDepth: merges ? depth : depth + 1 })
      emitNode(node)
      if (merges && only !== undefined) {
        const onlyRole = roleOf(only)
        consumed.add(only.nodeId)
        emitNode(only)
        push({
          depth,
          kind: 'control',
          line: lineOf({
            role: onlyRole,
            name: onlyName,
            ref: refOfNode({
              node: only,
              describe: describeOf({ role: onlyRole, name: onlyName }),
            }),
            states: [...statesOf({ node: only, role: onlyRole }), mark],
          }),
          backendNodeId: only.backendDOMNodeId,
        })
        entry.endIndex = items.length
        return
      }
      push({ depth, kind: 'heading', line: `heading "${shown}" ${mark}` })
      if (controls.length > 0)
        for (const child of childrenOf(node)) await walk({ node: child, depth: depth + 1 })
      entry.endIndex = items.length
      return
    }
    if (role === 'image' || role === 'img') {
      const entry = place({ node, childDepth: depth })
      push({ depth, kind: 'text', line: `img "${name}"`, backendNodeId: node.backendDOMNodeId })
      entry.endIndex = items.length
      return
    }
    if (role === 'iframe') {
      const describe = describeOf({ role: 'iframe', name })
      const ref = refOfNode({ node, describe })
      const entry = place({ node, childDepth: depth + 1 })
      const childFrameId = await frameOwnerOfNode({ frameState, node, sessionId: frame.sessionId })
      const readable =
        childFrameId !== undefined &&
        frameDepth + 1 < MAX_FRAME_DEPTH &&
        frameState.frames.has(childFrameId)
      const states = readable ? [] : ['(not readable: use screenshot and x/y)']
      push({
        depth,
        kind: readable ? 'landmark' : 'control',
        line: lineOf({ role: 'iframe', name, ref, states }),
      })
      emitNode(node)
      if (readable) {
        const child = await axFrameOf({
          frameState,
          frameId: childFrameId,
          frameDepth: frameDepth + 1,
          visited,
          includeScan,
        })
        if (child.missing !== true) {
          for (const item of child.items) items.push({ ...item, depth: item.depth + depth + 1 })
        }
      }
      entry.endIndex = items.length
      return
    }
    if (CONTROL_ROLES.has(role)) {
      const password =
        role === 'textbox' || role === 'searchbox'
          ? await passwordOf({
              frameState,
              sessionId: frame.sessionId,
              backendNodeId: node.backendDOMNodeId,
            })
          : false
      const states = statesOf({ node, role, password })
      const describe = describeOf({ role, name })
      const ref = role === 'option' ? undefined : refOfNode({ node, describe })
      const entry = place({ node, childDepth: depth + 1 })
      push({
        depth,
        kind: 'control',
        line: lineOf({ role, name, ref, states }),
        backendNodeId: node.backendDOMNodeId,
      })
      emitNode(node)
      if (role === 'combobox' || role === 'listbox') {
        const options = collectOptions({ node, limit: optionsLimitOf(node), childrenOf })
        for (const option of options.options) {
          consumed.add(option.nodeId)
          push({
            depth: depth + 1,
            kind: 'control',
            line: optionLineOf({
              node: option,
              name: cap({ text: textOfNode(option), limit: NAME_LIMIT }),
            }),
          })
        }
        if (options.rest > 0 && ref !== undefined)
          push({
            depth: depth + 1,
            kind: 'control',
            line: `(${options.rest} more options: snapshot ref ${ref} to list them all)`,
          })
      }
      entry.endIndex = items.length
      return
    }
    if (role === 'row') {
      const entry = place({ node, childDepth: depth })
      const controls = subtreeHasControl({ node, childrenOf })
      if (controls === false) {
        const cells = []
        const gather = (cell) => {
          const cellRole = roleOf(cell)
          if (
            cellRole === 'cell' ||
            cellRole === 'gridcell' ||
            cellRole === 'columnheader' ||
            cellRole === 'rowheader'
          ) {
            cells.push(
              cap({
                text: textOfNode(cell) || cellNameOf({ cell, childrenOf, textOfNode }),
                limit: 120,
              }),
            )
            return
          }
          for (const child of childrenOf(cell)) gather(child)
        }
        for (const child of childrenOf(node)) gather(child)
        if (cells.length > 0) push({ depth, kind: 'text', line: `row: ${cells.join(' | ')}` })
      } else {
        for (const child of childrenOf(node)) await walk({ node: child, depth })
      }
      entry.endIndex = items.length
      return
    }
    if (LANDMARK_ROLES.has(role)) {
      const describe = describeOf({ role, name })
      const ref = refOfNode({ node, describe })
      const entry = place({ node, childDepth: depth + 1 })
      push({
        depth,
        kind: 'landmark',
        line: lineOf({ role, name, ref, states: statesOf({ node, role }) }),
        backendNodeId: node.backendDOMNodeId,
      })
      emitNode(node)
      for (const child of childrenOf(node)) await walk({ node: child, depth: depth + 1 })
      entry.endIndex = items.length
      return
    }
    const entry = place({ node, childDepth: depth })
    for (const child of childrenOf(node)) await walk({ node: child, depth })
    entry.endIndex = items.length
  }

  const scoped = Number.isFinite(Number(scopedBackendNodeId))
    ? [...byId.values()].find(
        (node) => Number(node.backendDOMNodeId) === Number(scopedBackendNodeId),
      )
    : undefined
  if (scopedBackendNodeId !== undefined && scoped === undefined) return { missing: true }
  if (scoped === undefined) await walk({ node: root, depth: 0 })
  else await walk({ node: scoped, depth: 0 })
  if (scoped === undefined && includeScan !== false)
    await scanIntoItems({ frameState, frameId, items, placements, emitted })
  return { items, placements, emitted, missing: false }
}
