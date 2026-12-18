# Acknowledge the press, confirm the result

**What:** An action produces two different signals. Press acknowledgment says the input arrived. Success confirmation says the operation actually finished. A brief, localized pulse can make the result perceptible instead of an unexplained instant icon swap.

**Use:** Copy completed, an item saved, a selection accepted, one acknowledged action. Pulse the icon or inner visual, keep the hit target and the surrounding layout stable, and update the semantic success state at the same time.

**Do not use:** As an endless call-to-action demand, on every keystroke, on every live background update, or as a claim of success before the server answered. Do not delay work until a pulse ends, and do not replace a visible error with a shake.

## Numbers

| Property | Value | Status |
| --- | --- | --- |
| Press scale | `1 → 0.97` | Published (Emil Kowalski) |
| Press duration | 100–150 ms | Starting value |
| Success pulse | `1 → 1.04 → 1` | Starting value |
| Pulse total | 200 ms | Starting value |
| General UI animation | under 300 ms | Published (Emil Kowalski) |

Apple asks for brief, precise feedback but publishes no pulse amplitude. Scale amplitude follows the element: a full-card pulse is much more motion than a 20 px icon pulse.

## Web sketch

`confirmationId` changes only on a completed action. The accessible status lives outside the decorative span.

```tsx
<motion.span key={confirmationId} aria-hidden="true"
  animate={{ scale: rm ? 1 : [1, 1.04, 1] }}
  transition={{ duration: rm ? 0 : 0.2, ease: "easeOut" }}><Check /></motion.span>
<span role="status">{saved ? "Saved" : ""}</span>
```

Motion durations are seconds. CSS and Reanimated durations are milliseconds.

## React Native sketch

`handleConfirmed` runs only after the operation succeeds, and `scale` is connected to an `Animated.View` style.

```tsx
const handleConfirmed = () => {
  scale.value = rm ? 1 : withSequence(withTiming(1.04, { duration: 80 }), withTiming(1, { duration: 120 }));
};
```

## Reduced motion

Skip the scale and the bounce. Render "Saved" or the checked state immediately, or use only a small opacity change. Never remove the confirmation itself; motion is not its only channel.

## Sources

- <https://emilkowal.ski/ui/7-practical-animation-tips#1.-scale-your-buttons>
- <https://emilkowal.ski/ui/7-practical-animation-tips#6.-keep-your-animations-fast>
- <https://developer.apple.com/design/human-interface-guidelines/motion#Providing-feedback>
