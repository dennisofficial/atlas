import type { z } from 'zod'

import { FIELD_APPLIES, type BrowserActionInput } from './browser-action-applies'
import { EBrowserAction, isPressKey } from './browser-action-kinds'

type Refinement = { input: BrowserActionInput; context: z.RefinementCtx; requireTab: boolean }

const PROFILE_ACTIONS: ReadonlySet<EBrowserAction> = new Set([
  EBrowserAction.CopySignIns,
  EBrowserAction.ApplySignIns,
])

const TABLESS_ACTIONS: ReadonlySet<EBrowserAction> = new Set([
  EBrowserAction.Tabs,
  EBrowserAction.Open,
  ...PROFILE_ACTIONS,
])

const rejectMisplacedFields = ({
  input,
  fail,
}: {
  input: BrowserActionInput
  fail: (message: string) => void
}): void => {
  for (const field of FIELD_APPLIES) {
    if (input[field.key] === undefined) continue
    if (field.actions.has(input.action)) continue
    const names = [...field.actions].join(', ')
    fail(`${field.label} applies to ${names} only.`)
  }
}

const hasLocator = (input: BrowserActionInput): boolean =>
  input.role !== undefined || input.name !== undefined

const refineTarget = ({
  input,
  fail,
  from,
}: {
  input: BrowserActionInput
  fail: (message: string) => void
  from: boolean
}): void => {
  if (input.ref !== undefined && input.x !== undefined)
    fail(
      from
        ? 'Use a ref, a role and name, or x and y as the drag start, one of them.'
        : 'Use a ref, a role and name, or x and y, one of them.',
    )
  if (input.x !== undefined && hasLocator(input))
    fail(
      from
        ? 'Use a ref, a role and name, or x and y as the drag start, not both a locator and a point.'
        : 'Use a ref, a role and name, or x and y, not both a locator and a point.',
    )
  if (input.ref === undefined && input.x === undefined && !hasLocator(input))
    fail(
      from
        ? 'Supply the drag start: a ref from the snapshot, a role and name, or x and y in CSS pixels.'
        : 'Supply a ref from the snapshot, a role and name, or the target x and y in CSS pixels.',
    )
}

