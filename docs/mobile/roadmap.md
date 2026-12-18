# Atlas iOS app roadmap

The iOS app (`apps/mobile`) is a native v2 client. It catches up with web one feature at a time,
one PR per feature. The daily mobile routine takes the first unchecked item, builds it and ticks it
in the same PR.

## Product contract

- **Native, not a web port.** Use iOS patterns: native-stack headers with large titles, sheets,
  context menus, swipe actions, SF Symbols where Expo exposes them.
- **Navigation.** A native tab bar (`expo-router/native-tabs`) with the four tabs: Sessions,
  Routines, Projects, Artifacts. Settings and sign-out open from the avatar button in every tab's
  header.
- **v2 only.** Use `@dltech/atlas-client` (stream, session follower, sessions feed) and the API
  through `@dltech/atlas-api-router`. Never import v1 (`@dltech/atlas-client/channel`, v1 tRPC
  namespaces such as `threads.*`).
- **The app presents; it decides nothing.** A rule that web and iOS both need (a status mapping, a
  grouping, a derived view) lives in `packages/client` or `packages/core`, and web uses it too.
- **Session states.** `sessionDisplayOf` in `packages/client/src/stream/session-display.ts` is the
  one mapping: Starting, Start failed (Retry), Working (Stop), Waiting for you, Idle, Parked, Failed.
- **Push.** Notifications go through the shared push port of the notifications feature. The app
  reports presence and registers its Expo token. It has no push logic of its own.

## Done for each feature

- A spec in a sibling `__tests__/` for every new rule; `bun test` passes in each touched package.
- Typecheck and Biome pass on touched files; no file over 300 lines; no comments.
- Live check on the Expo web bundle (`mobile` service in `.atlas/services.yaml`) against real
  sessions, at the viewports in `docs/mobile/devices.md`: the iPhone 18 Pro Max, and the iPhone Duo
  closed, open portrait and open landscape when the feature has a layout. The PR Testing section
  lists what was checked, with a screenshot of each viewport, and the result.
- Live check on an Expo iOS simulator (EAS Simulators, `simulator` profile in `apps/mobile/eas.json`)
  against the same session, opened on web beside it. Compare the two screens: every action and
  piece of information that web shows and the screen lacks is either built in the PR or added below
  as an unchecked feature. Then compare how they look: where the iOS screen looks worse than web
  in person (for example the iOS `ActivityIndicator` against the web spinner), fix it or add it
  below. The PR has the simulator and web screenshots side by side.
- One PR with a conventional title (`feat(mobile): …` for something new). CI green, merged.

## Features

- [x] Threads home: v2-only session list, shared session states, v1 removed
- [x] New session sheet: project, model, first message (`sessions.create`)
- [x] Session screen basics: streamed transcript, composer, header state, Stop, Retry, queued messages
- [x] Answer operator input: questions from `operator_input` and `operator_shell_input` (`operatorRequests.answer`)
- [x] Attachments: photos, camera and files in the composer (`media.presign/confirm`)
- Notifications: presence and Expo token on the shared push port
  - [x] 1. Presence: surface, open session and foreground on `notifications.reportPresence`
  - [x] 2. Expo token registration that always settles, retries on foreground and shows its
    outcome in Settings and PostHog (`push_registration`)
  - [x] 3. The iPhone registers an Expo device in production and receives a push (read the
    Settings row or the `push_registration` event, fix what it names)
- [x] Message actions on chat bubbles, as on web (`transcript-user-turn.tsx`): copy, edit a
  queued message, rewind, summarise up to here; and the time, which `SentAt` in
  `message-row.tsx` renders but Dennis does not see on the device. Copy, rewind, summarise and the
  time came in #3052 (the missing time was the `<eventId>#<n>` key of assistant entries); the
  queued bubble's Edit, Copy and Remove sit in its footer, as on web
- [x] Fold an ended turn behind one "Worked for" divider with the files summary, as on web
  (`apps/web/src/features/threads/data/turn-fold.ts`). Move the fold rule into `packages/client`
  first, so web and iOS share it.
- [x] Show the files a sub-agent changed on its ending notice, as web shows them on the sub-agent
  card. The host stamps `filesChanged` on `agent-ended`, `NoticeRow` carries it, and
  `FilesChangedSummary` draws it.
