# Session browsers

The `browser` tool has two places. On the Mac it drives the tabs this document describes. In the session's sandbox it drives a signed-out Chrome, with the same engine. The sandbox place is described under [The sandbox browser](#the-sandbox-browser).

Atlas Mac embeds Chromium locally. It is not an iframe, a cloud-streamed browser, or the sandbox's agent-browser process. Electron uses separate renderer processes; local embedding does not mean running third-party pages inside the main process.

The engine choice remains [ADR 0028](decisions/0028-mac-shell-is-electron.md). The current window composition uses a `BaseWindow` with an explicit trusted Atlas `WebContentsView` and native website views, so the React interface and the browser can be ordered in the same native hierarchy.

## Ownership

- Every Atlas session has its own browser workspace: ordered tabs, active tab, committed history, title and viewport.
- The control plane stores that workspace in `SessionBrowser`. Manual navigation does not enter the agent conversation or require its holder to run.
- The shared client browser coordinator hydrates the saved workspace, serializes writes and drains them on flush. Renderer storage is a cache and imports existing local tabs when no saved workspace exists. A dirty marker retains unsaved local edits after a failed write; the browser offers Retry when synchronization fails.
- The Mac runtime owns live pages in an app-lifetime registry keyed by `pane:<sessionId>:<tabId>`. Older variable names called `threadId` contain the session id, not an inner thread id.
- First presentation creates a page. Switching tabs or sessions changes presentation without reloading retained pages. A tab close releases its actual WebContents. Archiving releases live pages without deleting the saved tab workspace.
- Moving presentation between windows retains the native page. One WebContents cannot be shown in two windows simultaneously. Closing an older window cannot detach the current owner.
- App quit ends live pages. Reopening restores saved tabs and history; forms, scroll and arbitrary JavaScript memory are not guaranteed to survive process termination. Hidden tabs are created lazily after restart.

There is no silent 20-page eviction cap. Native pages remain live until explicit tab/session disposal or app quit. A future memory-saver policy must expose discards rather than pretend a saved URL is still a live page.

## Profile policy

Tabs are session-owned; browser storage is intentionally shared. All Mac website views use the operator's persistent browser partition, including popups. Existing profile data is retained so this change does not sign the operator out. Cookies and site storage do not synchronize through `SessionBrowser` or follow the tab record to another device. Cookies leave the Mac only through the `copySignIns` action of the agent, after the operator allows that call in a dialog on the Mac. Nothing else copies them, and local storage and IndexedDB never leave the Mac.

Sensitive site permissions are handled separately from trusting Atlas agents. The runtime uses an origin-specific consent policy, not Electron's blanket automatic permission grants. Website content never receives the trusted Atlas preload.

## Agent actions

The `browser` tool reaches the existing local tab on the Mac. Any client can start the turn. The agent host binds the user and session, opens a per-call browser channel over the authenticated Mac link and sends the tool call identity and input. This transport is not a configurable MCP server. The desktop host validates the request against the session on the channel and streams the result from Electron over the authenticated loopback route. A call on a Mac tab never runs anywhere else.

The Mac link is a WebSocket of its own, so the rest of the app can work while the link is down. Sleep or a network change can kill the socket without a close event. Both ends therefore drop a socket that stays silent for 45 seconds, and the Mac app reconnects. The Mac app compares wall-clock time every 5 seconds, so after a long sleep it replaces the dead socket within seconds of waking. A browser action that finds the link down waits up to 15 seconds for it when the Mac was connected in the last 2 minutes, and reports offline at once when it has been gone for longer. Nothing is sent until the link is back, so an action is never sent twice.

`tabs` lists loaded pages for the session. `open` makes exactly one tab. The page answers for the session it shows; when the session is not on screen or the window is hidden, it answers `not-on-screen` and Electron opens the tab in the background. Every page action names a tab. Electron checks the session, presentation, HTTP(S) page and local control state before execution. A tab change never retargets input. Take over cancels the current action and blocks further page actions on that Mac until control returns or the held tab closes. Neither the model nor the website can return control. A disconnect can leave the effect of an input unknown; the transport does not retry it.

