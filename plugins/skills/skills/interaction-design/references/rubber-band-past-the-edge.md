# Rubber band past the edge

**What:** At a gesture boundary, keep tracking the finger with increasing resistance, then return to the legal range on release. This says "you reached the end" instead of "the app froze."

**Use:** Native scroll boundaries, bounded dragging, a custom draggable sheet or card. Keep direct finger tracking in the legal range, and spring only the release and settling. Apple demonstrates rubberbanding as a soft boundary signal in "Designing Fluid Interfaces" at 17:01.

**Do not use:** For every tap, for unconstrained content, as an extra effect on top of native scroll bounce, or to hijack page scrolling. A gesture that performs an action needs a keyboard or button alternative. Avoid uncontrolled oscillation, and never let a destructive action commit only because the finger passed a distance threshold.

## Numbers

| Property | Value | Status |
| --- | --- | --- |
| `dragElastic` range | 0–1, example 0.1 | Published (Motion setting, not Apple's coefficient) |
| Settling spring | stiffness 500, damping 35 | Starting value |

Apple publishes no universal overscroll spring. Tune on a real device.

## Web sketch

A bounded draggable object, not the page scroller. It still needs a button or keyboard equivalent.

```tsx
<motion.div drag="x" dragConstraints={{ left: 0, right: 300 }}
  dragElastic={rm ? 0 : 0.1} dragMomentum={!rm}
  dragTransition={{ bounceStiffness: 500, bounceDamping: 35 }} />
```

## React Native sketch

For real scrolling, prefer the native scroll view over a Reanimated simulation. For a custom drag, use the gesture library's continuous update handler while the finger is down, then clamp and spring on release.

```tsx
<ScrollView bounces={!rm} overScrollMode={rm ? "never" : "auto"} scrollsToTop={false}>{content}</ScrollView>
x.value = withSpring(clamp(x.value, 0, 300), { stiffness: 500, damping: 35, mass: 1, reduceMotion: ReduceMotion.System });
```

The two lines are separate options; do not combine them on one scroller. `bounces` is iOS-only and `overScrollMode` is Android-only, and they do not promise identical physics. Keep the props the app requires on every scroll view; Atlas's `apps/mobile` requires `scrollsToTop={false}`.

## Reduced motion

Keep the essential finger-controlled movement and ordinary scrolling. Remove decorative overshoot, bounce and post-release oscillation. A clamp plus an edge affordance is enough. WCAG treats essential scrolling and the extra motion caused by scrolling differently.

## Sources

- <https://developer.apple.com/videos/play/wwdc2018/803/?time=1021>
- <https://motion.dev/docs/react-drag>
- <https://rauno.me/craft/interaction-design#responsive-gestures>
- <https://reactnative.dev/docs/scrollview>
- <https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html>
