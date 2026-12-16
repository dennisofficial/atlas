import type { PaneCommand } from './pane-command'
import { paneEventsSupported } from './pane-bridge'

export const PANE_PATH = '/desktop/pane'

const PROBE_TIMEOUT_MS = 2000

type PaneRequest = PaneCommand & { id?: string }

type PaneBridge = {
  paneInputRegions?: boolean
  sendPaneCommand?: (request: PaneRequest) => Promise<unknown>
  onPaneEvent?: (listener: (event: unknown) => void) => void
}

const hostOf = (): object => (typeof window === 'undefined' ? globalThis : window)

export function paneBridge(): PaneBridge | null {
  const bridge: unknown = Reflect.get(hostOf(), 'atlasDesktop')
  return typeof bridge === 'object' && bridge !== null ? (bridge as PaneBridge) : null
}

export const paneNativeEvents = (): boolean => paneEventsSupported(hostOf())

const bridgeSend = (): NonNullable<PaneBridge['sendPaneCommand']> | null => {
  const bridge = paneBridge()
  const send = bridge?.sendPaneCommand
  return typeof send === 'function' ? send : null
}

async function post(command: PaneRequest, signal?: AbortSignal): Promise<Response | null> {
  try {
    return await fetch(PANE_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(command),
      ...(signal === undefined ? {} : { signal }),
    })
  } catch {
    return null
  }
}

async function accepted(response: Response | null): Promise<boolean> {
  if (response === null || !response.ok) return false
  const body: unknown = await response.json().catch(() => null)
  const reply = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  return reply.ok === true
}

let tail: Promise<unknown> = Promise.resolve()

function enqueue(run: () => Promise<boolean>): Promise<boolean> {
  const sent = tail.then(run)
  tail = sent.catch(() => false)
  return sent
}

const deliverHttp = async (request: PaneRequest): Promise<boolean> => accepted(await post(request))

const deliver = async (request: PaneRequest): Promise<boolean> => {
  const send = bridgeSend()
  if (send === null) return deliverHttp(request)
  try {
    return (await send.call(paneBridge(), request)) === true
  } catch {
    return deliverHttp(request)
  }
}

export function sendPaneCommand(args: { id: string; command: PaneCommand }): Promise<boolean> {
  return enqueue(() => deliver({ ...args.command, id: args.id }))
}

let availability: Promise<boolean> | null = null

export function paneAvailable(): Promise<boolean> {
  if (bridgeSend() !== null) return Promise.resolve(true)
  availability ??= enqueue(async () =>
    accepted(await post({ kind: 'hide' }, AbortSignal.timeout(PROBE_TIMEOUT_MS))),
  )
  return availability
}

export function resetPaneAvailability(): void {
  availability = null
}