export const refineBrowserInput = ({ input, context, requireTab }: Refinement): void => {
  const fail = (message: string) => context.addIssue({ code: 'custom', message })

  if (requireTab && !TABLESS_ACTIONS.has(input.action) && !input.tabId)
    fail('Use tabs to get a tabId first, or open with a url.')
  if (input.action === EBrowserAction.Tabs && input.tabId !== undefined)
    fail('tabs lists every tab, so leave out tabId.')
  if (PROFILE_ACTIONS.has(input.action) && input.tabId !== undefined)
    fail(`${input.action} works on the browser profile, so leave out tabId.`)
  if ((input.x === undefined) !== (input.y === undefined)) fail('Supply both x and y.')
  if ((input.toX === undefined) !== (input.toY === undefined)) fail('Supply both toX and toY.')
  rejectMisplacedFields({ input, fail })
  if (input.ref !== undefined && hasLocator(input))
    fail('Use a ref or a role and name locator, not both.')

  switch (input.action) {
    case EBrowserAction.Click:
    case EBrowserAction.Hover:
      refineTarget({ input, fail, from: false })
      break
    case EBrowserAction.Drag:
      refineTarget({ input, fail, from: true })
      if (input.toRef !== undefined && input.toX !== undefined)
        fail('Use a toRef or toX and toY as the drag end, not both.')
      if (input.toRef === undefined && input.toX === undefined)
        fail('Supply the drag end: a toRef from the snapshot, or toX and toY in CSS pixels.')
      break
    case EBrowserAction.Fill:
      if (input.ref === undefined && !hasLocator(input))
        fail('Supply the field ref from the snapshot, or its role and name.')
      if (input.text === undefined) fail('Supply the text to fill, or empty text to clear it.')
      break
    case EBrowserAction.Select:
      if (input.ref === undefined && !hasLocator(input))
        fail('Supply the select ref from the snapshot, or its role and name.')
      if (input.text === undefined || input.text === '')
        fail('Supply the option value or label to select.')
      break
    case EBrowserAction.Scroll:
      if (input.ref === undefined && !hasLocator(input) && !input.deltaX && !input.deltaY)
        fail('Supply a nonzero deltaX or deltaY, or a ref to scroll into view.')
      break
    case EBrowserAction.Navigate:
      if (!input.url) fail('Supply an HTTP or HTTPS URL.')
      break
    case EBrowserAction.Open:
      if (!input.url) fail('Supply the HTTP or HTTPS URL to open.')
      if (input.tabId !== undefined) fail('open starts a new tab, so leave out tabId.')
      break
    case EBrowserAction.Type:
      if (!input.text) fail('Supply text to insert.')
      break
    case EBrowserAction.Press:
      if (!input.key) fail('Supply the key to press.')
      else if (!isPressKey(input.key))
        fail(
          'Use a key name such as Enter or Tab, a function key, one character, or a chord such as Shift+Tab.',
        )
      break
    case EBrowserAction.Wait:
      if (input.ref !== undefined && input.gone !== true)
        fail('A wait on a ref waits for it to leave, so set gone to true.')
      if (input.gone === true && input.networkIdle === true)
        fail('gone waits for text or a ref to leave, not for the network.')
      if (input.gone === true && input.urlIncludes !== undefined)
        fail('gone waits for text or a ref to leave, not for a URL.')
      if (
        input.gone === true &&
        input.text === undefined &&
        input.ref === undefined &&
        !hasLocator(input)
      )
        fail('gone waits for text or a ref to leave.')
      if (input.gone === true && input.text === '' && input.ref === undefined && !hasLocator(input))
        fail('Supply the text to wait to leave.')
      if (
        (input.text !== undefined ? 1 : 0) +
          (input.ref !== undefined ? 1 : 0) +
          (hasLocator(input) ? 1 : 0) +
          (input.urlIncludes !== undefined ? 1 : 0) +
          (input.networkIdle === true ? 1 : 0) >
        1
      )
        fail('Wait for text, a ref, urlIncludes or networkIdle, one at a time.')
      if (hasLocator(input) && input.gone !== true)
        fail('A wait on a locator waits for it to leave, so set gone to true.')
      break
    case EBrowserAction.Eval:
      if (!input.script) fail('Supply the script to run in the page.')
      break
    case EBrowserAction.Dialog:
      if (input.accept === undefined) fail('Say whether to accept the dialog.')
      break
    case EBrowserAction.Upload:
      if (input.ref === undefined && !hasLocator(input))
        fail('Supply the file input ref from the snapshot, or its role and name.')
      if (input.paths === undefined || input.paths.length === 0)
        fail('Supply at least one file path in the session workspace.')
      break
    case EBrowserAction.Batch:
      if (input.steps === undefined || input.steps.length === 0)
        fail('Supply at least one step to run.')
      break
    case EBrowserAction.CopySignIns:
      if (input.sites === undefined || input.sites.length === 0)
        fail('Supply the sites to copy, such as stripe.com.')
      if (input.path === undefined) fail('Supply the path of the sign-in file to write.')
      break
    case EBrowserAction.ApplySignIns:
      if (input.path === undefined) fail('Supply the path of the sign-in file to apply.')
      break
    case EBrowserAction.Tabs:
    case EBrowserAction.Read:
    case EBrowserAction.Snapshot:
    case EBrowserAction.Inspect:
    case EBrowserAction.Screenshot:
    case EBrowserAction.Back:
    case EBrowserAction.Forward:
    case EBrowserAction.Reload:
    case EBrowserAction.Close:
    case EBrowserAction.Console:
    case EBrowserAction.Network:
      break
  }
}

export const refineBrowserStep = ({ input, context }: Omit<Refinement, 'requireTab'>): void => {
  refineBrowserInput({ input, context, requireTab: false })
}
