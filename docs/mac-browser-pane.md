# The Mac browser pane

Design for ADR [0013](decisions/0013-host-owns-the-browser-pane.md), built on Chromium as
ADR [0028](decisions/0028-mac-shell-is-electron.md) chose the shell. Where it lives now:
- `apps/mac/panes.js` — the registry: one `WebContentsView` per target (`show` re-uses the view,
  `navigate` moves it), `validCommand` rejects malformed bodies, `PANE_TARGET_LIMIT` bounds it.
- `apps/mac/pane-create.js` — one pane view: the `WebContentsView`, its clip and cover views, and
  its window-open, navigation and context-menu handlers.
- `apps/mac/main.js` — mounts each pane view in the window, serves the guarded `/desktop/pane`
  route and forwards each event to the shell document.
- `apps/mac/preload.cjs` — exposes `window.atlasDesktop` for the drag regions the web app asks for.
- `apps/mac/src/host/pane-routes.ts` — the host half of the route family.

The sections below that describe `apps/mac/src/main/*` and `pane-engine.ts` are the design history
of the electrobun shell that ADR 0028 deleted; the contract, the lifecycle rules and the engine
measurements still hold.

## The contract

One browser view per window, owned by the shell's main process (`apps/mac/main.js`). The web app
never holds a native object; it sends commands over the desktop host's guarded route family and
listens for events.

Web → host, `POST /desktop/pane` (same `secret` guard as `/desktop/window`). Every command carries
`id`, the preview target (`pane:<threadId>:<tabId>`); a command without one acts on a single default
view, which is only what a released web build older than the id sends:

| command                                | body                                            | meaning                                                                                                     |
| -------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `show`                                 | `{ url, rect: { x, y, width, height }, zoom? }` | create on first use, show at `rect`, and load `url` when it is not the address this view was last asked for |
| `hide`                                 | `{}`                                            | hide the cover and retain the view                                                                          |
| `setRect`                              | `{ rect }`                                      | move/resize while shown                                                                                     |
| `navigate`                             | `{ url }`                                       | load a url (tab switch, typed address)                                                                      |
| `back` / `forward` / `reload` / `stop` | `{}`                                            | history and loading                                                                                         |
| `setObscured`                          | `{ obscured }`                                  | a popover or dialog covers the pane                                                                         |

Host → web today: the shell main process forwards each view's `did-navigate`, `did-navigate-in-page`,
`did-fail-load` and `page-title-updated` to the window, and `apps/mac/preload.cjs` hands them to the web app's
`onPaneNavigated` / `onPaneTitled` listeners on the `window.atlasDesktop` bridge.
`desktop/pane-reports.tsx` routes them into the tab reducer, so the address bar, the tab title and
back/forward follow what the browser actually did. `desktop/pane-locations.ts` remembers the address
each pane is known to be on, so the app never answers a report with a redundant `navigate`.

The electrobun design below instead folded everything into one dispatched event on the shell
document:

```ts
window.dispatchEvent(new CustomEvent('atlas-pane:event', { detail: PaneEvent }))

type PaneEvent =
  | { kind: 'shown'; url: string }
  | { kind: 'navigated'; url: string; title: string }
  | { kind: 'loading'; loading: boolean }
  | { kind: 'crashed'; reason: string }
  | { kind: 'failed'; reason: string }
```

`navigated` carries the title because the host already runs in the page: a `WKUserScript` or the
CEF preload reports `document.title` on change, and the host folds it into the event. The web app's
existing reducer (`preview-browser/browser-model.ts`, `report-navigation.ts`) keeps working
unchanged — it is the tab strip, not the transport.

## Lifecycle, the part that matters

- **Create once, keep alive.** The first `show` creates the view; every later `show` re-shows it.
  Switching a tab or a session is a visibility change, never a reload: the only teardown is the
  target falling past `PANE_TARGET_LIMIT`, or the window closing.
- **`show` carries the address.** The registry remembers the url each view was last _asked_ for and
  loads again when it changes, so a remounted slot cannot leave a stale page behind. Comparing
  against `getURL()` instead would reload on every server-side redirect.
- **Hide conceals the cover and retains the page.** The view stays in the window's hierarchy with its page loaded. The cover is invisible, so the hidden view does not paint or hit-test. `show` makes the cover visible again.
- **A shell document load does not touch the view.** `clearChildViews` and its document-request
  hook are deleted. After the reloaded document sends its first `show`, the same view is re-shown
  at the new rect. This is what removes the `Cmd+R` crash.
- **Preview navigation does not claim the keyboard.** A pane view uses `focusOnNavigation: false`, so a retained preview navigating in the background does not take keyboard focus from the composer. Clicking a visible preview still focuses it. This is shell behaviour: it requires a Mac app update, not an Interface-only update.
- **Creation failure is an event**, never a half-state: the host destroys the attempt and emits
  `{ kind: 'failed' }`. The app offers one explicit retry; there are no timers.
- **A failed load keeps the old page and says so.** `did-fail-load` on the main frame reports the
  address the view is still on, so the address bar never names a page nobody can see; aborted loads
  (`ERR_ABORTED`) are noise and are ignored.
- **Window close or quit** is the only teardown path.
- `setRect` is coalesced to one call per animation frame on the web side.

## Tabs, history, everything around the view

