import { existsSync } from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'

import type { BrowserPageDownload } from '@dltech/atlas-browser-engine'
import { z } from 'zod'

import type { CdpClient } from './cdp-client'
import { refusalLine, type DownloadSpace } from './download-space'

const startedSchema = z.object({
  guid: z.string(),
  suggestedFilename: z.string(),
  frameId: z.string().optional(),
})
const progressSchema = z.object({
  guid: z.string(),
  totalBytes: z.number(),
  receivedBytes: z.number(),
  state: z.enum(['inProgress', 'completed', 'canceled']),
})

const NAME_LIMIT = 120
const KEPT = 50

const safeNameOf = (suggested: string): string => {
  const name = basename(suggested.replaceAll('\\', '/'))
    .replaceAll(/[\u0000-\u001f]/g, '')
    .replace(/^\.+/, '')
  return name === '' ? 'download' : name.slice(-NAME_LIMIT)
}

export type RefusedDownload = { frameId: string | undefined; line: string }

type Detail = { name: string; path: string; frameId: string | undefined }

export const trackDownloads = async (args: {
  client: CdpClient
  dir: string
  space: DownloadSpace
  onRefused: (refused: RefusedDownload) => void
}) => {
  const { client, dir, space } = args
  const records = new Map<string, BrowserPageDownload>()
  const details = new Map<string, Detail>()
  const refused = new Set<string>()

  const discard = async (guid: string): Promise<void> => {
    const names = [guid, `${guid}.crdownload`]
    await Promise.all(names.map((name) => rm(join(dir, name), { force: true }))).catch(
      (error: unknown) => console.error(`a partial download was not removed: ${String(error)}`),
    )
  }

  const keep = (record: BrowserPageDownload): void => {
    records.set(record.id, record)
    const oldest = records.keys().next().value
    if (records.size <= KEPT || oldest === undefined) return
    records.delete(oldest)
    details.delete(oldest)
  }

  const stillToWrite = (upTo: string): number => {
    let bytes = 0
    for (const record of records.values()) {
      if (record.state !== 'progressing') continue
      bytes += Math.max(0, record.total - record.received)
      if (record.id === upTo) break
    }
    return bytes
  }

  const refuseWhenTooBig = (record: BrowserPageDownload): boolean => {
    const freeBytes = space.freeBytes()
    const detail = details.get(record.id)
    if (freeBytes === undefined || detail === undefined) return false
    if (freeBytes - stillToWrite(record.id) >= space.reserveBytes) return false
    refused.add(record.id)
    records.delete(record.id)
    details.delete(record.id)
    const line = refusalLine({
      name: detail.name,
      totalBytes: record.total,
      freeBytes,
      reserveBytes: space.reserveBytes,
    })
    args.onRefused({ frameId: detail.frameId, line })
    void client
      .send({ method: 'Browser.cancelDownload', params: { guid: record.id } })
      .catch(() => undefined)
      .then(() => discard(record.id))
    return true
  }

  const targetFor = (args: { guid: string; name: string }): string => {
    const plain = join(dir, args.name)
    const taken = existsSync(plain) || [...details.values()].some(({ path }) => path === plain)
    return taken ? join(dir, `${args.guid.slice(0, 8)}-${args.name}`) : plain
  }

  const finish = async (record: BrowserPageDownload): Promise<void> => {
    const path = details.get(record.id)?.path
    if (path === undefined) throw new Error('the download has no target')
    await rename(join(dir, record.id), path)
    keep({ ...record, state: 'completed' })
  }

  client.listen(({ method, params }) => {
    if (method === 'Browser.downloadWillBegin') {
      const started = startedSchema.safeParse(params)
      if (!started.success) return
      const { guid, suggestedFilename, frameId } = started.data
      const name = safeNameOf(suggestedFilename)
      const path = targetFor({ guid, name })
      details.set(guid, { name, path, frameId })
      keep({ id: guid, name: `${name} to ${path}`, state: 'progressing', received: 0, total: 0 })
      return
    }
    if (method !== 'Browser.downloadProgress') return
    const progress = progressSchema.safeParse(params)
    if (!progress.success) return
    const { guid, state, receivedBytes, totalBytes } = progress.data
    if (refused.has(guid)) {
      if (state === 'inProgress') return
      refused.delete(guid)
      void discard(guid)
      return
    }
    const record = records.get(guid)
    if (record === undefined) return
    const next = { ...record, received: receivedBytes, total: totalBytes }
    if (state === 'canceled') {
      keep({ ...next, state: 'cancelled' })
      void discard(guid)
      return
    }
    keep(next)
    if (refuseWhenTooBig(next) || state !== 'completed') return
    finish(next).catch(() => {
      keep({ ...next, state: 'interrupted' })
      void discard(guid)
    })
  })

  await client.send({
    method: 'Browser.setDownloadBehavior',
    params: { behavior: 'allowAndName', downloadPath: dir, eventsEnabled: true },
  })

  return { list: (): BrowserPageDownload[] => [...records.values()] }
}
