# @dltech/atlas-browser-engine

The engine that runs browser actions on one page: snapshots, refs, locators, input, waits, batches
and reports. The Mac app and the sandbox daemon use it. A host gives the engine a `BrowserPage`, and
the engine does not know how the host reaches that page.

## Owns

- Each action on a page: what it does, what it waits for and the text of its result.
- The CDP session on a page: the domains, child frames, dialogs and the console and network log.
- The check of a browser request, the batch run and the tab list message.

## Does not own

- The page itself. The host implements `BrowserPage`. `apps/mac/browser-page.js` does it for
  Electron, and `apps/daemon/src/ops/browser/control/page.ts` does it for Chrome over CDP.
- Tabs, panes, windows, profiles and Take over. The host owns them.
- The download list. The host supplies it through `downloads()`.
- Sign-in copy. `apps/mac` owns `copySignIns` and `applySignIns`.

## Entry points

| Import                         | Use it for                                              |
| ------------------------------ | ------------------------------------------------------- |
| `@dltech/atlas-browser-engine` | The `BrowserPage` type, the action run and its helpers. |

## Capabilities

### Run an action

- `runPageAction({ page, input, ... })`: Runs one action and returns `{ ok, message }`. It does not
  throw for a failed action. The result can also have `host`, `jpeg` and `observeLines`.
- `createBatchRun({ runStep, budgetMs })`: Returns a function that runs the steps of a `batch`
  input. It stops at the first step that fails, or when the budget of 50 seconds ends.
- `EBrowserAction`: The action names. `runPageAction` refuses `tabs` and `batch`, because the host
  resolves them.
- `attachPage({ page })`: Starts the CDP session before the first action, so the console and network
  log also hold what happens while the page loads.

### Accept a request

- `inputProblemOf(input)`: Returns the reason that a request is not valid, or `undefined`.
- `httpUrlOf(value)`: Returns a `URL` for an `http` or `https` address, or `undefined`.
- `SIGN_IN_ACTIONS`: The actions that the host runs without the engine.

### Answer a caller

- `resultOf(call, outcome, { tabId, host })`: Makes the reply for one call.
- `outboundOf(answer)`: Removes `observeLines` before the reply leaves the host.
- `createAnsweredCalls()`: Remembers the ids of the calls that have an answer.
- `tabsMessageOf({ tabs, humanId, activeId })`: Makes the reply for `tabs`.
- `withPopupNote(result, tabIds)`: Adds the line about new tabs.

## Usage

```js
import { runPageAction } from '@dltech/atlas-browser-engine'

const result = await runPageAction({ page, input: { action: 'snapshot' }, signal })
```

## Rules

A `BrowserPage` must obey these rules:
- Use one object for one page. The engine keys its session, log and refs by that object.
- `url()`, `isLoading()`, `isDestroyed()` and `downloads()` return at once. Update them from page
  events.
- `attach()` returns at once. A host that attaches later must make `send()` wait for it.
- Call the `onDetach` handlers when the session of the page ends.
- `send()` without a `sessionId` uses the session of this page. Forward messages only from this page
  and its child frames. Give the messages of this page no `sessionId`.
- `evaluate(code)` runs in one isolated world that stays for the life of a document.
- `sendMouse()` takes CSS pixels. The wheel delta has the sign of the DOM: positive is down.
- `capture()` returns JPEG bytes with the given width and height.
- The engine writes upload files to the local disk. The browser must read the same disk. A host whose
  browser cannot read the temporary directory supplies `uploadDir()`, which returns a new directory.
- A ref is a number that one `BrowserPage` object never reuses. A host that makes a new object for a
  page that outlives it, such as after a restart, sets `firstRef` to a number above every ref it gave
  out. `onRefIssued(nextRef)` reports that number each time the engine takes a ref.

## See also

- [`docs/mac-browser-pane.md`](../../docs/mac-browser-pane.md)