The native engine is Electron's in-process Chrome DevTools Protocol, attached lazily per tab through `webContents.debugger` and kept for the tab's life. No remote-debugging port and no second process are involved. The code that runs an action is `packages/browser-engine`. It imports no Electron and reaches a page only through one `BrowserPage` object, which `apps/mac/browser-page.js` builds from a `webContents`. Panes, tabs, Take over, native input guards, downloads and sign-ins stay in `apps/mac`. The snapshot comes from the accessibility tree, one frame at a time, with a DOM scan for clickable elements that carry no accessible role. Out-of-process iframes join through flattened auto-attach, and same-process frames are read by frame id; an `iframe` line inlines its content up to four levels deep, so refs work inside a frame. A ref is a per-tab number that is never reused, so a stale ref fails loudly instead of hitting a new element. Input still uses trusted `sendInputEvent`, and the executor scrolls a ref into view, refuses a covered target and adds iframe offsets before clicking. The refusal names the element on top, with its ref when it has one.

An option of an ARIA listbox or combobox, and of a `<select>` that shows its options inline, has a ref and a `role` and `name` locator. An option of a native `<select>` popup has no clickable area, so it has no ref: `select` chooses it, and a locator that hits one says so. A snapshot lists 30 options per dropdown (1,000 when the snapshot is scoped to it), and a locator searches up to 1,000.

The action vocabulary is `tabs`, `open`, `snapshot`, `screenshot`, `navigate`, `click`, `hover`, `fill`, `type`, `select`, `press`, `scroll`, `drag`, `back`, `forward`, `reload`, `close`, `wait`, `eval`, `console`, `network`, `dialog`, `upload`, `batch`, `copySignIns` and `applySignIns`. `click` takes a mouse button (`left`, `right`, `middle`) and a click count of one to three. `press` takes the existing key names, a function key, one printable character or a modifier chord such as `Shift+Tab` or `Meta+a`. `drag` goes from a ref or a point to another ref or point. Both ends must be in the same frame. It moves a pointer-driven control and completes an HTML5 drag and drop, delivering the dragged data to the drop target. `back`, `forward`, `reload` and `close` use the same native tab operations as the toolbar. `wait` waits up to 30 seconds for text to appear or, with `gone`, for text or a ref to leave, or for a URL substring, and returns what changed; a timeout is a failure that says what it waited for. `networkIdle` waits for 500 ms without document, script, XHR or fetch requests. A request older than 5 seconds does not count, and a network that is still busy at the timeout is a success that names up to three requests. A ref counts as gone once its node is no longer connected to the document, even while the DOM still describes it. `eval` runs one expression in the page's main world with promises awaited and caps the result. `console` and `network` read per-tab ring buffers (200 console entries, 300 requests, failed requests first). `upload` carries up to ten workspace files, 4 MiB in total, to a file input or the file chooser. `batch` runs one to twenty steps in order, stops at the first failure, reports each step's head line with that step's observe lines, and keeps the whole batch inside a 50 second budget (under the 60 second transport), clamping a step's wait to the time left and ending with `Step N not run: the batch ran out of time.` when it runs out.

Electron's embedded browser does not implement `window.prompt`, so a prompt dialog never opens; alerts, confirms and `beforeunload` are the dialogs a page can raise.

A page dialog no longer hangs the call. An `alert` is accepted for the tab's life, from the moment the debugger attaches and between actions too, and its text is reported under `An alert said: "…"` in the next action's result. A `confirm`, `prompt` or `beforeunload` stays open: the running action settles with a line saying which dialog is open, every later page action except `dialog`, `tabs`, `screenshot`, `console`, `network` and `close` fails with that line, and `dialog` answers it (with an optional prompt response) on the session that raised it, inside an out-of-process iframe as well.

