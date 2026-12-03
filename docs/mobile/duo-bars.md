# Native bars on the iPhone Duo

Where iOS puts the native header, its buttons, the tab bar and the status cluster on the iPhone
Duo, and how to ask for a button in a given place. The layout facts were measured with the Layout
lab (Settings > Labs > Layout lab) on an iPhone Duo (`iPhone19,4`, iOS 27.2.1) running a build from
Xcode 27.1 with the iOS 27.1 SDK, on 2026-12-01. The rules come from Apple, linked under Sources.

## What iOS does in each pose

| Pose           | Window  | Header bar                       | Bar buttons                | Status cluster                      |
| -------------- | ------- | -------------------------------- | -------------------------- | ----------------------------------- |
| Closed         | 466×678 | 382 pt wide, stops at the column | In the right column        | Top of the right column             |
| Open landscape | 951×669 | 867 pt wide, stops at the column | In the right column        | Top of the right column             |
| Open portrait  | 669×951 | Full width (669), horizontal     | In the bar, left and right | Top right, over the bar (144×82 pt) |
- **The right column** is 84 pt wide (Apple calls it the vertical bar; `verticalBarEdge` is
  `trailing`). From top to bottom it holds the status cluster, the back button, the leading and
  trailing bar buttons in order, a gap, and the tab bar. `SideInsetFrame`
  (`apps/mobile/src/layout/side-inset-frame.tsx`) keeps our screen content out of it, not the bar.
- **A bar takes part only at the column edge.** iOS integrates bar items only for a bar that it
  owns and that reaches the column. A stack wrapped in `SideInsetFrame` is 84 pt short of the
  edge, so UIKit leaves its items in the top bar. That is why the Layout lab bar, which is not
  padded, moved its buttons into the column, while the session and the sessions list, whose stacks
  were wrapped, kept theirs in the top bar (measured 2026-12-01). Our stacks now pass
  `screenLayout={ContentSideInsetLayout}` and pad the content inside the screen instead.
- **Only the title pill stays in the top bar** when closed and in open landscape, because it is a `custom` item and custom views stay horizontal. Every icon button moves to the column. The session screen is the exception: its title is UIKit's own `titleView`, so it stays in the top bar and is sized by UIKit. That pill carries its own Sessions control and stays one horizontal group in every pose.
- **Open portrait has no column** (`verticalBarEdge` is `none`). The status cluster is an active
  occlusion region at the top right. The window safe area (right 0) and the bar's layout margins
  (20 pt a side) do not include it. UIKit ends the trailing buttons before it on its own.
- **The status cluster changes size.** It grows with a call, music or another Live Activity. Read it
  live; never use the 144 pt as a constant.
- **The fold** is an inactive division region when the phone is flat (horizontal at y 455 in open
  portrait). The inner camera is an inactive occlusion region. Neither touches the header.

## Asking for a button in a place

Use these names when asking for a button. The column placement is iOS's choice for each pose; we
choose only the group and the order.

| Where you want it                                 | How                                                                                                  |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Header left; column top, after Back               | `unstable_headerLeftItems`, an SF Symbol `button` item                                               |
| Header right; column, after the leading items     | `unstable_headerRightItems`, an SF Symbol `button` item                                              |
| Always in the top bar, never in the column        | A `custom` item (it stays horizontal), sized with `FittedLeadingTitle`                               |
| Column bottom, with the tab bar                   | A tab (`NativeTabs` trigger), or a bottom toolbar item (`Stack.Toolbar placement="bottom"`)          |
| Keep the bar horizontal on one screen (no column) | `<StatusBar verticalBarBehaviorIOS="disabled" />` from `expo-status-bar` while the screen is mounted |
| Last to be hidden when the bar runs out of room   | `visibilityPriority: 'high'` on the item                                                             |
- Order inside a group is the array order. In the column, leading items come before trailing ones.
- A title-only button (no icon) stays horizontal, so in the column it is wider than the column.
  Give every bar button an SF Symbol.
- Apple has more controls that react-native-screens 4.30 does not pass through yet:
  `pinnedTrailingGroup` (a prominent action pinned right after Back), `axisBehavior =
  .verticalPreferred` (a custom view that may go vertical) and `verticalBarCompressionBehavior`
  (whether the toolbar or the tab bar gives way first). Using one needs a patch, as
  `patches/expo-router@58.0.30.patch` does for `visibilityPriority`.
- There is no API to put a button in a chosen slot of the column. Apple asks apps not to override the
  placement.
- `Stack.Toolbar placement="bottom"` and `verticalBarBehaviorIOS` are not used in the app yet.
  Check them in the Layout lab before relying on them.

## Sizing something in the header

Size header content from UIKit's own numbers, never from the window width. On the Duo the window
width overstates the room in every pose.
- `BarRoomProbe` (`apps/mobile/modules/bar-room`) sits inside the title, reads the enclosing
  `UINavigationBar`, and reports its width, layout margins, safe area and the active occlusion
  regions that overlap it. It reports again on every bar layout and when a reserved region changes.
