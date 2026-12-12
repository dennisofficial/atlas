# apps/mobile

The iOS app must feel like a real iOS app, not a web page inside an iOS shell. Use the native
component for a job whenever expo-router or react-native-screens has one. Build a JS version only
when no native one exists, and say why in the PR.

Native first does not mean the stock iOS look everywhere. Where a stock control looks worse than
the Atlas design, use the Atlas one. Loading uses `Spinner` from `@dltech/atlas-ui-native` (the
web spinner), never `ActivityIndicator`.

## Native first

- **Navigation bar:** every screen uses the native stack header. That includes a full-screen
  modal and a screen whose content runs under the bar (`headerTransparent: true`). Do not draw a
  custom `header`, and do not float a JS row of buttons over the content instead of a bar. Only
  the native bar gets these from iOS: its place in the iPhone Duo status strip (top in open
  portrait, beside the clock), safe areas, rotation and the glass style. A JS row has to compute
  them again and gets them wrong (#3024 floated one in the photo viewer; it sat under the Duo
  strip and stuck at the old orientation after a rotation). iOS always centres `headerTitle`, and
  `headerTitleAlign` does nothing on iOS. For a leading title, use `leadingHeaderOptionsOf`
  (`src/navigation/header-options.tsx`), which places the title as a `custom` item in
  `unstable_headerLeftItems`. Its `titleButtons` counts every other bar button on the screen.
  `HEADER_EDGE_SLACK` covers the bar margins (16 pt a side) and the glass inset (8 pt) with a few
  points to spare, and is the width used where only a bar width is known. Every header keeps
  that estimate for its first frame, then `BarRoomProbe` (`modules/bar-room`) reports the real bar
  width and margins, and `fittedTitleWidthOf` sizes the title from the largest of margin, safe area
  and occlusion on each side (in open portrait the Duo
  status cluster is an occlusion region only). With too little room, iOS moves every bar item into
  one overflow "…" menu. Where iOS puts each bar item on the iPhone Duo, and how to ask for a
  button in a given place, is in `docs/mobile/duo-bars.md`. Read it before placing a bar button.
- **Hiding the bar on a live screen:** a modal (`fullScreenModal`, `modal`) that shows a header
  renders its content inside a nested native stack (`isHeaderInModal`,
  react-native-screens `ScreenStackItem.tsx:101`). Toggling `headerShown` there swaps that tree and
  remounts the content, so its state, scroll and zoom reset. To hide and show the bar with the
  native animation, give the modal its own `Stack` (`_layout.tsx`) with `headerShown: false` on
  the modal and toggle `headerShown` on the screen inside it, as `src/app/(app)/photo/` does.
- **Bar buttons:** use native bar button items (`unstable_headerLeftItems`,
  `unstable_headerRightItems`) with SF Symbols. Then iOS 26+ gives them the glass style. Use a
  React Native button in the bar only as the non-iOS fallback.
- **Leading title:** give the title item `visibilityPriority: 'high'`. On iOS 27 a bar that runs out
  of room moves low-priority items into a "…" overflow menu, and a custom view shows nothing there.
  expo-router 58 drops the prop for a `custom` item, so `patches/expo-router@58.0.30.patch` passes
  it through. Keep the patch, or confirm upstream passes the prop, when expo-router is upgraded.
