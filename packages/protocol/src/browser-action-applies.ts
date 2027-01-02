import { EBrowserAction, EBrowserPlace, EMouseButton } from './browser-action-kinds'

export type BrowserActionInput = {
  action: EBrowserAction
  tabId?: string | undefined
  ref?: string | undefined
  role?: string | undefined
  name?: string | undefined
  x?: number | undefined
  y?: number | undefined
  text?: string | undefined
  key?: string | undefined
  url?: string | undefined
  deltaX?: number | undefined
  deltaY?: number | undefined
  full?: boolean | undefined
  offset?: number | undefined
  button?: EMouseButton | undefined
  count?: number | undefined
  toRef?: string | undefined
  toX?: number | undefined
  toY?: number | undefined
  gone?: boolean | undefined
  networkIdle?: boolean | undefined
  urlIncludes?: string | undefined
  timeoutMs?: number | undefined
  script?: string | undefined
  clear?: boolean | undefined
  accept?: boolean | undefined
  paths?: readonly string[] | undefined
  steps?: readonly unknown[] | undefined
  sites?: readonly string[] | undefined
  path?: string | undefined
  place?: EBrowserPlace | undefined
}

const REF_ACTIONS: ReadonlySet<EBrowserAction> = new Set([
  EBrowserAction.Click,
  EBrowserAction.Hover,
  EBrowserAction.Fill,
  EBrowserAction.Select,
  EBrowserAction.Scroll,
  EBrowserAction.Snapshot,
  EBrowserAction.Inspect,
  EBrowserAction.Read,
  EBrowserAction.Drag,
  EBrowserAction.Upload,
  EBrowserAction.Wait,
])

const TARGET_ACTIONS: ReadonlySet<EBrowserAction> = new Set([
  EBrowserAction.Click,
  EBrowserAction.Hover,
  EBrowserAction.Drag,
])

const TEXT_ACTIONS: ReadonlySet<EBrowserAction> = new Set([
  EBrowserAction.Fill,
  EBrowserAction.Select,
  EBrowserAction.Type,
  EBrowserAction.Wait,
  EBrowserAction.Network,
  EBrowserAction.Dialog,
])

export const FIELD_APPLIES: ReadonlyArray<{
  key: Exclude<keyof BrowserActionInput, 'action' | 'tabId'>
  label: string
  actions: ReadonlySet<EBrowserAction>
}> = [
  { key: 'ref', label: 'ref', actions: REF_ACTIONS },
  { key: 'role', label: 'role', actions: REF_ACTIONS },
  { key: 'name', label: 'name', actions: REF_ACTIONS },
  { key: 'x', label: 'x', actions: TARGET_ACTIONS },
  { key: 'y', label: 'y', actions: TARGET_ACTIONS },
  { key: 'text', label: 'text', actions: TEXT_ACTIONS },
  { key: 'key', label: 'key', actions: new Set([EBrowserAction.Press]) },
  { key: 'url', label: 'url', actions: new Set([EBrowserAction.Navigate, EBrowserAction.Open]) },
  { key: 'place', label: 'place', actions: new Set([EBrowserAction.Open]) },
  { key: 'deltaX', label: 'deltaX', actions: new Set([EBrowserAction.Scroll]) },
  { key: 'deltaY', label: 'deltaY', actions: new Set([EBrowserAction.Scroll]) },
  {
    key: 'full',
    label: 'full',
    actions: new Set([EBrowserAction.Snapshot, EBrowserAction.Inspect]),
  },
  {
    key: 'offset',
    label: 'offset',
    actions: new Set([EBrowserAction.Snapshot, EBrowserAction.Inspect, EBrowserAction.Read]),
  },
  {
    key: 'button',
    label: 'button',
    actions: new Set([EBrowserAction.Click, EBrowserAction.Drag]),
  },
  { key: 'count', label: 'count', actions: new Set([EBrowserAction.Click]) },
  { key: 'toRef', label: 'toRef', actions: new Set([EBrowserAction.Drag]) },
  { key: 'toX', label: 'toX', actions: new Set([EBrowserAction.Drag]) },
  { key: 'toY', label: 'toY', actions: new Set([EBrowserAction.Drag]) },
  { key: 'gone', label: 'gone', actions: new Set([EBrowserAction.Wait]) },
  { key: 'networkIdle', label: 'networkIdle', actions: new Set([EBrowserAction.Wait]) },
  { key: 'urlIncludes', label: 'urlIncludes', actions: new Set([EBrowserAction.Wait]) },
  { key: 'timeoutMs', label: 'timeoutMs', actions: new Set([EBrowserAction.Wait]) },
  { key: 'script', label: 'script', actions: new Set([EBrowserAction.Eval]) },
  { key: 'clear', label: 'clear', actions: new Set([EBrowserAction.Console]) },
  { key: 'accept', label: 'accept', actions: new Set([EBrowserAction.Dialog]) },
  { key: 'paths', label: 'paths', actions: new Set([EBrowserAction.Upload]) },
  { key: 'steps', label: 'steps', actions: new Set([EBrowserAction.Batch]) },
  { key: 'sites', label: 'sites', actions: new Set([EBrowserAction.CopySignIns]) },
  {
    key: 'path',
    label: 'path',
    actions: new Set([EBrowserAction.CopySignIns, EBrowserAction.ApplySignIns]),
  },
]