- `fittedTitleWidthOf` (`apps/mobile/src/navigation/header-leading.ts`) takes, on each side, the largest of margin, safe area and occlusion, then subtracts one button slot per other bar button and the glass inset. A slot is the 48 pt glass button plus the 12 pt gap UIKit keeps between bar items, both measured in the Layout lab on the open Duo on 2026-12-02 (`HEADER_BUTTON_WIDTH`, `HEADER_ITEM_GAP`); with a 52 pt slot the filled session pill ended exactly at the Details button and UIKit moved it into the "…" menu even for a short title. Until a bar of the same width reports its room, the first frame is `HEADER_TITLE_MIN_WIDTH` (120 pt), never a room measured on another bar width.
- A `custom` item cannot be squeezed by UIKit (react-native-screens gives it required compression
  resistance), so an item that is too wide moves to the "…" menu, where a custom view shows
  nothing. That is why the cap must never exceed the room.
- The session screen defaults to the `measured` layout. With a Duo side column (folded or landscape) that is a `custom` leading item (`FittedLeadingTitle`, `apps/mobile/src/navigation/fitted-leading-title.tsx`) sized from the reported room. In open portrait it is the stretched title-slot pill described in the next bullet. The other three layouts always put the title in UIKit's title slot (`nativeSessionHeaderOptionsOf`, `apps/mobile/src/thread/session/native-session-header-options.ts`). A content-sized pill there (`native`, `inline`) is centred, and capping its width keeps it centred, so it can sit under the status cluster. A stretched pill (`stretched`, and `measured` in open portrait) instead fills the title box from the leading edge and ends `titleSlotTrailingInsetOf` before the trailing margin, so it clears Details and the cluster. Details (`info.circle`) is a native SF Symbol button item in `unstable_headerRightItems` in every layout, and the Sessions (`sidebar.left`) control is inside the pill. The title carries its branch or pull request line and link inside that native view. The pill is our `GlassSurface` (`apps/mobile/src/thread/components/session-title-glass.tsx`), not the bar's own background. In a title-slot layout it asks to stretch across the title box with its content left-aligned; whether UIKit stretches it in every Duo pose is not verified on a device yet, and if it does not, the pill falls back to its content size.
- Settings > Labs > Header lab picks one of four session-header layouts while the app runs: `native` (content-sized pill, Sessions as a separate native item), `inline` (Sessions inside a content-sized pill), `stretched` (Sessions inside a pill that asks to span the bar) and `measured` (the default: the leading custom pill that fills the room it measures when the Details button sits in the Duo column, folded or landscape; in open portrait, where Details sits in the bar, a stretched title-slot pill that ends `titleSlotTrailingInsetOf` before the bar's trailing margin, because a fixed-width custom item there moved into the "…" menu on device even after its width was corrected). Each entry says that the three title-slot layouts are centred and can sit under the status cluster, while `measured` ends before it. The screen also prints the last reported bar room, with its bar width, leading and trailing margin, safe area and occlusion per side, which every reporting header updates, this screen included (`BarRoomProbe`), and the width the measured pill would take at one other bar button; a trailing occlusion of 0 means the bar did not report the cluster. A second section, Session pill on screen, prints the left and right edge and width the last title-slot pill landed at (`SessionPillFrameProbe`, `measureInWindow`) and its gap to the bar's end, so a placement bug can be read off the phone instead of guessed. The choice is stored on the device (`apps/mobile/src/labs/header/session-header-layout.ts`) and read with `useSyncExternalStore`, so it needs no sign-in and cannot flash on the first frame. Switching between a title-slot layout and `measured` swaps which native structure carries the title, so it can need leaving and reopening the session. This is temporary: the losing variants are deleted once one is chosen.
- The lab and a fold both change which keys the session header sets, and expo-router's `Stack.Screen` merges every new options object into the previous one (`useNavigationCache` spreads `...previous, ...next`), so a key the new layout omits keeps its old value. `sessionHeaderOptionsOf` therefore sets every header key it controls on every render (`headerTitle`, `headerLeft`, `headerRight`, `unstable_headerLeftItems`, `unstable_headerRightItems`), clearing the ones a layout does not use. Without that, unfolding the Duo kept the folded leading pill next to the open-portrait title, and switching away from `native` kept its Sessions button.

## Measuring a new case

Open Settings > Labs > Layout lab in the pose you care about. The overlay draws the status bar
(red), occlusion regions (orange), divisions (blue), the bar and its margins (green), the window
safe area (yellow), our side column (purple) and our title cap (cyan). The test buttons 1 to 4 show
where leading and trailing items land. Copy as JSON gives every number; record what you learn here.

## Sources

- [HIG: Designing for iPhone Duo](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo)
- [Preparing your app for iPhone Duo](https://developer.apple.com/documentation/technologyoverviews/preparing-your-app-for-iphone-duo)
- Apple Tech Talks [111461](https://developer.apple.com/videos/play/tech-talks/111461) (SDK
  behaviour, safe areas) and [111462](https://developer.apple.com/videos/play/tech-talks/111462/)
  (which bars and items go vertical, order, `axisBehavior`, `visibilityPriority`)
- [UIView.ReservedRegion](https://developer.apple.com/documentation/uikit/uiview/reservedregion)
- [Expo: Supporting iPhone Duo](https://expo.dev/blog/supporting-iphone-duo)