Every change report for `click`, `fill`, `type`, `select`, `press`, `drag`, `navigate`, `back`, `forward`, `reload`, `wait`, `upload` and `batch` also lists, when non-empty, console errors and uncaught exceptions, requests that failed or answered 400 or above, downloads that started or finished, and dialog lines. Each list is capped. A batch keeps each step's observe lines under that step and adds only the final step's page diff.

Three signals have different lifetimes:
- The native executor sends pointer positions and clicks to the trusted React host. It draws a click-through cursor over the page. Fading is cosmetic. Pointer events never enter the transcript.
- `browser.started` reports the tab and hostname after admission. The tool forwards it as live output. A sandbox action streams `{ place: 'sandbox' }` instead, which the Mac app never sees. A pending request, a thinking pause and a finished call are not active browser work.
- The shared transcript projection groups adjacent browser calls on the same tab in the same place. A card of sandbox work is titled `Sandbox · <host>`, or `Sandbox browser` without a host, and an `open` that went to the sandbox because the Mac was away says so in its row. The history comes from tool calls and outcomes, not a model-issued stop or an inactivity timer. The card omits typed values, page contents and screenshots.

## The sandbox browser

The daemon drives the sandbox's Chrome (`apps/daemon/src/ops/browser`) through the `browser.act` operation, one request for one action. A daemon without the `BrowserAct` capability leaves the tool on the Mac alone.

The API picks the place for each call (`apps/api/src/agent/browser/browser-place.ts`):
- A call with a `tabId` runs where the tab is. Sandbox ids start with `sbx-`.
- `open` with `place: mac` or `place: sandbox` does what it says.
- `open` of `localhost`, `*.localhost` or a loopback, private or link-local address goes to the sandbox, because only the pod resolves it there.
- Any other `open`, preview domain included, goes to the Mac first. When the Mac gives no channel, it opens in the sandbox and the result says that this browser is signed out. The wait is 8 seconds for the route and the channel together, with at least 2 seconds for the channel. A Mac that answers after 5.5 seconds still gets the tab, and a Mac that sleeps costs about 8 seconds instead of 15.
- `tabs` asks both places and labels each list. When the Mac answered, it waits 2 more seconds for the sandbox and then says that the sandbox list is missing.
- The API asks the Mac before it asks the sandbox whether it has a browser, so a pod that is slow to wake never delays a call that the Mac takes.
- `copySignIns` and `applySignIns` run on the Mac only.

No action runs twice. The API falls back only when the Mac control refused before it sent anything. A sandbox action has one call key, and the daemon's journal answers a repeat of that key from the first run. The journal keeps typed text, scripts and file bytes out.

A cancelled call sends a `cancel` frame to the daemon. The API waits 60 seconds for one action. The daemon stops an action after 65 seconds by itself, so one whose API host is gone cannot run on. Actions of one session run one at a time. One that waits 50 seconds behind another does not run, and its result says so. A cancelled action has 2 seconds to clean up before the next one starts. A connection or a tab that the browser does not set up in 5 seconds fails, and the next call tries again.

Tab ids survive a daemon restart while Chrome keeps running. The daemon saves the next ref number of each tab, so a ref from before the restart is stale and never names another element. After a fresh Chrome the old ids are gone and the error says so. A popup joins the session of the tab that opened it. The pod browser starts signed out and shares no cookie with the Mac. Its tabs are not saved in `SessionBrowser` and do not appear in the Browser pane. A file download stays in the sandbox and the result names its path. The daemon keeps 2 GiB of the sandbox disk free: a download that would eat into that is cancelled and its partial file removed, and the next result of that session names the file and the reason. A download that was already running when the daemon restarted is not watched.

## Copying sign-ins

