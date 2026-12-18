# Reveal with masks

**What:** Reveal content through a changing clipping region instead of scaling the content itself. Text and icons keep their proportions while a surface appears to open or slide from a meaningful boundary.

**Use:** A menu expanding from its trigger, a disclosure panel, a short text transition clipped inside its line box, a contained image reveal. A rectangular overflow clip is often enough; reserve complex masks for a real visual need.

**Do not use:** For scroll-jacking, repeated entrance theatre on every list row, clipping focus rings, hiding essential information until a long animation finishes, or leaving invisible links keyboard-focusable. A mask is not semantic hiding. Do not clip the shadows that communicate elevation.

## Numbers

| Property | Value | Status |
| --- | --- | --- |
| Material legacy short durations | 50, 100, 150, 200 ms | Published, legacy |
| Reveal duration | 180–240 ms | Starting value |
| Shape | `inset()` clip, ease-out | Starting value |

No reviewed primary source prescribes a universal mask distance, duration or radius.

## Web sketch

```tsx
<motion.div initial={{ clipPath: rm ? "inset(0)" : "inset(0 0 100% 0)" }}
  animate={{ clipPath: "inset(0 0 0% 0)" }}
  transition={{ duration: rm ? 0 : 0.2, ease: "easeOut" }}>{content}</motion.div>
```

Use the same basic shape at both endpoints. Motion animates CSS values and mask-image; CSS Masking defines the clipping behavior. A CSS utility alternative is an `overflow-hidden` wrapper around a translated child; in Tailwind use a scoped `motion-reduce:transition-none` and remove the child's transform under reduced motion.

## React Native sketch

`measuredHeight` is the full inner content height; the content stays laid out at its natural width.

```tsx
const clipStyle = useAnimatedStyle(() => ({ height: height.value, overflow: "hidden" }));
height.value = withTiming(open ? measuredHeight : 0, { duration: 200, reduceMotion: ReduceMotion.System });
<Animated.View style={clipStyle}>{content}</Animated.View>
```

This is a layout-affecting rectangular reveal, not a GPU-only transform. Measure variable text sizes; do not guess heights. Hide the collapsed subtree from accessibility and focus as the disclosure primitive requires, and keep the trigger's expanded/collapsed state correct.

## Reduced motion

Set the final clip or height immediately, with no sweep. Open/closed state and focus behavior stay identical. Do not assume `MotionConfig` treats clip-path as transform motion, because it does not.

## Sources

- <https://m3.material.io/styles/motion/transitions/transition-patterns>
- <https://drafts.csswg.org/css-masking/#propdef-clip-path>
- <https://motion.dev/docs/react-animation>
- <https://motion.dev/docs/react-accessibility>