- Session actions
  - [x] 1. Archive and unarchive with a swipe on the session row (#3021), and Undo for 8 seconds
    after an archive, as web's toast does. Undo reopens the session when it was the open one
  - [x] 2. Withdraw a queued message: Edit and Remove in the queued bubble's footer
  - [x] 3. Long-press context menu on a session row with Archive or Unarchive, the iOS pattern
    beside the swipe action
  - [x] 4. Rename a session from the row's long-press menu, in the native iOS prompt, as web's row
    pencil does (`renameSession` in `packages/client/src/session/session-rename.ts`, through
    `sessions.command`)
  - [x] 5. Session details, as web's row info popover shows: run status, model, project, branch
    and the session's own pull requests. Details in the row's long-press menu opens a sheet
  - [x] 6. The rest of web's row popover in the Details sheet: "Teammate of", the teammates, the
    pull requests from other sessions, and each pull request's state and check counts ("merged,
    14 passed") where the sheet shows only the glyph. Each teammate row carries its own pull
    request; web's "Pull requests from other threads" stays empty for v2 sessions, because the
    v2 row thread carries no linked pull requests
- [x] Session Details card: the info button opens a floating card with web's Details sections
  (usage, pod, todo, pull requests, context files, subscriptions, services, sub-agents and
  background shells)
- [x] Model and effort per session: the session composer's model, effort and fast controls send
  `model-set` (`session-model-controls.tsx`)
- Changes, files, terminal and browser stay on web and Mac only (Dennis, 2026-12-02, #3418). iOS
  has the session Details pane only
- Pod controls
  - [x] 1. Sleep and wake from the Details card's Pod section
  - Keep awake: web has no such control. `holdPod` is only the heartbeat of the Files and Terminal
    tabs, which stay on web and Mac
- [x] Sub-agents and teammates: a spawn row and an ending notice open the sub-agent transcript;
  the Details sheet opens the parent and each teammate session. Web does not link a teammate's
  spawn row either
- Projects tab
  - [x] 1. The project list: avatar, repository and last update, a tap starts a session in the
    project, the gear and the long-press menu open its settings
  - [x] 2. New project, as web's New project dialog: source, repository, details and secrets
    (`projects.create`). A `folder.badge.plus` bar item on the Projects tab opens one form in a
    modal; the repository, branch, value and `.env` screens push inside it. The rules are shared
    with web in `packages/client/src/settings/new-project`
- [x] Sidebar order, as web and Mac have it: projects in the same order in every client, each
  project's sessions in creation order, oldest first. A project move is saved on the account and
  reaches the other open clients (`projects-changed` on the sessions feed; the order rules are
  `sidebarGroupsOf`, `sortSidebarSessions` and `sidebarProjectMove` in
  `packages/client/src/stream`, shared by web, the TUI and iOS). A project header's long-press menu
  opens Reorder projects, where a touch and hold drags a project (`reorder-projects-screen.tsx`).
  Sessions are neither draggable nor pinnable: v2 has no pin API, and the row's `pinnedAt` stays
  unset (optional in `packages/wire/src/session-wire.ts`)
- [x] Offer Comfortable and Compact session rows, as the sidebar view options do on web and Mac.
  A `slider.horizontal.3` menu in the Sessions bar picks the density, and the choice is stored
  on the device (`atlas-sidebar` kv, `sidebar-density`). Compact shows one line: the status, the
  branch or pull request glyph, the title and the routine mark. The density rule and its choices
  are `ESidebarDensity`, `sidebarDensityOf` and `SIDEBAR_DENSITY_CHOICES` in
  `packages/client/src/stream/sidebar-density.ts`, shared with web
- The Sessions title after the project reorder sheet closes: not reproducible on main (2026-12-18,
  iPhone 18 Pro Max simulator, iOS 27.2, two projects). The title stayed at its full 70 pt width
  through about 20 openings closed with Done, a slow and a fast swipe down, a drag before the
  close, and an open search field. Add it back with a screenshot and the steps if it shows again
- Routines tab
  - [x] 1. The routine list, grouped by project as web's sidebar list: name, schedule and next
    run line, and the working, idle, skipped or off word (`@dltech/atlas-client/routines`, shared
    with web). The row's long-press menu has Run now, which opens the new session, and Pause or
    Resume
  - [x] 2. Routine detail, as web's `routine-detail.tsx`: schedule, next run, project, model, the
    prompt, the current run and the recent runs (`routines.runs`), each run opening its session.
    A tap on a routine row pushes it. The recent runs sit above the prompt, because a long prompt
    would push them off the screen. The model line and the current run come from
    `routineModelLineOf` and `routineCurrentRunOf` in `packages/client`, shared with web
  - [x] 3. Delete a routine from the detail screen and the row menu, with a confirmation. Delete
    routine in the detail's Actions and a destructive Delete in the row's long-press menu ask in
    an iOS alert; the detail pops back to the list after the delete
  - [x] 4. Create and edit a routine in a modal form: name, project, schedule text with a time
    zone, model and prompt. The draft, schedule picker, preview and save rules moved from web into
    `packages/client/src/routines` (`routine-draft.ts`, `routine-schedule-fields.ts`,
    `routine-schedule-preview.ts`), and web uses them. A `plus` bar item on the Routines tab opens
    the modal; Edit sits in the detail bar, the detail's Actions and the row's long-press menu. The
    schedule rows (Repeat, On, At, How often) sit under the "When" sentence, and the time of day
    is a native SwiftUI time picker
  - [x] 5. Live state: a row turns to working and the list refreshes when a run starts or
    settles, as web's `useRoutineRunWatch` does. The list and the detail follow the live sessions
    feed, and `createRoutineRunWatch` in `packages/client/src/routines/routine-feed.ts`, shared
    with web, names the routines to reload. A live reload keeps the rows in place, with no spinner
  - [x] 7. Run now records its run, as a scheduled run does: `lastSessionId`, `lastRunAt` and a
    `RoutineRun` row, without moving the next run. `runRoutineNow` on the control plane
    (`packages/control/src/routine-ops.ts`) writes all three in the session's transaction, so on
    web and iOS a run-now row turns to working and the run shows in Recent runs
  - [x] 8. Search the routines: a native search button (`headerSearchBarOptions`,
    `integratedButton`) on the Routines tab keeps the routines whose name, or whose project's
    name, holds the text (`searchRoutineGroupsOf` in `packages/client/src/routines`). Web has no
    routine search: its search palette finds sessions and projects only
  - [x] 6. Group headers as web's: the routine count beside the project name, and a tap that
    folds the group and keeps it folded. The fold is stored on the device (`atlas-sidebar`
    kv, `collapsed-routine-groups`), and a search opens a folded group to show its matches
    (`routineGroupOpenOf` in `packages/client/src/routines`, which web uses too)
- [x] Artifacts tab: the list, the artifact detail and the data value editor
- [x] Services and previews: the Details card lists services with Stop, Restart, Open preview and
  the service log
