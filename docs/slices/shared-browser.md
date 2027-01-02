# One shared browser state

Status: **slice 1 is built; slices 2–6 are design.** Settled with Dennis on 2027-01-01; the open
product decisions are in
§14. Anchors are `path:line` at `origin/main` on the day this was written, before slice 1; re-check
one before you rely on it. `docs/mac-browser-pane.md` describes slice 1 as built.

Related: `docs/mac-browser-pane.md` (the Mac pane as built), `docs/architecture.md` §4–§5 (P4, P7,
0025), `CONTEXT.md`.

## 0. One line

Sign-ins and tabs live once, in the cloud. The Mac shows them natively. While the Mac is asleep or
closed, a session's own sandbox Chrome continues with the same tabs and sign-ins. A site is in use
in one place at a time, and the operator is never blocked on his own Mac.

## 1. What exists, and what it costs

- **The `browser` tool reaches only the Mac** (`apps/api/src/agent/browser/browser-tool.ts:120-230`
  over `mac-browser-control.ts:190-220`), and **every action opens a fresh channel**: `tabs` and
  `open` take the same path, route → open → bind → exchange (`mac-browser-control.ts:136-188`). One
  success proves nothing about the next call.
- **A channel-open failure reports one sentence for four causes.** `openFailed`
  (`mac-browser-control.ts:126-127`) maps every non-offline failure to
  `BROWSER_UNAVAILABLE_MESSAGE` (`:47-48`), so "could not open the Browser pane" cannot distinguish
  the Mac not answering within `MAC_OPEN_TIMEOUT_MS` 15 s (`open-channel.ts:5,32-37`, the shape a
  sleeping Mac takes, and a socket can die without a close event, `docs/mac-browser-pane.md:29`), a
  socket drop mid-open (`caller-channels.ts:50,86-91`), the Mac answering `open-failed` with its own
  reason (`apps/mac/src/host/mac-mcp/runner.ts:103-105`, e.g. `:54-56`), or a relayed device with no
  local holder (`caller-channels.ts:129-145`). The overnight failures were the first cause: both
  `open` calls ended after 15.1 s, the channel limit. The message did not say so.
- **Sign-in copying is a file and a question every time** (`apps/mac/sign-in-actions.js`,
  `packages/protocol/src/browser-sign-ins.ts:63-78`): a 6 MiB file in the sandbox, once per call.
- **The Mac reads cookies the right way and we can reuse it:** `Network.getAllCookies` /
  `setCookies` / `deleteCookies` on a hidden page of the profile, because Electron's `Storage`
  cookie methods hit the wrong session (`docs/mac-browser-pane.md:68`, `apps/mac/sign-in-jar.js`).
- **Measured:** cookies alone signed a cloud Chrome in to Stripe (35 cookies, 11 KB) and GitHub (18,
  5 KB) with no challenge; both stayed signed in about 15 h and 53 cookies applied back kept the Mac
  signed in; the cloud renewed Stripe `__Secure-sid`, `__stripe_sid`, `merchant` and GitHub
  `_gh_sess`. Google was not tested. An ordinary Chrome under Xvfb with `--remote-debugging-port`
  and a CDP client passed where headless Chrome and agent-browser's Chrome did not.
- **The Mac already has profiles with group, project and session scopes**
  (`apps/mac/browser-profiles.js:1-60`) and a saved tab workspace per session (`SessionBrowser`,
  `packages/protocol/src/session-browser.ts:23-50`); sealing exists for secrets and file mounts
  (`sealed-secret.ts:13-17`).

## 2. The store

**The unit stored and leased is a site group**, because a sign-in is rarely one host: `google.com`
with `youtube.com`, `stripe.com` with `dashboard.stripe.com`. The group is the site the operator
picked plus the hosts it pulled in, matched at dot boundaries and refused at public suffixes by the
rule that already exists (`packages/protocol/src/browser-sign-ins.ts:35-44`).

Postgres is the truth for the store. Redis holds nothing here.

