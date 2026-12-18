# Accessibility and reduced motion

Every effect in this skill must work without motion. Reduced motion changes presentation, never state, labels, focus or availability.

## The baseline

- WCAG 2.2 SC 2.3.3 is **AAA**, not AA. Interaction-triggered nonessential motion must be disableable. Supporting reduced motion is still a sound product default when targeting AA.
- Apple's HIG recommends replacing axis movement with fades, tightening springs, and avoiding blur-in and blur-out for Reduce Motion.
- Every animation must leave the final state understandable without motion, sound, color or haptics alone.
- Keep native buttons, labels, focus and state semantics. Hide decorative duplicate icons from assistive technology.
- Do not defer a mutation, navigation, focus change or error until an animation-completion callback.

## Web

```tsx
const rm = useReducedMotion();
<MotionConfig reducedMotion="user">{children}</MotionConfig>
```

`MotionConfig` disables transform and layout motion when the preference is on, but keeps other animations. Remove animated `filter`, masks and clip paths, stagger, parallax and decorative loops yourself; the blanket config does not do that. A direct state update or a short opacity fade is preferable.

Check for a reduced-motion path in every effect, then test with the OS setting on. Tailwind's `motion-reduce:` variants and a `prefers-reduced-motion` media query cover CSS transitions and `clip-path`.

## React Native

```tsx
value.value = withTiming(next, { duration: 160, reduceMotion: ReduceMotion.System });
value.value = withSpring(next, { stiffness: 500, damping: 35, mass: 1, reduceMotion: ReduceMotion.System });
```

Reanimated respects the system setting by default: `withTiming` and `withSpring` reach the endpoint immediately under reduced motion. Its `useReducedMotion()` hook reads the preference when the app starts and is not a live subscription. Prefer the animation-level `ReduceMotion.System`, and use `AccessibilityInfo` subscriptions if a custom JS branch must respond while the app stays open. The spring above is a starting value, not Reanimated's default.

Layout-affecting animation still needs a reduced-motion branch: `LinearTransition.duration(240).reduceMotion(ReduceMotion.System)`.

## Check before you call it done

- Normal and reduced motion, side by side.
- Rapid repeated input and reversal, plus held keys.
- Keyboard tab order, focus-visible, focus restoration and Escape.
- Long text, Dynamic Type and translated strings.
- Target bounds at the smallest supported width.
- Real latency and the error path, not a local stub.
- Frame stability on a slower device.

## Sources

- <https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html>
- <https://developer.apple.com/design/human-interface-guidelines/accessibility>
- <https://developer.apple.com/design/human-interface-guidelines/motion#Best-practices>
- <https://motion.dev/docs/react-accessibility>
- <https://docs.swmansion.com/react-native-reanimated/docs/guides/accessibility/>