`copySignIns` takes 1 to 10 `sites` and a `path`. It writes every cookie of those sites and their subdomains, from the browser profile the session uses, to that file in the session's sandbox. `applySignIns` takes the `path` of such a file and replaces those sites' cookies in the profile: it deletes the cookies the file does not hold, sets the rest and reloads the open tabs on those sites. Cookies of other sites are not touched. Neither action takes a `tabId` or needs an open tab, and neither can be a `batch` step.

After the changes the Mac reads the sites again and compares every cookie of them with the file: the value, the flags, `SameSite`, priority, source scheme and port, and the expiry (Chromium cuts one beyond 400 days). A cookie the file does not hold counts as a difference, so a page that writes a deleted cookie again is caught. The replacement runs up to 3 times, 100 ms apart, and then rolls back and fails. Open tabs keep running during the replacement: navigating them away would drop their state and rewrite the saved tabs, and stopping their loads would not stop their scripts. A cookie of the file that expires within a minute is treated as expired.

A rollback undoes only what the apply did. For each cookie the apply deletes or writes, it keeps what the cookie was just before the first of those changes, so a page that reacts to a deletion cannot displace the value from before. It puts that value back only when the cookie is missing because the apply deleted it, or still holds the value the apply wrote. A value that a site set in the meantime stays, a cookie that a site removed after the apply wrote it stays removed, and a cookie the apply never changed is not touched. A cookie that appeared during the run and that the apply deleted is put back. Every cookie that has not expired yet is restored, and the result says when the site changed some. The check and the write are two commands, so a site write between them is overwritten.

Cancelling the call, Take over on the session, closing the Atlas window and the time budget all stop an apply before its next change, and the Mac rolls back. Chromium does not run cookie commands in order: a delete reads the jar first and removes afterwards, so it also removes the same value that a `setCookies` sent in between has just written. The rollback therefore waits for the change that is still running, and reports the state of the cookies as unknown when it does not finish. The Mac gives a sign-in action 50 seconds, the question included, and a rollback 5 more, so it finishes inside the 60 second transport. The outcome can still differ from what the session is told in two cases, and both are reported as unknown, never as unchanged: the Mac finished and its answer did not arrive in time, or the link dropped without the Mac noticing, so the Mac went on after the cloud gave up.

The Mac main process asks the operator on every call. The dialog names the sites, the direction, the session id and the profile. Don't Allow is the default and the answer to Escape, and Atlas remembers nothing. A hidden or minimized window fails without a dialog. A question nobody answers in 45 seconds is dismissed and fails, and a later click does nothing. One sign-in request runs at a time. Take over on the session refuses new ones and cancels the one that runs, which dismisses its question.

The profile is the one the session's Browser pane last showed for its group, project or session on this Mac, then the profile of a live tab of the session, then the only profile there is. Otherwise the call fails and asks the operator to open the session's Browser pane once.

A site is a host name. A public suffix such as `com`, `co.uk` or `github.io`, and an IP address, are refused. A site matches its own name and its subdomains at a dot boundary, so `notstripe.com` does not match `stripe.com`. The cookies of a parent domain are not part of a subdomain site: copy `stripe.com` to get the cookies set on `.stripe.com`.

The file is `{version: 1, copiedAt, profileId, sites, cookies}` with mode `0600`, and at most 6 MiB. Each cookie has the shape of the DevTools `CookieParam`, with its partition key, priority, source scheme and source port, so `Storage.setCookies` of a Chrome over CDP loads it. The file holds live sign-ins. The tool result names only the sites, the counts and the path, and no cookie value enters the transcript, but an agent with a shell can read the file.

The Mac reads and writes cookies with `Network.getAllCookies`, `Network.setCookies` and `Network.deleteCookies` through `webContents.debugger` on a hidden `about:blank` page of the profile. In Electron, the `Storage` cookie methods act on the default session instead of the profile, and `session.cookies` drops the partition key and the priority.

## Several Macs

A user can have several Macs connected at once. The link is held per device: a second Mac never disconnects the first, and the same Mac that connects again replaces its own old socket with close code 4409. Redis holds one presence record per device, so this is the same on one API instance and across instances. Each connection takes a number from a per-device counter in Redis, and only the connection with the highest number can renew or release the record. Wall clocks do not decide it.