```
BrowseScope  id, userId, site, hosts String[], profileId?, createdAt, updatedAt
             @@unique([userId, site])
BrowseState  id, scopeId, revision Int, sealed String, bytes Int, cookieCount Int,
             writer EStateWriter (Mac|Cloud), baseRevision Int?, at
             @@unique([scopeId, revision])      // revisions only grow
BrowseHead   scopeId @id, revision, writer, at  // the compare-and-set target
BrowseLease  scopeId @id, holder EHolder (Mac|Session), sessionId?, deviceId?, epoch, at
```

- **A revision is a whole cookie jar, sealed, not a diff.** Cookie diffs cannot be applied safely (a
  site's reaction to a delete plus a set is not expressible in order), and a jar is small: the
  measured sizes above. A jar is one row.
- **Limits are bytes, not cookies.** 512 KiB per revision, refused past it with the host and the
  size named; 8 MiB per user, and the 9th site is refused, not silently evicted. Measured jars are
  5–20 KB, so the caps are guards, not budgets.
- **Revisions only grow and the head is one row.** A commit is
  `UPDATE BrowseHead SET revision = base + 1 WHERE scopeId = $1 AND revision = $2` in one
  transaction with the `BrowseState` insert. Chromium has no cookie compare-and-set, so this is the
  only place a conflict shows; §4 says what a conflicting commit does.
- **One profile per Mac, several Macs allowed.** A scope carries `profileId`, the Mac profile the
  operator last showed the session (`browser-profiles.js`, `selectionOf`), so a scope written from
  profile A is never applied into profile B. A second Mac pulls the same scopes.
- **The saved tabs stay where they are.** `SessionBrowser` is already the tab workspace and already
  travels; this design adds one field per tab, `place: 'mac' | 'pod'`
  (`packages/protocol/src/session-browser.ts:23-34`), so a tab keeps its id across a move.
- **`localStorage` and `IndexedDB` are a later slice with a stated shape.** One optional sealed
  `storageState` blob per scope beside the jar (`{ origins: [{ origin, local }] }`), same revision
  rule, read with CDP `DOMStorage`. IndexedDB is last and best-effort: CDP has no whole-database
  export, and most sites rebuild it once the cookies are valid.

## 3. Who owns a site, and where the truth is

**Postgres is the truth for state and for the lease; nothing durable lives in Redis or in the pod.**
The pod's Chrome profile is a cache of the store plus its running pages, exactly as a sandbox disk is
a cache of the record (`docs/architecture.md:61`).

**Strict single ownership is not needed for correctness, and must not exist for the Mac.** The
operator owns his browser; a lease that could refuse him his own site would be a guard against him,
which he ruled out. So:
- **The Mac never asks for a lease and is never refused.** A Mac read or write is authoritative at
  the head: it writes `writer: Mac` and the head moves.
- **A cloud session takes the lease before its first action on a shared scope in a turn** and
  releases it at the turn end, or after 60 idle seconds inside the turn. That is "hand off only
  between tasks", expressed as a lease with a task-shaped lifetime.
- **A second cloud session that wants a held scope is told, not queued.** Its result names the
  holding session and says it can ask that session's agent, or use the site after that turn ends. A
  queue would be a hang.
- **The epoch fences the holder the way P4 fences a thread**, and liveness is inherited: a commit
  carries the epoch it was taken at and is refused when it differs; a cloud holder is live while its
  session holder lease is (`docs/architecture.md:583-597`), so a dead session's browser lease is
  garbage the next acquirer sweeps, both rows being in one database.
- **The Mac is available when it opens the channel for this call, not when it looks connected.** On
  2027-01-01 a half-asleep Mac held its presence, let two `open` calls time out at the 15 s channel
  limit, and answered a `tabs` between them after 5.5 s. So an earlier answer proves nothing about
  the next call, and a separate probe would have passed. Nothing is sent before the channel opens, so
  a call that gets no channel can run in the pod without a risk of running twice. The Mac also
  reports `suspend` and `resume` from `powerMonitor` over the link, so a call does not wait for a Mac
  that said it sleeps. A tab goes back to the Mac only after the operator uses Atlas there again.

**When he opens a held site on his own Mac.** The signal is his own input in a tab of that site, as
the Mac app already reports it for session moves (`apps/mac/operator-activity.js`). It is never a
cookie event: a background tab writes cookies all day and would take the site from the agent each
time. A cookie change without his input is committed (§4) and leaves the lease alone. On his input
the lease row moves to `holder: Mac` at a new epoch. The cloud session
learns it at its next commit (refused, §4) or next action. It
flushes, drops that jar, keeps its tabs, and hands the site back. The agent reads one line: `The
operator opened stripe.com on the Mac, so this session handed it back.`

## 4. Commit, conflict, and a lost lease

A commit from a `baseRevision` older than the head means someone wrote first. It does not overwrite;
it merges at **cookie granularity**, the only unit both sides agree on (`(domain, path, name)`):
1. Read the head revision and the base it was committed from.
2. For each cookie the holder changed since the base, keep the head's value when it differs from the
   base, else take the holder's.
3. When both sides changed the same `httpOnly` cookie to different values, do not merge: two sign-ins
   must never be mixed in one jar. The Mac's whole jar wins, and the cloud holder reloads from it.
4. Otherwise commit the merged jar against the new head, and report `merged: n` when `n > 0`. This is
   the common case, where one side renewed the session and the other changed an analytics cookie.

Changes made by a holder that lost its lease take the same path, once: the merge is what makes a late
write harmless. A colliding cookie is dropped and the result names the cookie names, never a value. A
second conflict in a row does not retry a third time: the result says the store moved, and the agent
looks at the page instead.

This accepts one failure: a stale cloud holder and a fresh Mac sign-in on the same cookie at the same
second. The merge keeps the Mac's value, because the Mac writes at the head. That is the direction
that matters.

## 5. Push in both directions

**Mac → cloud.** Read the cookie store through the Network methods on a hidden page of the profile,
as `copySignIns` does (`apps/mac/sign-in-jar.js`); not `session.cookies`, which drops the partition
key and the priority so a pushed jar would not round-trip. The bell is Electron's `session.cookies`
`'changed'` event: it carries no partition key, so a change inside a shared scope only schedules a
read. Debounce 2 s, coalesce per scope, read the whole jar once, because a sign-in flow writes a
dozen cookies and one read per settle beats twelve. Flush on `powerMonitor.on('suspend')` and
`app.on('before-quit')`, with a 3 s cap, because a Mac that sleeps with a dirty scope loses the
change. Only shared scopes are pushed, which keeps an unshared site off the cloud forever.

**Cloud → Mac.** A revision is pushed, not a delta, and the Mac applies it with the existing
replace-and-verify path — delete what the jar lacks, set the rest, verify every field, roll back on
mismatch — which is `sign-in-replace.js` / `sign-in-rollback.js` with the dialog removed. Two
triggers only: a commit whose `writer` is `Cloud`, and a Mac reconnect, which is what covers "the
cloud renewed the sign-in while the Mac slept" with no timer and nothing to poll
(`docs/architecture.md:190-218`). Tabs are not navigated by an apply; a tab reloads only when it
moves (§8).

## 6. Choosing sites once

- **Where:** a `Browser` group on the Cloud settings page (`ESettingPage.Cloud`,
  `packages/core/src/settings/definition.ts:5-13`). Web and Mac render the same page, iOS the same
  list, TUI omits it (no browser viewport, `docs/mac-browser-pane.md:180`). Each site shows its
  hosts, when it last changed, its size, and two actions.
- **Default: nothing is shared.** Sharing a whole cookie jar to the cloud is a security decision per
  site, and it is exactly what must not happen by default.
- **Add a site** from that page, or from the notification an agent's request raises. The agent's path
  is one tool result: `stripe.com is not shared, so this ran in the sandbox, signed out. Ask the
  operator to share it, or sign in here.` The tool also posts one non-blocking request that becomes a
  notification with a **Share stripe.com** action on the Mac and iOS: one tap, no dialog mid-turn,
  and the answer is remembered for that site. Ignored, it does nothing more; no second prompt.
- **Stop sharing** deletes the scope's rows, head and lease and leaves the Mac's profile alone. A
  running session's next action on it is refused: `stripe.com is no longer shared with the cloud.`
- **Sign out everywhere** deletes every sealed revision, pushes a clear to the live Mac profiles,
  tells each session with a shared scope to drop it and close its tabs, and reports one line per site
  (cleared, cleared on the Mac, unknown because the Mac was away).
- **Settings copy states the intended behaviour:**
  - `Shared sites` — "Sign-ins for these sites are kept in the cloud, so a session can use them while this Mac is asleep or closed. A site is used in one place at a time: on this Mac, or in one session."
  - `Add a site` — "The site's sign-in is copied from this Mac into the cloud, and every change either side makes is copied back. Tabs, scroll position and half-filled forms do not travel."
  - `Sign out everywhere` — "Deletes the cloud copy of every shared sign-in and signs this Mac out of those sites. Sessions using one are told and close it."

## 7. One `browser` tool, two places

**One tool, one action vocabulary.** `BrowserResult` does not change, and `browserInputSchema`
(`packages/protocol/src/browser-action.ts`) gains one optional field, `place` (`mac` or `sandbox`) on
`open`. The model reads one string per call, so a second engine behind it is invisible unless we make
it visible on purpose.

**Which place a call uses**, in order: a call with a tab id runs where that tab lives; `open` with
`place` does what it says; `open` of `localhost`, `*.localhost` or a loopback, private or link-local
address goes to the pod, because only the pod resolves it; any other `open`, the preview domain
included, goes to the Mac when it opens the channel (§3), so the operator can watch, and to the pod
when it does not. A shared scope whose lease this session holds also goes to the pod, from slice 4.
Only `open` with a url starts in another place by itself. An action on a tab that lives on an
unavailable Mac fails and says so, until slice 4 moves tabs, so a signed-in task never goes on signed
out without the agent knowing.

**How the model is told.** `open` names the place it used, `tabs` lists each place's tabs under `On
the Mac:` and `In the sandbox:`, and an `open` that fell back to the pod says in one line that the
browser is signed out. Other actions do not repeat the place: the tab id says it.

**Tab ids.** Until slice 4 a sandbox tab has its own id, `sbx-` and six hex digits, and is not saved
in `SessionBrowser`, so it can never collide with a Mac id or appear in the Mac's pane. The daemon
keeps the ids across its own restart while Chrome keeps running.

**Tab ids across a move (slice 4).** A moved tab's id is the saved tab id from `SessionBrowser`, not
the engine's own number, so `navigate` and `close` keep working after a move. **Refs do not
survive**: both engines number refs per tab and per load (`docs/mac-browser-pane.md:33`), so the
first result says `Tab tab-3 moved to the sandbox and reloaded. Refs from before the move are gone;
snapshot again.`

**Parity** of snapshot refs, locators, `batch`, `upload`, `dialog`, downloads, `wait`, `console`,
`network` and `eval` is the point of the engine decision: parity by construction, not translation.

**Engine decision — reuse the Mac's CDP engine in the pod; do not drive `agent-browser`.** The Mac
engine is already a CDP client behind a thin `webContents` shape: `debugger.sendCommand` / `attach` /
`'message'` (`apps/mac/browser-cdp.js:44-57,153-203`), `sendInputEvent`, `did-start-navigation`
(`browser-action-page.js:85-110`). Everything above that is plain JS over CDP, identical in a pod.
- **Recommended:** move `apps/mac/browser-*.js` into a workspace package (`packages/browser-engine`,
  no Atlas imports) with one port, `BrowserPage`, and two adapters — Electron's `webContents`
  (behaviour unchanged) and a **CDP-over-WebSocket page** in the daemon
  (`Target.attachToTarget{flatten:true}`, `Input.dispatchMouseEvent` / `KeyEvent`,
  `Runtime.evaluate`, `Page.navigate`, events as ws messages). One vocabulary, one snapshot format,
  one set of e2e fixtures. Mechanical and large: it is the whole of slice 1's risk.
- **Rejected: `agent-browser` as the delivery engine.** It is a second vocabulary and a second
  snapshot numbering, its output would be translated into these message shapes, and the measured
  launch was the one sites blocked with `navigator.webdriver` true. It stays available through bash
  for ad-hoc work, as the prompt fragment says (`plugins/web/src/pod/browser-fragment.ts:9-10`).

## 8. Moving tabs

- **Only between tasks:** Mac → pod at a turn boundary when the Mac is gone or opens no channel;
  pod → Mac at a turn boundary or on an explicit `open` when the Mac answers. Never mid-action: the
  action in flight finishes or fails, and the move is recorded after it.
- **What moves:** every tab of the session whose place is the other one, with its committed history
  and top URL, and the jars it needs, applied before the first navigation. Each tab reloads.
  Half-filled forms are lost, which he accepted.
- **What he sees:** on the Mac the tab appears in the native Browser pane, in place, no new window
  and no dialog. In the web client the tab row shows a small `in the sandbox` marker while they are
  there; the live picture is §10, not this.
- **What the agent is told:** one line in the next tool result and no new event type, no turn start:
  `Tab tab-3 and 2 others moved to the Mac, because it came back. They reloaded, so refs are gone.`

## 9. Chrome in the pod

- **Who starts it: the daemon, as a session service.** `Xvfb :<n>` and one Chrome with an explicit
  free port (`--remote-debugging-port=0` turns `navigator.webdriver` on) in the workload cgroup
  (`docs/architecture.md:338-352`), so it is memory-capped and dies with a stop. The tool starts it
  on first use, not at boot; the agent never starts it through bash.
- **It runs as its own unprivileged user with Chrome's sandbox on.** Websites are not trusted, and the
  pod holds the repository and tokens. Tried in a pod on 2027-01-01: the renderer had its own user
  namespace and a seccomp filter, `navigator.webdriver` stayed false, and that user could not read a
  root-only key file or the daemon's environment.
- **Memory.** One browser process per session, not per tab; a few hundred MB inside the pod's 4 GB
  default (`apps/api/src/agent/AGENTS.md:34-36`), and the profile dies with the stop.
- **The image already has Xvfb**, as a dependency that `playwright install --with-deps chromium`
  pulls in (`infra/sandbox-image/Dockerfile:168`). Name it in the apt list, so a Playwright update
  cannot remove it.
- **Restart.** A pod restart, a sleep or a crash kills Chrome; the next action starts it again and
  re-applies the scope's jars before navigating. That is why the store must serve a cold start at any
  moment (the measured overnight pod restart). The binary is the image's pinned Playwright chromium
  (149; stable 159), so it moves with an image digest like every other tool
  (`docs/architecture.md:135-136`).
- **A handoff or pod restart mid-action is not work that must run once.** The action is one tool
  call, bounded at 60 s, and its result already says a failure may still have happened
  (`browser-tool.ts:44`). Nothing is queued or retried, so this feature ships **no `describeHandoff`
  scenario**: that rule is for work that outlives a turn, and Chrome is a world process whose death
  is invisible because the state is in the store. A fault spec checks the one real gap instead: a pod
  restart between acquire and the first action must leave a lease the next acquirer can sweep.

## 10. The live picture (later slice)

A cloud tab's live picture on web and iOS exists only to watch or step in: CDP `Page.startScreencast`
frames from the pod over the session's direct socket as ephemeral data (P7,
`docs/architecture.md:165-173`), input back on the same socket, no durable state, no record entry.
Off by default, one tab at a time, released when the viewer closes. It is a viewer, never the way he
uses a browser — the rejected "remote desktop" is a design where streaming _is_ the browser.

## 11. Security

- **At rest:** every revision sealed with `SecretCipherService` (`sealed-secret.ts:13-17`); keys stay
  in the tier file. Stopping a share deletes the rows rather than tombstoning them. **In transit:**
  the Mac link is a WebSocket over TLS with a bearer, and the new frames are ordinary frames on it;
  pod ↔ API is the daemon link with `DAEMON_TOKEN`. No cookie in a URL.
- **In logs, traces and transcripts:** sealed bytes only. The tool output names sites, counts and
  sizes (`docs/mac-browser-pane.md:66`); the merge line names cookie names. The test is that a
  transcript grep for a known cookie value finds nothing.
- **What a malicious page or an unshared site reaches:** nothing of another scope's jar, because a
  jar is read and applied per scope and a scope is closed at dot boundaries. A page cannot ask for a
  share; only the operator's answer creates a scope. The pod holds a jar for the lease plus the turn,
  deleted when the lease ends or the pod is retired.
- **Passkeys stay on the Mac**, where the authenticator is; the result says so instead of failing at
  the challenge. **One hole named, not fixed:** an agent with a shell can read the pod's profile
  directory, as it can read a `copySignIns` file today (`docs/mac-browser-pane.md:66`). Agents are
  trusted; websites are not.

## 12. Old Mac apps, new API, and rolling deploys

- **Old Mac app, new API.** The channel keeps `atlas-browser` and the `browser` method unchanged, so
  every call works as today. The store is gated on a capability the Mac announces when it opens the
  channel; without it `place` is always `mac`, sharing is off, and the description keeps today's
  wording.
- **New Mac app, old API.** The Mac keeps serving the old frames and may advertise a capability an
  old API ignores; it must never require a new frame to serve `browser`.
- **Order:** the API first, the Mac binary second, because a Mac binary cannot be rolled back. A
  deploy straddling them is safe: a scope written by a new instance is a revision the old one never
  reads, and old instances take the `place: mac` path. These are new tables, so it is two deploys
  like any schema change (`apps/api/AGENTS.md:210-220`): the migration alone first.

## 13. Slices

Each leaves `main` working, with tests and a live check. Slice 1 is three PRs: **1a** extracts the
engine with no behaviour change, **1b** runs it on Chrome in the pod, **1c** connects the tool.

**1 — a browser in the sandbox behind the same tool.** `packages/browser-engine` extracted from
`apps/mac/browser-*.js` with the `BrowserPage` port and the Electron adapter (no Mac behaviour
change); the daemon starts Xvfb and Chrome as a session service; the CDP adapter; the pod is chosen
for localhost and private hosts, and for `open` when the Mac opens no channel; `open` and `tabs` name
the place.
Tests: the engine suite against both adapters, a daemon spec that starts a page, a tool spec for the
localhost rule. Live check: with the Mac asleep, open the preview URL and a public site in the
sandbox, then snapshot, click and fill. _Afterwards:_ the agent browses while the Mac is asleep or
closed, and can use its own dev server.

**2 — a sleeping Mac says so, and a failure says why.** The `suspend` and `resume` reports (§3), one message per
cause instead of `BROWSER_UNAVAILABLE_MESSAGE` (`mac-browser-control.ts:126-127`), and the Mac's
`open-failed` reason in the result. Tests: each cause gives its own sentence; a Mac that reported `suspend` is not
available. Live check: reproduce the overnight shape — sleep the Mac, call `open`, read the reason,
wake it, call again. _Afterwards:_ a failure is readable from the transcript, and the rest of this
design has its foundation.

**3 — the store, one way, and sign-out everywhere.** The four tables and migration; sealing; the
settings group with §6's copy; the Mac push on `'changed'` with the debounce and the suspend and quit
flush; a pod session starting from the store; sign-out everywhere. No lease and no moves: a cloud
write is refused with `the cloud copy is read-only until the Mac side lands`. Tests: revisions and
the CAS head, the seal round-trip, the byte cap, an unshared `'changed'` writing nothing, a dirty
scope flushing on suspend, sign-out clearing every row and every live Mac profile. Live check: sign
in to Stripe on the Mac, share it once, start a cloud session with the Mac asleep, and be signed in.
_Afterwards:_ one sign-in on the Mac and the cloud is already signed in.

**4 — the other direction, the lease, and the move.** Cloud → Mac push; the cookie-level merge; the
lease with its epoch and the Mac's preemption; the place rules of §7; the move of §8; per-tab
`place`. Tests: the merge both ways, a stale commit keeping the Mac's value, a second session told
who holds the site, his own use preempting, a move keeping the tab id and invalidating refs. Fault
spec: a restart between acquire and the first action leaves no stuck lease. Live check: sign in to
GitHub on the Mac, let the cloud renew `_gh_sess`, wake the Mac and stay signed in; open the site on
the Mac mid-turn and watch the session hand it back. _Afterwards:_ one sign-in in both places, and he
is never blocked on his own Mac.

**5 — `localStorage` beside the cookies.** One `storageState` blob per scope, same revisions, the
settings copy updated. Tests: a round trip through CDP `DOMStorage`; a site that keeps its session
only in local storage. _Afterwards:_ an app that does not keep its state in cookies works too.

**6 — the live picture.** §10, web first, then iOS. Live check: watch a cloud tab from the web and
click once in it. _Afterwards:_ he can watch or step into a cloud tab from the web and the phone.

## 14. Product defaults

Dennis settled that he is never blocked on his own Mac. The rest are defaults to build with, and he
can change each one before its slice ships.
1. **He opens a held site on his own Mac mid-turn.** Recommend preempting at once; the session is
   told and re-acquires after the turn. The alternative is up to a minute of a Mac that ignores his
   click.
2. **One list of shared sites for every session, or one per project.** Recommend one list per
   operator. A project-scoped share is a second question per site and lets two projects disagree
   about one jar; it can become a field on the scope if it is ever needed.
3. **What `Sign out everywhere` does to a running session.** Recommend closing its tabs on those
   sites and dropping the jars, leaving the session running. The alternative turns a security action
   into a lost turn.
4. **How long the cloud keeps a shared sign-in the Mac has not confirmed.** Recommend 30 days from
   the last revision written or applied, then the scope is dropped and must be shared again. Forever
   is a stale credential nobody remembers; one day breaks a working setup after a holiday.

## 15. Riskiest assumptions, and the cheapest test of each

| Assumption                                                                                                                   | Cheapest test                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An ordinary Chrome under Xvfb inside a real pod, on the pod's IP, reports `navigator.webdriver` false and passes site checks | One pod script: start Chrome under Xvfb, attach a CDP client, load a protected site and a sign-in page, print `navigator.webdriver` and whether a challenge appeared |
| Cookies alone are enough beyond the two measured sites, over days, both directions                                           | One live check on `google.com` and one SSO site at 0 h and 48 h, Mac → cloud and back                                                                                |
| The engine runs over a raw CDP websocket with no load-bearing use of Electron-only APIs                                      | Extract the package and run the existing `apps/mac` e2e fixture against pod Chrome: click, fill, snapshot, dialog, drag                                              |
| The cookie-level merge never loses a fresher sign-in                                                                         | A spec with two holders, one overlapping and one disjoint, against a base revision, over every ordering                                                              |
| 15 s is long enough for a Mac that just woke and short enough to fail usefully                                               | Slice 2's live check at wake +1 s, +5 s, +20 s                                                                                                                       |
| A `session.cookies` `'changed'` bell catches every real sign-in flow, including a partitioned iframe                         | A live check on a partitioned-iframe sign-in with the push log open                                                                                                  |

## 16. What this could not establish

- **Whether `powerMonitor` reports `resume` on a dark wake.** How macOS shows such a wake to Electron
  is not tested. Slice 2's live check answers it.
- **Whether Google signs in from cookies alone.** Measured for Stripe and GitHub only, and Google is
  the assumption behind "it just works everywhere".
- **Whether Xvfb plus Chrome is stable for hours** on a 4 GB pod that also builds and tests (measured
  only as a one-shot launch), and **how many sites a real week shares**: both caps are sized from two
  measured jars, not from use.
