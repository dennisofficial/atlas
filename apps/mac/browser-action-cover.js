import { NAME_LIMIT, cap, roleOf, squash } from './browser-cdp-ax-lines.js'
import { knownRefOf } from './browser-cdp-refs.js'
import { oneLine } from './browser-line.js'

const SURFACE_ROLES = new Set([
  'dialog',
  'alertdialog',
  'listbox',
  'menu',
  'tooltip',
  'banner',
  'navigation',
  'contentinfo',
  'complementary',
])

const DULL_ROLES = new Set([
  '',
  'generic',
  'none',
  'statictext',
  'inlinetextbox',
  'labeltext',
  'rootwebarea',
])

const TAG_LIMIT = 80

const CHAIN_LIMIT = 64

const axChainOf = async ({ frameState, sessionId, backendNodeId }) => {
  const answer = await frameState.cdp.send(
    'Accessibility.getPartialAXTree',
    { backendNodeId, fetchRelatives: true },
    sessionId,
  )
  const nodes = Array.isArray(answer?.nodes) ? answer.nodes : []
  const byId = new Map(nodes.map((node) => [node.nodeId, node]))
  const chain = []
  let current = nodes.find((node) => Number(node.backendDOMNodeId) === Number(backendNodeId))
  while (current !== undefined && chain.length < CHAIN_LIMIT) {
    chain.push(current)
    current = byId.get(current.parentId)
  }
  return chain
}

const nameOf = (node) => oneLine(cap({ text: squash(node.name?.value), limit: NAME_LIMIT }))

const tagOf = async ({ frameState, node }) => {
  const answer = await frameState.cdp.send('DOM.describeNode', {
    backendNodeId: node.backendDOMNodeId,
  })
  const tag = String(answer?.node?.nodeName ?? '').toLowerCase()
  if (tag === '' || tag.startsWith('#')) return ''
  const attributes = answer?.node?.attributes ?? []
  const valueOf = (wanted) => {
    for (let index = 0; index + 1 < attributes.length; index += 2)
      if (attributes[index] === wanted) return squash(attributes[index + 1])
    return ''
  }
  const id = valueOf('id')
  const classes = valueOf('class').split(' ').filter(Boolean).slice(0, 2)
  const head = [id === '' ? tag : `${tag}#${id}`, ...classes].join('.')
  const name = nameOf(node)
  const shown = oneLine(cap({ text: head, limit: TAG_LIMIT }))
  return name === '' ? shown : `${shown} "${name}"`
}

const describedOf = async ({ webContents, frameState, frameId, coverers }) => {
  const loaderId = frameState.frames.get(frameId)?.loaderId
  const shown = coverers.filter((node) => node.ignored !== true)
  const recordOf = (node) =>
    knownRefOf({ webContents, frameId, loaderId, backendNodeId: node.backendDOMNodeId })
  const spokenOf = (node) => {
    const record = recordOf(node)
    const name = nameOf(node)
    const role = roleOf(node)
    const described = name === '' ? role : `${role} "${name}"`
    return record === undefined ? described : `${described} @${record.ref}`
  }
  const surface = shown.findLast((node) => SURFACE_ROLES.has(roleOf(node)))
  if (surface !== undefined) return spokenOf(surface)
  for (const node of shown) {
    const record = recordOf(node)
    if (record !== undefined) return `${oneLine(record.describe)} @${record.ref}`
    if (!DULL_ROLES.has(roleOf(node))) return spokenOf(node)
  }
  const outermost = shown.at(-1)
  return outermost === undefined ? '' : await tagOf({ frameState, node: outermost })
}

const holdersOf = async ({ frameState, record, hitFrameId, owners }) => {
  const anchor = record.frameId === hitFrameId ? record.backendNodeId : owners.at(-1)
  if (anchor === undefined) return new Set()
  const chain = await axChainOf({ frameState, sessionId: undefined, backendNodeId: anchor })
  return new Set(chain.map((node) => Number(node.backendDOMNodeId)))
}

const coverOf = async ({ webContents, frameState, record, hitBackend, hitFrame, owners }) => {
  if (!Number.isFinite(hitBackend)) return ''
  const hitFrameId = hitFrame ?? frameState.mainFrameId
  const chain = await axChainOf({ frameState, sessionId: undefined, backendNodeId: hitBackend })
  const holders = await holdersOf({ frameState, record, hitFrameId, owners })
  const shared = chain.findIndex((node) => holders.has(Number(node.backendDOMNodeId)))
  const coverers = shared === -1 ? chain : chain.slice(0, shared)
  return await describedOf({ webContents, frameState, frameId: hitFrameId, coverers })
}

export const coveredMessageOf = async ({ ref, ...found }) => {
  const plain = `Ref ${ref} is covered by another element`
  try {
    const cover = await coverOf(found)
    return cover === ''
      ? plain
      : `Ref ${ref} is covered by ${cover}. Close or use that element first.`
  } catch {
    return plain
  }
}
