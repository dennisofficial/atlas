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
- **Only the title pill stays in the top bar** when closed and in open landscape, because it is a `custom` item and custom views stay horizontal. Every icon button moves to the column. The session screen is the exception: its title is UIKit's own `titleView`, so it stays in the top bar and is sized to its content by UIKit. Its Sessions and Details controls are icon items, so they follow the column rules like any other button.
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
- The session screen puts its title in UIKit's title slot (`nativeSessionHeaderOptionsOf`, `apps/mobile/src/thread/session/native-session-header-options.ts`), so iOS centres it. UIKit does not pass its free width to a React title view, so the view keeps its full text width and never truncates on its own; the pill caps itself at `centredTitleWidthOf` (`apps/mobile/src/navigation/header-leading.ts`), the pane width less one button slot and half the edge slack on each side, and the title ends in an ellipsis. The cap comes from the window size alone, so it follows a fold or rotation; it does not see the open-portrait status cluster, so a long title can still sit under the clock. The pill is a capsule in our `GlassSurface` (`apps/mobile/src/thread/components/session-title-glass.tsx`), not the bar's own background, and carries the branch or pull request line and link. Sessions (`sidebar.left`) and Details (`info.circle`) are native SF Symbol items in `unstable_headerLeftItems` and `unstable_headerRightItems`. Two placements lost on the device and must not be retried: a fixed-width `custom` leading pill moved into the "…" menu in open portrait, and a stretched title-slot pill ran under Details and the status cluster. Every other header keeps the leading pill sized by `fittedTitleWidthOf`.
- A re-render changes which keys the session header sets, and expo-router's `Stack.Screen` merges every new options object into the previous one (`useNavigationCache` spreads `...previous, ...next`), so a key the new options omit keeps its old value. `nativeSessionHeaderOptionsOf` therefore sets every header key it controls on every render (`headerTitle`, `headerLeft`, `headerRight`, `unstable_headerLeftItems`, `unstable_headerRightItems`), clearing the ones it does not use.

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
