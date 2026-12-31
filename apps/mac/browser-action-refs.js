import { BrowserActionError } from './browser-action-page.js'
import {
  atlasChoose,
  atlasFocus,
  atlasOverlaps,
  atlasRead,
  atlasScroll,
} from './browser-action-refs-fns.js'
import { callOnRef, callOnRefWithNode, refTargetOf, resolveObjectOf } from './browser-cdp-refs.js'
import {
  frameOffsetOf,
  frameOwnerBackendOf,
  frameStateOf,
  frameViewportOf,
  mainScrollOf,
  quadRectOf,
} from './browser-cdp-frames.js'
import { viewportOf } from './browser-action-world.js'
import { inputSessionOf } from './browser-cdp-input.js'
import { coveredMessageOf } from './browser-action-cover.js'

export const VALUE_LIMIT = 40

const sendOf = (frameState) => (method, params, sessionId) =>
  frameState.cdp.send(method, params, sessionId)

const insideOf = ({ rect, size }) =>
  rect.x >= 0 &&
  rect.y >= 0 &&
  rect.x + rect.width <= size.width &&
  rect.y + rect.height <= size.height

const clipOf = ({ rect, size }) => {
  const left = Math.max(0, rect.x)
  const top = Math.max(0, rect.y)
  const right = Math.min(size.width, rect.x + rect.width)
  const bottom = Math.min(size.height, rect.y + rect.height)
  if (right - left < 1 || bottom - top < 1) return undefined
  return { x: (left + right) / 2, y: (top + bottom) / 2 }
}

const localCentreOf = async ({ frameState, record, sessionId, frameId, keepScroll, ref }) => {
  const send = sendOf(frameState)
  const measured = async () => {
    const quads = await send(
      'DOM.getContentQuads',
      { backendNodeId: record.backendNodeId },
      sessionId,
    )
    return quadRectOf(quads?.quads)
  }
  let rect = keepScroll === true ? await measured() : undefined
  const size = await frameViewportOf({ frameState, frameId })
  if (rect === undefined || size === undefined || !insideOf({ rect, size })) {
    try {
      await send('DOM.scrollIntoViewIfNeeded', { backendNodeId: record.backendNodeId }, sessionId)
    } catch {
      throw new BrowserActionError(`Ref ${ref} has no visible area`)
    }
    rect = await measured()
  }
  if (rect === undefined || rect.width < 1 || rect.height < 1)
    throw new BrowserActionError(`Ref ${ref} has no visible area`)
  const viewport = size ?? { width: rect.x + rect.width, height: rect.y + rect.height }
  const centre = clipOf({ rect, size: viewport })
  if (centre === undefined) throw new BrowserActionError(`Ref ${ref} has no visible area`)
  return centre
}

const ancestorOwnerBackendsOf = async ({ frameState, frameId }) => {
  const owners = []
  let current = frameState.frames.get(frameId)
  for (
    let step = 0;
    step < 32 && current !== undefined && current.parentId !== undefined;
    step += 1
  ) {
    const owner = await frameOwnerBackendOf({ frameState, frameId: current.frameId })
    if (owner !== undefined) owners.push(owner)
    current = frameState.frames.get(current.parentId)
  }
  return owners
}

const coveredOf = ({ hitBackend, hitFrame, record }) =>
  hitBackend !== record.backendNodeId && hitFrame !== undefined && hitFrame !== record.frameId

const hitIsInsideOf = async ({ frameState, record, sessionId, hitBackend }) => {
  try {
    const targetObject = await resolveObjectOf({ frameState, record, sessionId })
    const hit = await frameState.cdp.send(
      'DOM.resolveNode',
      { backendNodeId: hitBackend },
      sessionId,
    )
    const hitObject = hit?.object?.objectId
    if (typeof hitObject !== 'string') return hitBackend === record.backendNodeId
    return (
      (await callOnRefWithNode({
        frameState,
        objectId: targetObject,
        otherObjectId: hitObject,
        declaration: atlasOverlaps,
        sessionId,
      })) === true
    )
  } catch {
    return hitBackend === record.backendNodeId
  }
}