A session's browser calls go to one Mac. The first browser call that reaches a Mac records it as the session's Mac, and later calls follow it across API instances, restarts and reconnects. The record lasts 14 days after its last use. A session with no record takes the Mac where the operator most recently used Atlas, and the most recently connected Mac when no app reports that. The record is stored before the action is sent, and only if it still holds what routing read. When it changed, the call routes again. A call fails with nothing sent when the record cannot be read or first stored. A failed renewal of an unchanged record does not fail the call.

The Mac app reports use with an `activity` frame: real mouse or key input in an Atlas window, a window that takes focus while somebody is at the machine, and a command from the Browser pane toolbar or its shortcuts right after input. The web client marks those commands `byOperator`. The commands that the app sends on its own, such as `show` and `navigate`, never count, and neither does agent input. It reports when the operator comes back after 10 seconds or more, and when the operator acts in another session's Browser pane. A report that names a session also moves that session to this Mac.

While the session's Mac is away and another Mac is connected, nothing runs on the other one. The call fails and says so. `open` with a URL may start fresh there: it moves the session, and the result says that the Mac is different and sign-ins may differ.

MCP servers that run on the Mac use the session's Mac when it is connected, and the default Mac otherwise. They never move a session.

During a rolling deploy, old and new API instances share Redis. A new instance still writes the old one-Mac presence key, naming the Mac that connected last, and reaches a Mac held by an old instance in the old frame format. An old instance still closes a second Mac with 4409, and a Mac closed that way stays disconnected until the app restarts.

## Native interface

`apps/mac/preload.cjs` exposes `atlasDesktop.sendPaneCommand`, `onPaneEvent` and `offPaneEvent`. The page never calls an `off` method: `contextBridge` hands the preload a new proxy of a function on every call, so `off` removes nothing. `apps/web/src/features/desktop/desktop-bridge.ts` registers once per event and fans out to listeners it can remove. Subscribe to every bridge event through it. Commands use trusted local IPC; the main process accepts them only from an Atlas host renderer. The host's HTTP compatibility route remains guarded, and the internal loopback listener requires its desktop secret.

Commands identify their native pane and use these operations:
- `show {url, rect, radius?, history?}` creates or presents a retained page. Saved history is restored only for a new native page.
- `hide` conceals the cover but retains the native view and its page in the runtime.
- `setRect {rect, radius?}` places it inside the browser slot. The native layer compositor never replaces these bounds with full-window bounds.
- `navigate {url}`, `back`, `forward`, `reload` and `stop` call Chromium's actual navigation operations. `reloadIgnoringCache` bypasses Chromium's cache.
- `zoom {direction}` changes only the target website's page zoom; `direction` is `in`, `out` or `reset`.
- `find {text, forward, next}` searches the target page, and `stopFind` clears its find selection.
- `close` closes one native page and removes its saved tab through the client event.
- `closeSession {sessionId}` releases runtime pages while retaining the saved workspace.
- `focus` returns input to the page.
- `overlay {open, regions?}` orders the React host above or below the live website. Omit `regions` for a blocking overlay. For a floating layer, send the interactive rectangles in window coordinates. An empty list passes all page input through. The preload advertises `paneInputRegions` only on compatible Macs. Older builds keep their previous modal behavior.

Effectful commands are ordered. Only replaceable geometry updates coalesce. A resize cannot replace a navigation or reload request. Stale cleanup from a previous slot owner cannot hide its replacement.

Native events report:
- `state`: actual URL, title, favicon, loading, Back/Forward capability, committed history, error and crash state.
- `popup`: the adopted native pane id, its opener and initial destination.
- `closed`: a page actually closed; remove its saved tab.
- `discarded`: runtime disposal; keep its saved tab for restoration.
- `find-result`: the current page search text, active match, match count and completion state. Find reports do not clear page state or change saved tabs.

