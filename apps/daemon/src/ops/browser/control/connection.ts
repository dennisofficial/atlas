import { chmod, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'

import { z } from 'zod'

import { connectCdp } from './cdp-client'
import type { DownloadSpace } from './download-space'
import { trackDownloads, type RefusedDownload } from './downloads'
import { createCdpPage, type CdpPage } from './page'
import { subscribe } from './page-tracker'

const targetSchema = z.object({
  targetId: z.string(),
  type: z.string(),
  url: z.string(),
  openerId: z.string().optional(),
})
const infoSchema = z.object({ targetInfo: targetSchema })
const createdSchema = z.object({ targetId: z.string() })

const SHARED_WITH_BROWSER = 0o2750

export type Popup = { targetId: string; openerId: string }

export type RefNumbers = {
  firstOf(targetId: string): number | undefined
  issued(args: { targetId: string; nextRef: number }): void
}

const uploadDirIn = async (files: string): Promise<string> => {
  const dir = await mkdtemp(join(files, 'upload-'))
  await chmod(dir, SHARED_WITH_BROWSER)
  return dir
}

export const openConnection = async (args: {
  url: string
  filesDir: string
  timeoutMs: number
  refs: RefNumbers
  space: DownloadSpace
  onDownloadRefused: (refused: RefusedDownload) => void
}) => {
  const client = await connectCdp(args)
  const targets = new Map<string, z.infer<typeof targetSchema>>()
  const pages = new Map<string, CdpPage>()
  const popups = new Set<(popup: Popup) => void>()
  const opened: Popup[] = []

  const forget = (targetId: string): void => {
    pages.get(targetId)?.destroy()
    pages.delete(targetId)
  }

  const destroy = (targetId: string): void => {
    targets.delete(targetId)
    forget(targetId)
  }

  client.listen(({ method, params }) => {
    if (method === 'Target.targetDestroyed') {
      destroy(String(params.targetId))
      return
    }
    if (method !== 'Target.targetCreated' && method !== 'Target.targetInfoChanged') return
    const parsed = infoSchema.safeParse(params)
    if (!parsed.success || parsed.data.targetInfo.type !== 'page') return
    const { targetId, openerId } = parsed.data.targetInfo
    targets.set(targetId, parsed.data.targetInfo)
    if (method !== 'Target.targetCreated' || openerId === undefined) return
    const popup = { targetId, openerId }
    if (popups.size === 0) opened.push(popup)
    for (const handler of [...popups]) handler(popup)
  })

  client.onClose(() => {
    for (const targetId of [...targets.keys()]) destroy(targetId)
  })

  const setUp = async () => {
    const guard = setTimeout(() => client.close(), args.timeoutMs)
    try {
      const tracked = await trackDownloads({
        client,
        dir: args.filesDir,
        space: args.space,
        onRefused: args.onDownloadRefused,
      })
      await client.send({ method: 'Target.setDiscoverTargets', params: { discover: true } })
      return tracked
    } catch (error) {
      client.close()
      throw error
    } finally {
      clearTimeout(guard)
    }
  }

  const downloads = await setUp()

  return {
    isOpen: client.isOpen,
    has: (targetId: string): boolean => targets.has(targetId),
    targetIds: (): string[] => [...targets.keys()],
    page: (targetId: string): CdpPage => {
      const known = pages.get(targetId)
      if (known !== undefined) return known
      const page = createCdpPage({
        client,
        targetId,
        url: () => targets.get(targetId)?.url ?? '',
        downloads: downloads.list,
        uploadDir: () => uploadDirIn(args.filesDir),
        attachTimeoutMs: args.timeoutMs,
        firstRef: args.refs.firstOf(targetId),
        onRefIssued: (nextRef) => args.refs.issued({ targetId, nextRef }),
      })
      pages.set(targetId, page)
      page.ready().catch(() => {
        if (pages.get(targetId) === page) forget(targetId)
      })
      return page
    },
    createTab: async (): Promise<string> => {
      const reply = await client.send({
        method: 'Target.createTarget',
        params: { url: 'about:blank', newWindow: true },
      })
      const { targetId } = createdSchema.parse(reply)
      if (!targets.has(targetId)) {
        targets.set(targetId, { targetId, type: 'page', url: 'about:blank' })
      }
      return targetId
    },
    closeTab: async (targetId: string): Promise<void> => {
      await client.send({ method: 'Target.closeTarget', params: { targetId } })
      destroy(targetId)
    },
    activate: async (targetId: string): Promise<void> => {
      await client.send({ method: 'Target.activateTarget', params: { targetId } })
    },
    onPopup: (handler: (popup: Popup) => void): (() => void) => {
      const stop = subscribe(popups, handler)
      for (const popup of opened.splice(0)) handler(popup)
      return stop
    },
    close: client.close,
  }
}

export type BrowserConnection = Awaited<ReturnType<typeof openConnection>>