export const refPointOf = async ({ webContents, ref, signal, keepScroll = false }) => {
  const target = await refTargetOf({ webContents, ref })
  const { record, frameState, sessionId } = target
  const local = await localCentreOf({
    frameState,
    record,
    sessionId,
    frameId: record.frameId,
    keepScroll,
    ref,
  })
  const offset = await frameOffsetOf({ frameState, frameId: record.frameId })
  const x = local.x + offset.x
  const y = local.y + offset.y
  const viewport =
    (await frameViewportOf({ frameState, frameId: frameState.mainFrameId })) ??
    (await viewportOf({ webContents, signal }))
  if (x < 0 || y < 0 || x >= viewport.width || y >= viewport.height)
    throw new BrowserActionError(`Ref ${ref} has no visible area`)
  const scroll = await mainScrollOf({ frameState })
  const hit = await sendOf(frameState)(
    'DOM.getNodeForLocation',
    { x: Math.round(x + scroll.x), y: Math.round(y + scroll.y) },
    undefined,
  )
  const hitBackend = Number(hit?.backendNodeId)
  const hitFrame = typeof hit?.frameId === 'string' ? hit.frameId : undefined
  let accepted = hitBackend === record.backendNodeId
  if (!accepted && coveredOf({ hitBackend, hitFrame, record }) === false) {
    accepted = await hitIsInsideOf({ frameState, record, sessionId, hitBackend })
  }
  if (!accepted) {
    const owners = await ancestorOwnerBackendsOf({ frameState, frameId: record.frameId })
    accepted = owners.includes(hitBackend)
    if (!accepted)
      throw new BrowserActionError(
        await coveredMessageOf({
          webContents,
          frameState,
          record,
          ref,
          hitBackend,
          hitFrame,
          owners,
        }),
      )
  }
  const inputSession = inputSessionOf({ frameState, frameId: record.frameId })
  return {
    x: Math.round(x),
    y: Math.round(y),
    describe:
      typeof record.describe === 'string' && record.describe !== '' ? record.describe : 'element',
    input:
      inputSession === undefined ? undefined : { sessionId: inputSession, x: local.x, y: local.y },
  }
}

export const focusRef = async ({ webContents, ref, signal, select }) => {
  const { record, frameState, sessionId } = await refTargetOf({ webContents, ref })
  const objectId = await resolveObjectOf({ frameState, record, sessionId })
  const outcome = await callOnRef({
    frameState,
    objectId,
    declaration: atlasFocus,
    args: [select === true],
    sessionId,
  })
  if (outcome?.focused !== true) throw new BrowserActionError(`Ref ${ref} cannot take focus`)
  const input = inputSessionOf({ frameState, frameId: record.frameId })
  return {
    password: outcome.password === true,
    select: select === true,
    input: input === undefined ? undefined : { sessionId: input },
  }
}

export const refValueOf = async ({ webContents, ref, signal, limit = VALUE_LIMIT }) => {
  const { record, frameState, sessionId } = await refTargetOf({ webContents, ref })
  const objectId = await resolveObjectOf({ frameState, record, sessionId })
  const outcome = await callOnRef({
    frameState,
    objectId,
    declaration: atlasRead,
    args: [limit],
    sessionId,
  })
  return {
    value: typeof outcome?.value === 'string' ? outcome.value : '',
    length: Number(outcome?.length) || 0,
    password: outcome?.password === true,
  }
}

export const selectRefOption = async ({ webContents, ref, text, signal }) => {
  const { record, frameState, sessionId } = await refTargetOf({ webContents, ref })
  const objectId = await resolveObjectOf({ frameState, record, sessionId })
  const outcome = await callOnRef({
    frameState,
    objectId,
    declaration: atlasChoose,
    args: [ref, typeof text === 'string' ? text : ''],
    sessionId,
  })
  if (outcome?.notSelect === true)
    throw new BrowserActionError(
      `Ref ${ref} is not a native select. Click it to open its list, then snapshot to find the option.`,
    )
  if (typeof outcome?.error === 'string') {
    const head =
      outcome.error === 'several'
        ? `"${text}" matches several options in ${ref}`
        : `Ref ${ref} has no option "${text}"`
    throw new BrowserActionError(`${head}. Pick one by its label: ${outcome.names}.`)
  }
  return { label: typeof outcome?.label === 'string' ? outcome.label : text }
}

export const scrollRefIntoView = async ({ webContents, ref, signal }) => {
  const { record, frameState, sessionId } = await refTargetOf({ webContents, ref })
  const objectId = await resolveObjectOf({ frameState, record, sessionId })
  const outcome = await callOnRef({
    frameState,
    objectId,
    declaration: atlasScroll,
    args: [],
    sessionId,
  })
  return { x: Number(outcome?.x) || 0, y: Number(outcome?.y) || 0 }
}

export const frameStateFor = (webContents) => frameStateOf({ webContents })
