import type {
  BrowserPage,
  BrowserPageDownload,
  BrowserPageMouseEvent,
} from '@dltech/atlas-browser-engine'
import { z } from 'zod'

import type { CdpClient } from './cdp-client'
import { engineSessionOf } from './page-engine'
import { subscribe, trackPage, type PageTracker } from './page-tracker'

const navigatedSchema = z.object({
  errorText: z.string().optional(),
  loaderId: z.string().optional(),
})
const evaluatedSchema = z.object({
  result: z.object({ value: z.unknown().optional() }),
  exceptionDetails: z.unknown().optional(),
})
const historySchema = z.object({
  currentIndex: z.number(),
  entries: z.array(z.object({ id: z.number(), url: z.string() })),
})
const screenshotSchema = z.object({ data: z.string() })

const ABORTED = 'net::ERR_ABORTED'
const LOST_CONTEXT = 'Cannot find context'
const BLANK = 'about:blank'

const MOUSE_TYPES = {
  mouseMove: 'mouseMoved',
  mouseDown: 'mousePressed',
  mouseUp: 'mouseReleased',
  mouseWheel: 'mouseWheel',
} as const

const BACKSPACE = { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 }
const NEXT_FRAMES =
  'new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))'

export type CdpPage = BrowserPage & {
  ready(): Promise<void>
  navigate(url: string): Promise<string | undefined>
  destroy(): void
}

const mouseParamsOf = ({ type, ...event }: BrowserPageMouseEvent): Record<string, unknown> => ({
  ...event,
  type: MOUSE_TYPES[type],
  ...(type === 'mouseWheel' ? { deltaX: event.deltaX ?? 0, deltaY: event.deltaY ?? 0 } : {}),
})

const evaluateIn = async (args: { tracker: PageTracker; code: string }): Promise<unknown> => {
  const { tracker, code } = args
  const run = async () =>
    tracker.send('Runtime.evaluate', {
      expression: code,
      contextId: await tracker.world(),
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    })
  const reply = await run().catch((error: unknown) => {
    if (!(error instanceof Error) || !error.message.includes(LOST_CONTEXT)) throw error
    tracker.forgetWorld()
    return run()
  })
  const { result, exceptionDetails } = evaluatedSchema.parse(reply)
  if (exceptionDetails !== undefined) throw new Error('the page script failed')
  return result.value
}

const moveInHistory = async (args: { tracker: PageTracker; step: number }): Promise<boolean> => {
  const reply = await args.tracker.send('Page.getNavigationHistory')
  const { currentIndex, entries } = historySchema.parse(reply)
  const entry = entries[currentIndex + args.step]
  if (entry === undefined || entry.url === BLANK) return false
  await args.tracker.send('Page.navigateToHistoryEntry', { entryId: entry.id })
  return true
}

export const createCdpPage = (args: {
  client: CdpClient
  targetId: string
  url: () => string
  downloads: () => readonly BrowserPageDownload[]
  uploadDir: () => Promise<string>
  attachTimeoutMs: number
  firstRef: number | undefined
  onRefIssued: (nextRef: number) => void
}): CdpPage => {
  const tracker = trackPage(args)
  const engine = engineSessionOf(args)
  const destroys = new Set<() => void>()
  let destroyed = false

  const ignore = (method: string): void => {
    tracker.send(method).catch(() => undefined)
  }

  const navigate = async (url: string): Promise<string | undefined> => {
    const reply = await tracker.send('Page.navigate', { url })
    const { errorText, loaderId } = navigatedSchema.parse(reply)
    if (loaderId !== undefined) tracker.moved(url)
    return errorText === ABORTED ? undefined : errorText
  }

  return {
    ready: tracker.ready,
    navigate,
    destroy: () => {
      if (destroyed) return
      destroyed = true
      for (const handler of [...destroys]) handler()
      destroys.clear()
      engine.dispose()
      tracker.dispose()
    },
    url: tracker.url,
    isDestroyed: () => destroyed,
    onDestroyed: (handler) => {
      subscribe(destroys, handler)
    },
    attach: engine.attach,
    send: engine.send,
    onMessage: engine.onMessage,
    onDetach: engine.onDetach,
    evaluate: (code) => evaluateIn({ tracker, code }),
    sendMouse: async (event) => {
      await engine.send({ method: 'Input.dispatchMouseEvent', params: mouseParamsOf(event) })
      if (event.type === 'mouseWheel') await evaluateIn({ tracker, code: NEXT_FRAMES })
    },
    deleteSelection: async () => {
      for (const type of ['keyDown', 'keyUp']) {
        await engine.send({ method: 'Input.dispatchKeyEvent', params: { ...BACKSPACE, type } })
      }
    },
    capture: async ({ quality }) => {
      const reply = await tracker.send('Page.captureScreenshot', { format: 'jpeg', quality })
      return Buffer.from(screenshotSchema.parse(reply).data, 'base64')
    },
    load: async (url) => {
      const errorText = await navigate(url)
      if (errorText !== undefined) throw new Error(errorText)
      if (!tracker.isLoading()) return
      await new Promise<void>((resolve) => {
        const stop = tracker.onLoadStop(() => {
          stop()
          resolve()
        })
      })
    },
    stop: () => ignore('Page.stopLoading'),
    reload: () => ignore('Page.reload'),
    goBack: () => moveInHistory({ tracker, step: -1 }),
    goForward: () => moveInHistory({ tracker, step: 1 }),
    isLoading: tracker.isLoading,
    onNavigationStart: tracker.onNavigationStart,
    onLoadStop: tracker.onLoadStop,
    downloads: args.downloads,
    uploadDir: args.uploadDir,
    firstRef: args.firstRef,
    onRefIssued: args.onRefIssued,
  }
}
