import { BrowserActionError } from './browser-action-page.js'
import { frameStateOf } from './browser-cdp-frames.js'

const tables = new WeakMap()

export const staleRefMessage = (ref) => `Ref ${ref} is no longer on the page. Take a new snapshot.`

const tableOf = (webContents) => {
  const known = tables.get(webContents)
  if (known !== undefined) return known
  const table = { next: 1, byRef: new Map(), byNode: new Map() }
  tables.set(webContents, table)
  return table
}

export const refFor = ({ webContents, frameId, loaderId, backendNodeId, describe }) => {
  if (!Number.isFinite(Number(backendNodeId))) return undefined
  const table = tableOf(webContents)
  const key = `${frameId}:${backendNodeId}`
  const known = table.byNode.get(key)
  if (known !== undefined) {
    const record = table.byRef.get(known)
    if (record !== undefined && record.loaderId === loaderId) {
      record.describe = describe
      return known
    }
  }
  const ref = `e${table.next}`
  table.next += 1
  table.byNode.set(key, ref)
  table.byRef.set(ref, {
    ref,
    frameId,
    loaderId,
    backendNodeId: Number(backendNodeId),
    describe,
  })
  return ref
}

export const refRecordOf = ({ webContents, ref }) => tableOf(webContents).byRef.get(ref)

export const knownRefOf = ({ webContents, frameId, loaderId, backendNodeId }) => {
  const table = tableOf(webContents)
  const record = table.byRef.get(table.byNode.get(`${frameId}:${backendNodeId}`))
  return record?.loaderId === loaderId ? record : undefined
}

export const refTargetOf = async ({ webContents, ref }) => {
  const record = refRecordOf({ webContents, ref })
  if (record === undefined) throw new BrowserActionError(staleRefMessage(ref))
  const frameState = await frameStateOf({ webContents })
  const frame = frameState.frames.get(record.frameId)
  if (frame === undefined || frame.loaderId !== record.loaderId)
    throw new BrowserActionError(staleRefMessage(ref))
  return { record, frameState, sessionId: frame.sessionId }
}

export const resolveObjectOf = async ({ frameState, record, sessionId }) => {
  try {
    const answer = await frameState.cdp.send(
      'DOM.resolveNode',
      { backendNodeId: record.backendNodeId },
      sessionId,
    )
    const objectId = answer?.object?.objectId
    if (typeof objectId !== 'string' || objectId === '')
      throw new BrowserActionError(staleRefMessage(record.ref))
    return objectId
  } catch (error) {
    if (error instanceof BrowserActionError) throw error
    throw new BrowserActionError(staleRefMessage(record.ref))
  }
}

export const callOnRef = async ({ frameState, objectId, declaration, args = [], sessionId }) => {
  const answer = await frameState.cdp.send(
    'Runtime.callFunctionOn',
    {
      objectId,
      functionDeclaration: declaration.toString(),
      arguments: args.map((value) => ({ value })),
      returnByValue: true,
      awaitPromise: true,
    },
    sessionId,
  )
  const details = answer?.exceptionDetails
  if (details !== undefined && details !== null) {
    const text = details?.exception?.description ?? details?.text ?? 'The page refused the change'
    throw new BrowserActionError(String(text).split('\n')[0])
  }
  return answer?.result?.value
}

export const callOnRefWithNode = async ({
  frameState,
  objectId,
  otherObjectId,
  declaration,
  sessionId,
}) => {
  const answer = await frameState.cdp.send(
    'Runtime.callFunctionOn',
    {
      objectId,
      functionDeclaration: declaration.toString(),
      arguments: [{ objectId: otherObjectId }],
      returnByValue: true,
    },
    sessionId,
  )
  return answer?.result?.value
}

export const resetRefs = (webContents) => {
  tables.delete(webContents)
}
