# Crossfade icons with a little blur

**What:** Overlap the outgoing and incoming icon in the same visual slot. A small transient blur bridges their different silhouettes. This is a small perceptual polish technique, not an instruction to blur interfaces.

**Use:** Play/pause, copy/check, menu/close, or another small user-initiated state substitution that would otherwise read as a glitch. Keep the button and its accessible name and state stable while only the decorative visual changes.

**Do not use:** For body text, error messages, persistent controls that must stay legible, large background regions, or frequent keyboard selections. Do not turn "blur the icon" into a `backdrop-filter` on the whole surface. Two half-visible icons must never become two accessible controls.

## Numbers

| Property | Value | Status |
| --- | --- | --- |
| Icon blur radius | 2 px | Published (Emil Kowalski) |
| Crossfade duration | 120–180 ms | Starting value |
| Press scale in the same demo | 0.97 | Published (Emil Kowalski) |

The blur example and the duration come from different contexts. Simultaneous overlap, little or no scale.

## Web sketch

The parent is a stable-size grid slot. The `aria-hidden` visual wrapper sits inside a correctly labeled button.

```tsx
<AnimatePresence initial={false}>
  <motion.span key={state} aria-hidden="true" style={{ gridArea: "1 / 1" }}
    initial={{ opacity: 0, filter: rm ? "blur(0px)" : "blur(2px)" }}
    animate={{ opacity: 1, filter: "blur(0px)" }}
    exit={{ opacity: 0, filter: rm ? "blur(0px)" : "blur(2px)" }}
    transition={{ duration: rm ? 0 : 0.15 }}>{icon}</motion.span>
</AnimatePresence>
```

## React Native sketch

Prefer an opacity crossfade on iOS. Current React Native documents only brightness and opacity filters on iOS; blur is Android-only, from Android 12. Do not paste CSS `filter: blur()` into a view and expect it to work.

```tsx
const oldStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
const newStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
progress.value = withTiming(next ? 1 : 0, { duration: 150, reduceMotion: ReduceMotion.System });
```

Stack both icon layers in one fixed slot, hide their decorative subtrees from accessibility, and expose the button state once.

## Reduced motion

Remove blur and scale. Use an instant substitution or a short opacity-only crossfade. Apple specifically says to avoid animating into and out of blurs under Reduce Motion. `MotionConfig` alone does not remove a filter animation.

## Sources

- <https://emilkowal.ski/ui/7-practical-animation-tips#7.-use-blur-when-nothing-else-works>
- <https://reactnative.dev/docs/view-style-props#filter>
- <https://developer.apple.com/design/human-interface-guidelines/accessibility>