The favicon is an inline image. The main process reads it through the session of the page, so an icon behind a sign-in or a preview works, and the Atlas interface never requests a website address. The interface remembers the last icon per site in local storage, so a restored tab shows it before its page loads. The iframe adapter in web clients cannot read a cross-origin favicon and keeps the globe.

The old URL/title listeners remain for installed web payloads. The client distinguishes shell availability from support for the new native event stream, so an older released Mac host does not show a permanent loading indicator. The full browser changes require the new Mac binary, not only a web payload update.

## Navigation feedback

The browser engine drives tab loading feedback. While loading, Stop replaces Reload. Back and Forward reflect native history, including same-document navigation. A static new-tab chooser does not spin.

An initial page load has visible loading feedback. Ordinary navigation retains the previous page where Chromium permits it while the tab shows loading. Failed commands retain their destination for Retry; load failures and renderer crashes produce explicit retryable states instead of an indefinite blank panel. Stopping a load is not presented as a load error.

An engine that has not committed its initial or requested navigation does not erase saved history with an empty or stale snapshot. Observed location/title/history updates share the durable queue but do not count as user edits that overwrite an authoritative workspace during hydration. An observation that follows an edit made before hydration travels with that edit, so a tab opened in the background is saved with its title.

While a page restores or fails to load, Chromium names it by its address. Such a title never replaces the saved one. A tab saved without a title shows the title of the live page, then the last one in the visit history of the profile, then the path.

## Keyboard focus

Preview views use `focusOnNavigation: false`, so a retained background page navigating to an autofocus field cannot claim the composer's keyboard. Explicitly focusing a visible preview still sends input to that page. This is native shell behavior and requires a Mac binary update, not only an interface payload. `bun run test:focus` checks real Electron focus ownership, the same composer element, draft text and selection across hidden navigation.

## Keyboard shortcuts and closing

The Mac app owns its application menu instead of inheriting Electron's Close Window and Reload commands. Browser commands use the same handlers as the browser toolbar and saved tab workspace. They target the focused website or browser chrome, not a hidden retained page or the Atlas interface.

