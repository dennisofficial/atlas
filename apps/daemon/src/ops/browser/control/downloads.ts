import { existsSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import { basename, join } from 'node:path'

import type { BrowserPageDownload } from '@dltech/atlas-browser-engine'
import { z } from 'zod'

import type { CdpClient } from './cdp-client'

const startedSchema = z.object({ guid: z.string(), suggestedFilename: z.string() })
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

export const trackDownloads = async (args: { client: CdpClient; dir: string }) => {
  const { client, dir } = args
  const records = new Map<string, BrowserPageDownload>()
  const targets = new Map<string, string>()

  const keep = (record: BrowserPageDownload): void => {
    records.set(record.id, record)
    const oldest = records.keys().next().value
    if (records.size <= KEPT || oldest === undefined) return
    records.delete(oldest)
    targets.delete(oldest)
  }

  const targetFor = (args: { guid: string; name: string }): string => {
    const plain = join(dir, args.name)
    const taken = existsSync(plain) || [...targets.values()].includes(plain)
    return taken ? join(dir, `${args.guid.slice(0, 8)}-${args.name}`) : plain
  }

  const finish = async (record: BrowserPageDownload): Promise<void> => {
    const path = targets.get(record.id)
    if (path === undefined) throw new Error('the download has no target')
    await rename(join(dir, record.id), path)
    keep({ ...record, state: 'completed' })
  }

  client.listen(({ method, params }) => {
    if (method === 'Browser.downloadWillBegin') {
      const started = startedSchema.safeParse(params)
      if (!started.success) return
      const { guid, suggestedFilename } = started.data
      const name = safeNameOf(suggestedFilename)
      const path = targetFor({ guid, name })
      targets.set(guid, path)
      keep({ id: guid, name: `${name} to ${path}`, state: 'progressing', received: 0, total: 0 })
      return
    }
    if (method !== 'Browser.downloadProgress') return
    const progress = progressSchema.safeParse(params)
    const record = progress.success ? records.get(progress.data.guid) : undefined
    if (!progress.success || record === undefined) return
    const { state, receivedBytes, totalBytes } = progress.data
    const next = { ...record, received: receivedBytes, total: totalBytes }
    if (state === 'completed') {
      finish(next).catch(() => keep({ ...next, state: 'interrupted' }))
      return
    }
    keep({ ...next, state: state === 'canceled' ? 'cancelled' : 'progressing' })
  })

  await client.send({
    method: 'Browser.setDownloadBehavior',
    params: { behavior: 'allowAndName', downloadPath: dir, eventsEnabled: true },
  })

  return { list: (): BrowserPageDownload[] => [...records.values()] }
}
