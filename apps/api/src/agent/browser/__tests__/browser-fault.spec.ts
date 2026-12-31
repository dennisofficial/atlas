import { describe, expect, it } from 'bun:test'

import { browserFaultOf, EBrowserFault } from '../browser-fault'
import {
  BROWSER_CLOSED_MESSAGE,
  BROWSER_INTERRUPTED_MESSAGE,
  BROWSER_OFFLINE_MESSAGE,
  BROWSER_TIMEOUT_MESSAGE,
  BROWSER_UNAVAILABLE_MESSAGE,
  BROWSER_UNREADABLE_MESSAGE,
} from '../mac-browser-control'

describe('browserFaultOf', () => {
  it.each([
    ['The Mac did not answer the browser action', EBrowserFault.NoAnswer],
    ['The Mac could not run the browser action (503)', EBrowserFault.NoAnswer],
    [BROWSER_TIMEOUT_MESSAGE, EBrowserFault.NoAnswer],
    [
      'The Mac sent a browser result it could not read back, so it is unknown whether the action happened',
      EBrowserFault.Unreadable,
    ],
    [BROWSER_UNREADABLE_MESSAGE, EBrowserFault.Unreadable],
    [BROWSER_OFFLINE_MESSAGE, EBrowserFault.Offline],
    [BROWSER_UNAVAILABLE_MESSAGE, EBrowserFault.Offline],
    [BROWSER_INTERRUPTED_MESSAGE, EBrowserFault.Interrupted],
    [BROWSER_CLOSED_MESSAGE, EBrowserFault.Interrupted],
    ['Browser control was taken over', EBrowserFault.Interrupted],
    ['That browser tab is not open. Open tabs: tab-1 a.example', EBrowserFault.NoTab],
    ['Nothing on the page matches button "Save".', EBrowserFault.NoMatch],
    ['Several controls match button: e1, e2.', EBrowserFault.Ambiguous],
    ['Ref e12 is covered by another element', EBrowserFault.NotClickable],
    [
      'Ref e12 is covered by listbox "Options" @e395. Close or use that element first.',
      EBrowserFault.NotClickable,
    ],
    ['Ref e12 has no visible area', EBrowserFault.NotClickable],
    [
      'That option is in a native select, so it cannot be clicked. Use select with ref e3 (combobox "Country") and text "Canada".',
      EBrowserFault.NotClickable,
    ],
    ['Timed out after 5000 ms waiting for text "Done".', EBrowserFault.Timeout],
    ['A confirm dialog is open: "Delete this?". Answer it with dialog.', EBrowserFault.Dialog],
    ['Eval threw: TypeError: x is null at line 1', EBrowserFault.Script],
    ['The page did not finish loading', EBrowserFault.Load],
    ['Invalid browser request. The Atlas Mac app may be older', EBrowserFault.InvalidRequest],
    ['the presented tab is not tab-1, so the action was not run', EBrowserFault.Other],
  ])('names the cause of %p', (message, fault) => {
    expect(browserFaultOf(message)).toBe(fault)
  })

  it('names the cause of the step that stopped a batch', () => {
    expect(
      browserFaultOf('1. Clicked e2.\nStep 2 failed: Ref e4 is covered by another element'),
    ).toBe(EBrowserFault.NotClickable)
    expect(browserFaultOf('1. Clicked e2.\nStep 2 not run: the batch ran out of time.')).toBe(
      EBrowserFault.Timeout,
    )
  })

  it('never answers with text from the page', () => {
    expect(Object.values(EBrowserFault)).toContain(browserFaultOf('My bank balance is 12'))
  })
})