| Shortcut             | Action in the focused browser                           |
| -------------------- | ------------------------------------------------------- |
| ⌘T                   | Open a tab and focus its address                        |
| ⌘W                   | Close the active browser tab                            |
| ⌘[ / ⌘]              | Back / Forward                                          |
| ⌘L                   | Focus and select the address                            |
| ⌘R / ⇧⌘R             | Reload / Reload without cache                           |
| Escape while loading | Stop loading; ordinary website Escape remains available |
| ⌃Tab / ⇧⌃Tab         | Next / Previous tab                                     |
| ⇧⌘] / ⇧⌘[            | Next / Previous tab                                     |
| ⌥⌘→ / ⌥⌘←            | Next / Previous tab                                     |
| ⌘1–8 / ⌘9            | Select a numbered tab / the last tab                    |
| ⌘+ / ⌘− / ⌘0         | Zoom in / Zoom out / Reset page zoom                    |
| ⌘F / ⌘G / ⇧⌘G        | Find in page / Next match / Previous match              |

Outside the browser, ⌘W closes one layer per press: the current file viewer first, then the right tools panel (the session details card returns), then the selected session (Atlas goes to the thread list). With nothing selected it does nothing. It never archives, deletes or stops a session, and it never closes the Atlas window. An empty or unfocused browser lets ⌘W fall through to the same ladder. An open modal protects content beneath it from tab-close shortcuts; the session's own panel sheet does not.

Outside a focused browser page, ⌘[ / ⌘] and the mouse Back / Forward buttons move through Atlas's own navigation history, the same as Back and Forward on the website. A focused browser page keeps its own history. The mouse buttons act on what is under the pointer, and each press moves exactly one step.

⌘Q and the application menu's Quit action open a React Yes/No confirmation. No, Escape or ⌘W cancels the request. Yes quits Atlas and releases its native pages. Repeated quit requests share one confirmation. The red window close button hides the window without stopping its host or browser pages; the Dock reopens it. An explicitly requested binary-update restart, OS shutdown and process termination do not ask for a second quit confirmation.

These shortcuts and the quit gate require the updated Mac binary and interface payload. Web and mobile web retain their host browser's keyboard behavior; TUI retains its terminal key bindings.

## React overlays above live browser content

The website and Atlas host are sibling native views. The browser normally sits above the host within its measured rectangle. A React modal or menu remains part of the same React document and design system; no SwiftUI/AppKit UI island is used.

When a dialog, sheet or menu opens or a floating layer overlaps the page, the renderer cuts a rounded transparent hole in the layout at the native browser rectangle. The modal portal remains outside that clipped content. After that paint is committed, the host is ordered above the still-visible website. On close, native ordering is acknowledged before the transparent hole and background are restored. The webpage continues to animate underneath the modal backdrop; it is not replaced by a screenshot.

Overlay claims are scoped to the presenting renderer/window and released on cleanup. A fault card and a dialog cannot release each other's claim. A sheet containing the browser is its layout surface, not an overlay above its own page. When a second dialog opens, the transparent hole also passes through the containing portal surfaces. A blocking claim takes priority over floating layers. Nonmodal menus dismiss an outside click before the browser receives a later click; this is an intentional consequence of temporarily putting the full-window React host above the page.

Ordinary React portals on `document.body` and floating siblings of the layout in `[data-app-root]` need no registration. The renderer measures them while they overlap the browser, including during transitions. Keep floating content outside the clipped layout subtree. Toasts do not change keyboard focus. Only interactive rectangles receive clicks. A layer with `pointer-events: none` leaves clicks and scrolling with the website.

The Mac app builds `native/pane-input.m` with the Xcode command line tools and Node headers. This input-only view uses AppKit hit testing to deliver original events to Chromium. It draws no UI. Electron 45 exposes the website and host as sibling Cocoa views. Run the Mac composition test after an Electron upgrade to check this assumption. The input adapter requires a Mac binary update.

## Popups

Ordinary website new windows use Electron's `createWindow(options)` path and are adopted into the opener session. The runtime adopts the exact `options.webContents` supplied by Electron, preserving negotiated preferences and opener relationships instead of constructing a different guest, denying the popup or loading its URL into an unrelated page. An initial `about:blank` page is legitimate: its opener can write a document before a later navigation. First presentation must not reload that document.

External protocols and provider policies are distinct from ordinary HTTPS popups. Some identity providers require the system browser regardless of embedding support. Atlas's preview OAuth callback relay remains available for those deliberate flows. No verified cause or user-agent fix for the earlier Linear handoff screen is claimed here.

## Preview transport is separate

External HTTPS websites load directly on the Mac. Native URL/title/history/loading observations come from Electron events and never require Cloudflare page-script injection.

A dev server inside a cloud sandbox still needs a network route from the operator's machine. The preview tunnel supplies that reachable URL. The preview Worker leaves top-level documents' body, CSP, framing headers, content length and application cookies intact; iframe-only response rewrites and the injected observer remain for the web client. Requests without Fetch Metadata retain the existing embedding behavior deliberately. Tunnel wake handling and the stable `callback.byatlas.dev` OAuth relay are separate concerns.

## Client support

Mac supplies the full native browser. Web and mobile web use the shared workspace and iframe adapter, subject to browser cross-origin and framing restrictions; they cannot become arbitrary-site native browsers inside a browser tab. TUI has no graphical browser viewport. These surfaces can keep their existing external-browser behavior without reimplementing the Mac runtime. Sharing a durable tab workspace is not sharing a live renderer or a website login profile across devices.

## Source map

- `packages/protocol/src/session-browser.ts`: persisted workspace and API schemas.
- `packages/client/src/browser/`: headless hydration, ordered persistence, flush and dirty-cache coordination.
- `apps/api/src/api/platform/sessions/session-browser.*`: owned-session persistence, outside the agent log.
- `apps/mac/app-window.js`, `browser-runtime.js`, `pane-create.js`, `panes.js`: trusted host window, native view construction, app-owned pages and lifecycle.
- `apps/mac/pane-history.js`, `pane-state.js`, `pane-command.js`: native navigation snapshots and interface validation.
- `packages/browser-engine/src/`: the actions, snapshots, locators, refs, waits, batch and reports on one page, and the `BrowserPage` type.
- `apps/mac/browser-control*.js`: which tab a request reaches, Take over, cancellation and popups.
- `apps/mac/browser-page.js`, `browser-agent-input.js`: the Electron `BrowserPage`, and the marks that tell agent input from operator input.
- `apps/mac/pane-favicon.js`: reads the favicon of a page; `favicon-cache.ts` in the web client remembers it.
- `apps/mac/window-layers.js`, `pane-view.js`: native ordering versus measured page placement.
- `apps/mac/operator-activity.js`, `apps/mac/src/host/mac-link/`: reports of where the operator uses Atlas, and the link itself.
- `apps/api/src/agent/mac-link/`: the link per device, the session's Mac and the relay between instances.
- `apps/mac/desktop-controls.js`, `app-menu.js`, `shortcuts.js`, `quit-gate.js`: native shortcut routing and confirmed application quit.
- `apps/mac/sign-in-actions.js`, `sign-in-consent.js`, `sign-in-jar.js`, `sign-in-replace.js`, `sign-in-changes.js`, `sign-in-rollback.js`, `sign-in-match.js`, `sign-in-sites.js`, `sign-in-abort.js`: the consented cookie copy and replace.
- `apps/api/src/agent/browser/sign-in-action.ts`: writes and reads the sign-in file in the sandbox.
- `apps/web/src/features/desktop/desktop-controls.tsx`, `quit-confirmation.tsx`: trusted renderer dispatch and the React quit confirmation.
- `apps/web/src/features/threads/panel/preview/desktop/`: native client commands, state, UI and reports.
- `apps/web/src/features/desktop/browser-overlay.tsx`, `browser-hole.ts`: React/native composition.
- `apps/preview-worker/src/worker.ts`: iframe-specific response adaptation and sandbox reachability handling.

The inactive Electrobun DOM-webview adapter has been removed. The supported paths are Electron native views on Mac and the iframe adapter in web clients.

## Verification

Package tests cover persistence races and failures, real Postgres ownership and migration behavior, native history/lifecycle/IPC, controls, loading, Retry and popup identities. Full typechecks run cold. Native startup, retained-page focus and popup checks run in real Electron when enabled.

`ATLAS_BROWSER_E2E=1 bun test e2e/browser-action.spec.js` in `apps/mac` drives a local HTTP fixture in the production native pane. It checks CSS coordinates and screenshots at two zoom levels, form submission, Escape, pointer events, local takeover and cancellation. It uses Xvfb on headless Linux.

`ATLAS_BROWSER_E2E=1 bun test e2e/sign-in.spec.js` signs in to a local HTTPS fixture on `*.test` names, copies the sign-in, signs out and applies it again, with a partitioned cookie, an unrelated site and two cookies the browser refuses. The consent dialog is a fake that answers, except for one unanswered question that runs the real dialog. It needs `openssl` for a throwaway certificate.

On macOS the compositor test covers Sonner actions, typing and scrolling through the exposed page, an unlabelled portal and a click-through tooltip. The compositor acceptance test runs real Electron with a React host, the production overlay controller and actual native browser placement. It captures OS pixels, checks changing content beneath a dimmed backdrop, and uses OS input for browser/modal hit testing and focus restoration. It also checks stable page identity across repeated overlays and resize. Linux/Xvfb is useful development evidence; the macOS rehearsal is the merge gate for native behavior.
