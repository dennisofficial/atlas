import { SANDBOX_TAB_PREFIX } from '@dltech/atlas-protocol'
import {
  browserPlacementSchema,
  browserStartedSchema,
  EBrowserAction,
  EBrowserPlace,
  isPrivateAddress,
  type BrowserActivity,
  type BrowserPlacement,
  type BrowserStarted,
} from '@dltech/atlas-protocol/mac-link'

import {
  BROWSER_TITLE,
  OPENED_WHILE_MAC_AWAY,
  SANDBOX_BROWSER_TITLE,
  SANDBOX_TITLE,
  STOPPED,
  WAITING,
  WAITING_IN_SANDBOX,
  wordingOf,
  type Wording,
} from './browser-wording'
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

const placementOf = (call: ToolCall): BrowserPlacement =>
  browserPlacementSchema.safeParse(outputOf(call)).data ?? {}

function asksForSandbox(call: ToolCall): boolean {
  const input = inputOf(call)
  const asked = str(input.place)
  if (asked !== undefined) return asked === EBrowserPlace.Sandbox
  const url = str(input.url)
  return (
    call.output === undefined &&
    input.action === EBrowserAction.Open &&
    url !== undefined &&
    isPrivateAddress(url)
  )
}

function isSandboxCall(args: {
  call: ToolCall
  started: BrowserStarted | null
  tabId: string | undefined
}): boolean {
  const { place } = placementOf(args.call)
  if (place !== undefined) return place === EBrowserPlace.Sandbox
  if (args.started !== null) return 'place' in args.started
  if (args.tabId !== undefined) return args.tabId.startsWith(SANDBOX_TAB_PREFIX)
  return asksForSandbox(args.call)
}

function labelOf(args: {
  active: boolean
  done: boolean
  running: boolean
  failed: boolean
  sandbox: boolean
  wording: Wording
}): string {
  if (args.failed) return args.wording.failed
  if (args.running) return args.wording.under
  if (args.done) return args.wording.done
  if (!args.active) return STOPPED
  return args.sandbox ? WAITING_IN_SANDBOX : WAITING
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
  const tabId = browserTabOf(call)
  const sandbox = isSandboxCall({ call, started, tabId })
  const label = labelOf({
    active: args.active,
    done: settled(call),
    running,
    failed,
    sandbox,
    wording:
      placementOf(call).macAway === true ? { ...wording, done: OPENED_WHILE_MAC_AWAY } : wording,
  })

  return {
    call,
    tabId,
    host: bareHostOf(str(output.host) ?? activityOf(started)?.host),
    sandbox,
    running,
    failed,
    label,
  }
}

type OpenGroup = {
  key: string
  tabId: string | undefined
  sandbox: boolean
  facts: BrowserFact[]
}

function titleOf({ facts, sandbox }: OpenGroup): string {
  const host = facts.findLast((fact) => fact.host !== undefined)?.host
  if (!sandbox) return host ?? BROWSER_TITLE
  return host === undefined ? SANDBOX_BROWSER_TITLE : `${SANDBOX_TITLE} · ${host}`
}

function groupOf(open: OpenGroup): BrowserGroup {
  return {
    key: open.key,
    ...(open.tabId === undefined ? {} : { tabId: open.tabId }),
    title: titleOf(open),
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
    if (open !== null && open.tabId === fact.tabId && open.sandbox === fact.sandbox) {
      open.facts.push(fact)
      continue
    }
    flushGroup()
    open = { key: call.callId, tabId: fact.tabId, sandbox: fact.sandbox, facts: [fact] }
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
