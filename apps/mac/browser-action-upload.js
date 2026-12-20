import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { clickAt } from './browser-action-click.js'
import { BrowserActionError, delay } from './browser-action-page.js'
import { refPointOf } from './browser-action-refs.js'
import { sendCdp, subscribeCdp } from './browser-cdp.js'
import { refTargetOf } from './browser-cdp-refs.js'

const CHOOSER_MS = 5000

const KEEP_MS = 60_000

const nameOf = ({ file, index }) => {
  const name = typeof file?.name === 'string' ? file.name.replace(/[^\w.-]/g, '_') : ''
  return name === '' || name === '.' || name === '..' ? `file-${index + 1}` : name
}

const writeFilesOf = async ({ files }) => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-upload-'))
  const written = []
  for (const [index, file] of files.entries()) {
    const name = nameOf({ file, index })
    const path = join(dir, name)
    await writeFile(path, Buffer.from(String(file?.base64 ?? ''), 'base64'))
    written.push({ name, path })
  }
  return { dir, written }
}

const scheduleRemoval = ({ dir, webContents }) => {
  const remove = () => rm(dir, { recursive: true, force: true }).catch(() => undefined)
  const timer = setTimeout(remove, KEEP_MS)
  timer.unref?.()
  webContents.once?.('destroyed', () => {
    clearTimeout(timer)
    remove()
  })
}

const attributesOf = (node) => {
  const attributes = Array.isArray(node?.attributes) ? node.attributes : []
  const pairs = []
  for (let index = 0; index + 1 < attributes.length; index += 2)
    pairs.push([attributes[index], attributes[index + 1]])
  return pairs
}

const isFileInputOf = (node) => {
  if (String(node?.nodeName ?? '').toUpperCase() !== 'INPUT') return false
  return attributesOf(node).some(
    ([name, value]) => name === 'type' && String(value).toLowerCase() === 'file',
  )
}

const setFilesOf = ({ webContents, sessionId, backendNodeId, paths }) =>
  sendCdp({
    webContents,
    method: 'DOM.setFileInputFiles',
    params: { files: paths, backendNodeId },
    sessionId,
  })

const chooserFilesOf = async ({ webContents, sessionId, paths, signal, click }) => {
  let assigned = false
  const unsubscribe = await subscribeCdp({
    webContents,
    handler: (event) => {
      if (event.method !== 'Page.fileChooserOpened') return
      const backendNodeId = Number(event.params?.backendNodeId)
      if (!Number.isFinite(backendNodeId)) return
      assigned = true
      setFilesOf({ webContents, sessionId: event.sessionId, backendNodeId, paths }).catch(
        () => undefined,
      )
    },
  })
  try {
    await sendCdp({
      webContents,
      method: 'Page.setInterceptFileChooserDialog',
      params: { enabled: true },
      sessionId,
    })
    await click()
    const deadline = Date.now() + CHOOSER_MS
    while (!assigned && Date.now() < deadline) await delay(50, signal)
  } finally {
    sendCdp({
      webContents,
      method: 'Page.setInterceptFileChooserDialog',
      params: { enabled: false },
      sessionId,
    }).catch(() => undefined)
    unsubscribe()
  }
  if (!assigned) throw new BrowserActionError('That element did not open a file chooser')
}

export const uploadAction = async ({ webContents, input, files, signal, onPointer, animate }) => {
  const ref = input?.ref
  if (typeof ref !== 'string' || ref === '')
    throw new BrowserActionError('Supply the file input ref from the snapshot')
  if (!Array.isArray(files) || files.length === 0)
    throw new BrowserActionError('No files were sent to upload')
  const target = await refTargetOf({ webContents, ref })
  const node = await target.frameState.cdp.send(
    'DOM.describeNode',
    { backendNodeId: target.record.backendNodeId, depth: 0 },
    target.sessionId,
  )
  const { dir, written } = await writeFilesOf({ files })
  const paths = written.map((file) => file.path)
  scheduleRemoval({ dir, webContents })
  if (isFileInputOf(node?.node)) {
    await setFilesOf({
      webContents,
      sessionId: target.sessionId,
      backendNodeId: target.record.backendNodeId,
      paths,
    })
  } else {
    const point = await refPointOf({ webContents, ref, signal })
    await chooserFilesOf({
      webContents,
      sessionId: target.sessionId,
      paths,
      signal,
      click: () =>
        clickAt({
          webContents,
          input: { x: point.x, y: point.y, input: point.input },
          signal,
          onPointer,
          animate,
        }),
    })
  }
  const names = written.map((file) => file.name).join(', ')
  return { message: `Uploaded ${names} to ${ref}.` }
}
