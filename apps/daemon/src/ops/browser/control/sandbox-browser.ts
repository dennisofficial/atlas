import { join } from 'node:path'

import {
  attachPage,
  createBatchRun,
  inputProblemOf,
  outboundOf,
  SIGN_IN_ACTIONS,
  withPopupNote,
  type BrowserBatchStepResult,
} from '@dltech/atlas-browser-engine'
import type { BrowserActed } from '@dltech/atlas-protocol'
import type { BrowserFile, BrowserInput } from '@dltech/atlas-protocol/mac-link'

import { layoutOf } from '../account'
import type { PodBrowser } from '../pod-browser'
import { withoutDebuggerUrls } from '../scrub'
import { openConnection, type BrowserConnection, type Popup } from './connection'
import { openTab } from './open-tab'
import { failureOf, findTab, runOnTab, tabListOf, type SandboxCall } from './run-action'
import { SandboxTabs } from './tabs'

type Request = {
  sessionId: string
  input: BrowserInput
  files?: readonly BrowserFile[] | undefined
  signal: AbortSignal
}

const CANCELLED = 'The browser action was cancelled'
const TABS_FILE = 'tabs.json'

export class SandboxBrowser {
  private readonly tabs: SandboxTabs
  private readonly filesDir: string
  private readonly queues = new Map<string, Promise<unknown>>()
  private readonly calls = new Map<string, SandboxCall>()
  private connection: BrowserConnection | undefined
  private connecting: Promise<BrowserConnection> | undefined

  constructor(private readonly args: { pod: PodBrowser; dir: string; connectTimeoutMs: number }) {
    this.tabs = new SandboxTabs(join(args.dir, TABS_FILE))
    this.filesDir = layoutOf(args.dir).files
  }

  async act(request: Request): Promise<BrowserActed> {
    const { sessionId, input } = request
    const problem = inputProblemOf(input)
    if (problem !== undefined) return failureOf(problem)
    if (SIGN_IN_ACTIONS.has(input.action)) {
      return failureOf('Sign-ins can only be copied on the Mac')
    }
    try {
      if (input.action === 'tabs') {
        const connection = await this.live()
        return tabListOf({ connection, tabs: this.tabs, sessionId })
      }
      return await this.inTurn({ sessionId, work: () => this.perform(request) })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      return failureOf(
        request.signal.aborted ? CANCELLED : withoutDebuggerUrls(`The sandbox browser: ${reason}`),
      )
    }
  }

  async close(): Promise<void> {
    this.connection?.close()
    this.connection = undefined
    await this.tabs.flush()
  }

  private inTurn<T>(args: { sessionId: string; work: () => Promise<T> }): Promise<T> {
    const previous = this.queues.get(args.sessionId) ?? Promise.resolve()
    const result = previous.then(args.work)
    const settled = result.catch(() => undefined)
    this.queues.set(args.sessionId, settled)
    void settled.then(() => {
      if (this.queues.get(args.sessionId) === settled) this.queues.delete(args.sessionId)
    })
    return result
  }

  private async perform(request: Request): Promise<BrowserActed> {
    const { sessionId, signal } = request
    if (signal.aborted) return failureOf(CANCELLED)
    const controller = new AbortController()
    const call: SandboxCall = {
      controller,
      signal: AbortSignal.any([signal, controller.signal]),
      popups: [],
    }
    this.calls.set(sessionId, call)
    try {
      const result = await this.dispatch({ ...request, call })
      return withPopupNote(outboundOf(result), call.popups)
    } finally {
      this.calls.delete(sessionId)
    }
  }

  private async dispatch(
    request: Request & { call: SandboxCall },
  ): Promise<BrowserBatchStepResult> {
    const { sessionId, input, files, call } = request
    if (input.action === 'open') {
      const { connection, fresh } = await this.started()
      if (call.signal.aborted) return failureOf(CANCELLED)
      const url = String(input.url)
      return openTab({ connection, fresh, tabs: this.tabs, sessionId, url, call })
    }
    const scope = { connection: await this.live(), tabs: this.tabs, sessionId }
    if (input.action !== 'batch') return runOnTab({ scope, input: { ...input }, call, files })
    const found = await findTab({ ...scope, tabId: String(input.tabId) })
    if (found.failure !== undefined) return found.failure
    const run = createBatchRun({
      runStep: (step) =>
        runOnTab({
          scope,
          input: { ...step.input, action: String(step.input.action) },
          call,
          budgetMs: step.budgetMs,
        }),
    })
    return run({ request: {}, input: { ...input }, call })
  }

  private async live(): Promise<BrowserConnection | undefined> {
    if (this.connection?.isOpen() === true) return this.connection
    const url = await this.args.pod.running()
    return url === undefined ? undefined : this.connect(url)
  }

  private async started(): Promise<{ connection: BrowserConnection; fresh: boolean }> {
    const live = await this.live()
    if (live !== undefined) return { connection: live, fresh: false }
    const { cdpUrl, reused } = await this.args.pod.ensure()
    return { connection: await this.connect(cdpUrl), fresh: !reused }
  }

  private connect(url: string): Promise<BrowserConnection> {
    this.connecting ??= this.open(url).finally(() => {
      this.connecting = undefined
    })
    return this.connecting
  }

  private async open(url: string): Promise<BrowserConnection> {
    const connection = await openConnection({
      url,
      filesDir: this.filesDir,
      timeoutMs: this.args.connectTimeoutMs,
    })
    await this.tabs.bind(url)
    connection.onPopup((popup) => this.handlePopup({ connection, popup }))
    this.connection = connection
    return connection
  }

  private handlePopup({
    connection,
    popup,
  }: {
    connection: BrowserConnection
    popup: Popup
  }): void {
    const opener = this.tabs.byTarget(popup.openerId)
    if (opener === undefined || this.tabs.byTarget(popup.targetId) !== undefined) return
    const { sessionId } = opener
    const tabId = this.tabs.add({ sessionId, targetId: popup.targetId })
    this.calls.get(sessionId)?.popups.push(tabId)
    attachPage({ page: connection.page(popup.targetId) }).catch(() => undefined)
  }
}