- **Session title:** the session screen is the exception to the leading pill. Its title sits in UIKit's own title slot (`nativeSessionHeaderOptionsOf`, `src/thread/session/native-session-header-options.ts`), which centres it. A React title view keeps its full text width there, so the pill caps itself at `centredTitleWidthOf` (`src/navigation/header-leading.ts`) from the pane width alone, and the title truncates. The pill is a glass capsule (`SessionTitleGlass`, `src/thread/components/session-title-glass.tsx`), and the title carries its branch or pull request line and link inside it. Sessions (`sidebar.left`) and Details (`info.circle`) are native SF Symbol items in `unstable_headerLeftItems` and `unstable_headerRightItems`. Two placements lost on the device and must not be retried: a fixed-width `custom` leading pill moved into the "…" menu in open portrait, and a stretched title-slot pill ran under Details and the status cluster. `nativeSessionHeaderOptionsOf` sets every header key it controls on every render, clearing the ones it does not use, because expo-router merges each new options object into the previous one. Every other header keeps the leading pill.
- **Header taps:** from iOS 27 on iPhone, a tap anywhere on the native bar scrolls the screen's
  scroll view to the top, a tap on a header button included (facebook/react-native#56061). The
  only fix that holds on the iPhone Duo is `scrollsToTop={false}` on the scroll view itself, so
  every `ScrollView`, `FlatList` and `SectionList` in the app and in `ui-native` sets it, and
  `src/__tests__/scroll-to-top.spec.ts` fails on one that does not. Never remove it. The cost is
  that a status-bar tap no longer scrolls any list. Two header-side fixes did not stop the scroll
  on the Duo, so do not add them again: react-native-screens' `ScrollToTopGuard` (#3147) and a
  `UIControl` overlay from `react-native-touch-control` (#3157).
- **Back:** the native back button and the swipe-back gesture. Do not add a JS back button on iOS.
  A pushed screen (Settings, Sub-agent, Project settings) uses `pushedHeaderOptionsOf`: the native
  back button followed by the same glass leading title as the tab screens.
- **Search:** use `headerSearchBarOptions` with `placement: 'integratedButton'` on a screen that
  has a native bar, so search is a round bar button that expands into the field. Keep the JS
  `SearchField` only where there is no native bar, for example the sessions panel inside a session.
  On iOS 27 the close button beside that field empties it without calling any search bar delegate,
  so neither `onCancelButtonPress` nor `onChangeText` fires and the list stays filtered by a hidden
  query (software-mansion/react-native-screens#5075). `patches/react-native-screens@4.30.1.patch`
  reports the emptied text from `didDismissSearchController:`, as upstream #5128 does. Keep the
  patch until a react-native-screens release carries that fix.
- **Tabs:** the four destinations are `NativeTabs` triggers under `src/app/(app)/(tabs)/`. Each tab
  root is its own `Stack` (`TabRootStack`, `src/navigation/tab-root-stack.tsx`) with
  `animation: 'none'` and no back button, so only a nested page slides in. Settings is pushed from
  the avatar button in every tab's header, and a tab bar holds destinations only.
- **Scroll edge effect:** iOS 26+ attaches the bar's scroll edge effect to the first scroll view it
  finds when the screen opens. Render the list from the first frame. Show loading, error and empty
  states inside the list, and never in a view that the list replaces later.
- **Glass bars:** on iOS 26+ every bar is transparent and content scrolls under it. Set bar
  colours through `barHeaderOptionsOf` (`src/navigation/glass-header.ts`), never a plain
  `headerStyle.backgroundColor`, which makes the bar opaque. A scroll view under the bar uses
  `contentInsetAdjustmentBehavior="automatic"`, not a top padding: the edge blur and the rest
  position after a rotation both come from the native inset.

## Layout

- Safe areas come from `react-native-safe-area-context`. Never hard-code a status bar or notch size.
- On iPhone Duo the native tab bar sits in the system column on the right. iOS places the bar but
  does not keep screen content out of the column, so `SideInsetFrame`
  (`src/layout/side-inset-frame.tsx`) pads it by `sideColumnInsetOf` (`src/layout/posture.ts:12`).
  It pads the screen content and never the `Stack`: each tab's `_layout.tsx` passes
  `screenLayout={ContentSideInsetLayout}`, which sits inside the native screen, so the native header
  reaches the column edge while every screen's content (list, transcript, composer, empty state)
  stops at it. A frame wrapped around a `Stack` leaves the bar 84 pt short of the column, and then
  iOS keeps every icon item of that bar in the top bar instead of moving it into the column
  (`docs/mobile/duo-bars.md`). So never wrap a `Stack`, the `SessionsDrawer` or `NativeTabs` in a
  frame: the drawer sizes itself from `useContentWidth` (`src/layout/use-content-width.ts`), which
  reads the window insets, and the root stack keeps `screenLayout={SideInsetLayout}`, which skips
  `(tabs)` and the screens that pad themselves. Do not add right padding on a single screen, and do
  not draw a bar of your own there. Width-dependent layout measures the padded width, not the
  window.
- A `fullScreenModal` draws over the tab bar and its column. It wraps itself in its own
  `SafeAreaProvider` so its insets follow the window while it is open, and pads itself by
  `sideColumnInsetOf` of those insets. See `src/app/(app)/photo/index.tsx`.
- The check viewports, the Duo included, are in `docs/mobile/devices.md`.

## Shipping

- Merging to `main` ships the app. The EAS Production workflow (`.eas/workflows/production.yml`)
  publishes an OTA update when a store build with the same fingerprint exists, and otherwise makes a
  native build for TestFlight. Do not check fingerprints or run `eas update` by hand, and do not
  avoid a native change to keep a change OTA-only.
- The app and its local modules (`modules/*`) target iOS 26.0 (`expo-build-properties` in
  `app.config.ts` and each podspec). Call an API from iOS 26 or older directly. Guard only a newer
  API with `#available`.
- Production runs on `main` share one concurrency group. The running one always finishes, only the
  newest later run waits for it, and the runs in between are canceled. A run that waits sees the
  build the run before it made, so a burst of merges makes one native build, not one per merge.
- The fingerprint does not see a bun patch on its own: it hashes a dependency's `package.json`,
  not the patched files. `fingerprint.config.js` adds `patches/` to it, so a patch to native code
  makes a native build. #3182 shipped its native patch as an OTA update before this, and the patch
  never ran.
- Every `expo export` (and so the workflow's `eas update`) needs `EXPO_NO_BUNDLE_SPLITTING=1`.
  Without it, @expo/cli 58 renames the split chunks of a DOM component (`'use dom'`) to their md5
  hashes but keeps the old names in their `requires`, and the export fails with `Asset not found:
  _expo/static/js/web/__common-<hash>.js`. The native bundle does not split, so the flag changes
  only the DOM bundles.
- `eas/posthog_upload_sourcemaps` reads `dist/_expo/static/js/ios` only. A DOM component also
  exports a web bundle, and its map carries a debug id but no `x_hermes_function_offsets`, so
  posthog-cli's Hermes upload stops on it with `Map is not a hermes sourcemap`.
- Bun tests, `tsc` and `expo export` do not run the bundle, and the bundle can still crash at
  launch: React Native sets `window` and a `navigator` that Node does not, so a library that probes
  the browser at import can throw only on the device (#3428). The `mobile-hermes` CI job loads every
  route module of the exported iOS bundle in a Hermes VM and draws a formula. To run it locally,
  build the VM once with `scripts/hermes-check/build-vm.sh "$(bun scripts/hermes-check/check.ts
  --hermes-tag)" <dir>` (needs cmake, ninja and libicu-dev), then run
  `bun scripts/hermes-check/check.ts --vm <dir>/hermes`. A route that prints `ROUTE FAIL` would
  crash expo-router at launch with `Cannot read property 'ErrorBoundary' of undefined`.
- MathJax loads on the first formula (`src/thread/math/math-svg.ts`), never at import, and a
  failure falls back to the LaTeX source. Its browser probe `util/context.js` is swapped for
  `src/thread/math/mathjax-context.ts` in `mathjax-resolver.js`.