`browser-model.ts` already models tabs as `{ history, index, url, title, viewport }`. That stays and
becomes the whole truth: a tab is a record, not a live document. Switching tabs sends `navigate`
(or `back`/`forward` to walk the tab's own history), and the tab strip keeps rendering from the
same reducer.

| feature                        | where it lives after the change                              |
| ------------------------------ | ------------------------------------------------------------ |
| titles                         | host, folded into `navigated`                                |
| overlays (popovers, dialogs)   | app sends `setObscured`; the host decides paint and hit-test |
| viewport presets               | app sends `setRect` from the preset box                      |
| new window / external links    | host, as today (`external-links`, `in-app-navigation`)       |
| downloads, `atlas://` callback | host, as today                                               |

## What is deleted

`apps/web/src/features/threads/panel/preview/native/` in full (`native-frame`, `native-frame-layer`,
`frame-driver`, `frame-ready`, `bind-webview`, `masks`, `clip`, `overlay-sync`, `placement`,
`native-controls`, `native-diagnostics`, `native-stats`, `webview-handle`, `title-preload`), plus
`apps/mac/src/main/clear-preview-views.ts` and `preview-views.ts`. The web iframe path
(`preview-frame-layer.tsx`, `use-frame-reports.ts`) stays for browser clients, so the pane still
works without the Mac.

## What is added

- `apps/mac/src/main/pane/pane-commands.ts` — parse and validate the command bodies (zod).
- `apps/mac/src/main/pane/pane-routes.ts` — the guarded route.
- `apps/mac/src/main/pane/pane-view.ts` — one view behind a small port:
  `create`, `show`, `hide`, `setRect`, `navigate`, `back`, `forward`, `reload`, `setObscured`,
  `destroy`, `on` (events). Everything testable against a fake.
- `apps/mac/src/main/pane/pane-engine.ts` — `IBrowserEngine`, one implementation per renderer.
- `apps/web/src/features/threads/panel/preview/desktop/pane-client.ts` — send commands, subscribe.
- `apps/web/src/features/threads/panel/preview/desktop/pane-slot.tsx` — a div that measures itself,
  sends `show`/`setRect`/`hide`, and tells the client when a dialog covers it.

## Engine

The pane is already a native view — `renderer="cef"`, and the `cef #2` in the on-screen diagnostics
is that view's host id. The iframe layer is the browser client's. So the question is not "native
versus iframe"; it is which native engine, behind the same port.

Measured 2026-11-10 in Claude Desktop's own browser pane, the app this pane is judged against, by
serving a probe page and reading it back (`window.top === window`, `navigator.userAgentData`,
`PublicKeyCredential`, a `Partitioned; SameSite=None; Secure` cookie):

| fact                | value                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| engine              | Chromium 152.0.7977.167 (`userAgentData.brands` says `Chromium 152`, no Google Chrome brand)                                      |
| host                | Electron (framework in the bundle), Electron token stripped from the UA: `… Claude/4.23118.1 Chrome/152.0.7977.167 Safari/537.36` |
| framing             | top-level document, no referrer — a sibling web contents in the app window, not an iframe                                         |
| partitioned cookies | supported (CHIPS writes and reads back)                                                                                           |
| WebAuthn            | `PublicKeyCredential` present, platform authenticator `true`, conditional mediation `true`                                        |
| popups              | blocked; `navigator.webdriver` false                                                                                              |
| geometry            | content 946×1140 CSS px inside a 2056×1290 window — a split, right-hand pane                                                      |

What that settles:
- **WebKit is not the long-term engine.** It has no `Partitioned` attribute, so a site using CHIPS
  cannot stay signed in: observed as a 401 loop in our WKWebView pane on 2026-11-09, and as working
  sign-in in that Chromium pane the next day on the same app.
- **"WebAuthn is out either way" was wrong and is withdrawn.** A macOS Chromium pane exposes the
  platform authenticator. Whether a CEF host has to implement the delegate itself is still open; the
  engine class is not the blocker.
- The compatibility bar is Chromium, and both reference apps reach it by embedding Chromium rather
  than using the system web view.

So the live choice is WKWebView now with a known engine tail, or CEF with parity at the cost of the
~300 MB bundle, helper-process signing and a lifecycle we have to survive. The seam is identical
either way; only `pane-engine.ts` differs, so the port ships first and the engine is swapped behind
it.

## Slices

1. Host pane module, routes and fake-engine specs. Nothing wired; no behaviour change.
2. Web pane client and slot, exercised against the web iframe path in tests.
3. Mac switches to the host view; tabs become records; titles, overlays, viewport, history and
   loading reach parity. Old per-tab layer deleted in the same PR it stops being used.
4. Engine decision: one implementation behind `IBrowserEngine`, plus the UA string if WKWebView.

## Tests

- `pane-commands`: malformed bodies rejected; `rect` bounds sane.
- `pane-view` on a fake engine: one create across many `show`s, hide removes from the hierarchy,
  `setRect` ordering, `navigate` per tab switch, creation failure emits `failed` and leaves no view,
  a document load destroys nothing.
- `pane-slot` in happy-dom: measures on mount, coalesces rect changes, hides on unmount.
- Mac rehearsal: the packaged app answers a pane command and reports `shown` with a stub engine.
- `pane-focus` (real Electron, `bun run test:focus`): a hidden retained preview navigating to a page whose input has `autofocus` leaves keyboard focus, the draft and selection in the composer; an explicit native focus on a visible preview still takes keyboard input.
- Live check on a Mac is the only proof of painting; note it in the PR that flips slice 3.
