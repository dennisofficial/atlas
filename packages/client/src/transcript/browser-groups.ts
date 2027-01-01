import { SANDBOX_TAB_PREFIX } from '@dltech/atlas-protocol'
import {
  browserStartedSchema,
  EBrowserPlace,
  type BrowserActivity,
  type BrowserStarted,
} from '@dltech/atlas-protocol/mac-link'

import { BROWSER_TITLE, STOPPED, WAITING, wordingOf, type Wording } from './browser-wording'
import {
  bareHostOf,
  BROWSER_TOOL,
  ECallState,
  inputOf,
  outputOf,
  settled,
  str,
  type ToolCall,
} from '@dltech/atlas-tool-view'

export type BrowserActionRow = {
  callId: string
  label: string
  pending: boolean
  running: boolean
  failed: boolean
}

export type BrowserGroup = {
  key: string
  tabId?: string | undefined
  title: string
  actions: readonly BrowserActionRow[]
  running: boolean
  failed: boolean
}

export type BrowserSegment =
  | { kind: 'browser'; key: string; group: BrowserGroup }
  | { kind: 'calls'; key: string; calls: readonly ToolCall[] }

export type BrowserGrouping = { active?: boolean | undefined }

const IN_SANDBOX = ' · sandbox'

export const isBrowserCall = (call: ToolCall): boolean => call.name === BROWSER_TOOL

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function startedOf(liveOutput: string | undefined): BrowserStarted | null {
  if (liveOutput === undefined) return null
  const started = browserStartedSchema.safeParse(parseJson(liveOutput.trim()))
  return started.success ? started.data : null
}

const activityOf = (started: BrowserStarted | null): BrowserActivity | null =>
  started !== null && 'tabId' in started ? started : null

export function browserTabOf(call: ToolCall | undefined): string | undefined {
  if (call === undefined || !isBrowserCall(call)) return undefined
  return (
    str(inputOf(call).tabId) ??
    activityOf(startedOf(call.liveOutput))?.tabId ??
    str(outputOf(call).tabId)
  )
}

function isSandboxCall(args: { call: ToolCall; tabId: string | undefined }): boolean {
  const started = startedOf(args.call.liveOutput)
  return (
    (args.tabId?.startsWith(SANDBOX_TAB_PREFIX) ?? false) ||
    (started !== null && 'place' in started) ||
    str(outputOf(args.call).place) === EBrowserPlace.Sandbox ||
    str(inputOf(args.call).place) === EBrowserPlace.Sandbox
  )
}

function labelOf(args: {
  active: boolean
  done: boolean
  running: boolean
  failed: boolean
  wording: Wording
}): string {
  if (args.failed) return args.wording.failed
  if (args.running) return args.wording.under
  if (args.done) return args.wording.done
  return args.active ? WAITING : STOPPED
}

type BrowserFact = {
  call: ToolCall
  tabId: string | undefined
  host: string | undefined
  sandbox: boolean
  running: boolean
  failed: boolean
  label: string
}

function factOf(args: { call: ToolCall; active: boolean }): BrowserFact {
  const { call } = args
  const input = inputOf(call)
  const output = outputOf(call)
  const started = startedOf(call.liveOutput)
  const running = args.active && call.state === ECallState.Pending && started !== null
  const failed =
    call.state === ECallState.Failed ||
    call.state === ECallState.Denied ||
    (call.state === ECallState.Ok && output.ok === false)
  const wording = wordingOf(input)
  const label = labelOf({ active: args.active, done: settled(call), running, failed, wording })
  const tabId = browserTabOf(call)

  return {
    call,
    tabId,
    host: bareHostOf(str(output.host) ?? activityOf(started)?.host),
    sandbox: isSandboxCall({ call, tabId }),
    running,
    failed,
    label,
  }
}

type OpenGroup = { key: string; tabId: string | undefined; facts: BrowserFact[] }

function titleOf(facts: readonly BrowserFact[]): string {
  const named = facts.findLast((fact) => fact.host !== undefined)
  const title = named?.host ?? BROWSER_TITLE
  return (named ?? facts.at(-1))?.sandbox === true ? `${title}${IN_SANDBOX}` : title
}

function groupOf(open: OpenGroup): BrowserGroup {
  return {
    key: open.key,
    ...(open.tabId === undefined ? {} : { tabId: open.tabId }),
    title: titleOf(open.facts),
    actions: open.facts.map((fact) => ({
      callId: fact.call.callId,
      label: fact.label,
      pending: !settled(fact.call) && !fact.running,
      running: fact.running,
      failed: fact.failed,
    })),
    running: open.facts.some((fact) => fact.running),
    failed: open.facts.some((fact) => fact.failed),
  }
}

export function browserSegmentsOf(
  calls: readonly ToolCall[],
  options: BrowserGrouping = {},
): readonly BrowserSegment[] {
  const active = options.active ?? true
  const segments: BrowserSegment[] = []
  let plain: ToolCall[] = []
  let open: OpenGroup | null = null

  const flushPlain = (): void => {
    const first = plain[0]
    if (first === undefined) return
    segments.push({ kind: 'calls', key: first.callId, calls: plain })
    plain = []
  }

  const flushGroup = (): void => {
    if (open === null) return
    segments.push({ kind: 'browser', key: open.key, group: groupOf(open) })
    open = null
  }

  for (const call of calls) {
    if (!isBrowserCall(call)) {
      flushGroup()
      plain.push(call)
      continue
    }

    flushPlain()
    const fact = factOf({ call, active })
    if (open !== null && open.tabId === fact.tabId) {
      open.facts.push(fact)
      continue
    }
    flushGroup()
    open = { key: call.callId, tabId: fact.tabId, facts: [fact] }
  }

  flushPlain()
  flushGroup()
  return segments
}

export function browserGroupsOf(
  calls: readonly ToolCall[],
  options: BrowserGrouping = {},
): readonly BrowserGroup[] {
  return browserSegmentsOf(calls, options).flatMap((segment) =>
    segment.kind === 'browser' ? [segment.group] : [],
  )
}
