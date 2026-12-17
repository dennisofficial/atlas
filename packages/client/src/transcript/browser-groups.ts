import {
  EBrowserAction,
  browserActivitySchema,
  type BrowserActivity,
} from '@dltech/atlas-protocol/mac-link'

import { ECallState, settled, type ToolCall } from './tool-runs'
import { BROWSER_TOOL } from './tools/call-kind'
import { bareHostOf, inputOf, outputOf, str } from './tools/reading'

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

type Wording = { done: string; under: string; failed: string }

const WORDING: Record<EBrowserAction, Wording> = {
  [EBrowserAction.Tabs]: {
    done: 'Listed the open tabs',
    under: 'Listing the open tabs',
    failed: 'Could not list the tabs',
  },
  [EBrowserAction.Open]: {
    done: 'Opened a tab',
    under: 'Opening a tab',
    failed: 'Could not open a tab',
  },
  [EBrowserAction.Snapshot]: {
    done: 'Read the page',
    under: 'Reading the page',
    failed: 'Could not read the page',
  },
  [EBrowserAction.Inspect]: {
    done: 'Read the page',
    under: 'Reading the page',
    failed: 'Could not read the page',
  },
  [EBrowserAction.Screenshot]: {
    done: 'Took a screenshot',
    under: 'Taking a screenshot',
    failed: 'Could not take a screenshot',
  },
  [EBrowserAction.Navigate]: {
    done: 'Opened the page',
    under: 'Opening the page',
    failed: 'Could not open the page',
  },
  [EBrowserAction.Click]: { done: 'Clicked', under: 'Clicking', failed: 'Could not click' },
  [EBrowserAction.Hover]: { done: 'Hovered', under: 'Hovering', failed: 'Could not hover' },
  [EBrowserAction.Fill]: {
    done: 'Filled a field',
    under: 'Filling a field',
    failed: 'Could not fill the field',
  },
  [EBrowserAction.Type]: { done: 'Typed', under: 'Typing', failed: 'Could not type' },
  [EBrowserAction.Select]: {
    done: 'Chose an option',
    under: 'Choosing an option',
    failed: 'Could not choose the option',
  },
  [EBrowserAction.Press]: {
    done: 'Pressed a key',
    under: 'Pressing a key',
    failed: 'Could not press the key',
  },
  [EBrowserAction.Scroll]: { done: 'Scrolled', under: 'Scrolling', failed: 'Could not scroll' },
}

const UNKNOWN: Wording = {
  done: 'Used the browser',
  under: 'Using the browser',
  failed: 'The browser call failed',
}

const WAITING = 'Waiting for the browser'

const STOPPED = 'Did not finish'

const BROWSER_TITLE = 'Browser'

const wordingOf = (action: string): Wording =>
  (WORDING as Record<string, Wording>)[action] ?? UNKNOWN

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function activityOf(liveOutput: string | undefined): BrowserActivity | null {
  if (liveOutput === undefined) return null
  const activity = browserActivitySchema.safeParse(parseJson(liveOutput.trim()))
  return activity.success ? activity.data : null
}

export function browserTabOf(call: ToolCall | undefined): string | undefined {
  if (call === undefined || !isBrowserCall(call)) return undefined
  return str(inputOf(call).tabId) ?? activityOf(call.liveOutput)?.tabId ?? str(outputOf(call).tabId)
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
  running: boolean
  failed: boolean
  label: string
}

function factOf(args: { call: ToolCall; active: boolean }): BrowserFact {
  const { call } = args
  const input = inputOf(call)
  const output = outputOf(call)
  const activity = activityOf(call.liveOutput)
  const running = args.active && call.state === ECallState.Pending && activity !== null
  const failed =
    call.state === ECallState.Failed ||
    call.state === ECallState.Denied ||
    (call.state === ECallState.Ok && output.ok === false)
  const wording = wordingOf(str(input.action) ?? '')
  const label = labelOf({ active: args.active, done: settled(call), running, failed, wording })

  return {
    call,
    tabId: browserTabOf(call),
    host: bareHostOf(str(output.host) ?? activity?.host),
    running,
    failed,
    label,
  }
}

type OpenGroup = { key: string; tabId: string | undefined; facts: BrowserFact[] }

function groupOf(open: OpenGroup): BrowserGroup {
  const title = open.facts.findLast((fact) => fact.host !== undefined)?.host ?? BROWSER_TITLE

  return {
    key: open.key,
    ...(open.tabId === undefined ? {} : { tabId: open.tabId }),
    title,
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
