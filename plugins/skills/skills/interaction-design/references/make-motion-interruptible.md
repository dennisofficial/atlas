# Make motion interruptible

**What:** An in-flight transition responds to new intent immediately: reverse, retarget, dismiss or accept the next input without waiting for a canned timeline to finish. Direct manipulation stays direct while the finger is down.

This is our own tenth principle, not a recovered tip from the source reel. The creator's #10 was not verified, so never attribute this to them.

**Use:** Sheets, drawers, expanding panels, toggles and gesture release. Keep one authoritative target state and animate from the current presentation toward it. A spring carries the current velocity across an interruption.

**Do not use:** Animation locks that disable all input, queues that replay obsolete transitions, timeout-based state synchronization, or an `onAnimationComplete` callback as the source of truth for whether a modal is open. Visual reversibility does not permit reversing a committed server-side action.

## Numbers

| Property | Value | Status |
| --- | --- | --- |
| Duration | no fixed value; that is the point | Rule |
| Spring | `{ stiffness: 500, damping: 35, mass: 1 }` | Starting value |
| No-bounce alternative | critically damped equivalent | Starting value |

Apple discusses constant redirection and interruption at 6:58–10:39 of "Designing Fluid Interfaces" and says to let people cancel motion. Motion documents springs that incorporate the current gesture or animation velocity. Tune on the device.

## Web sketch

```tsx
<motion.aside animate={{ x: open ? 0 : -320 }}
  transition={rm ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 35, mass: 1 }} />
```

The state update may happen mid-movement. The sketch covers the visual only: a closed drawer must also become noninteractive and hidden from accessibility, and a modal drawer must use a modal primitive. Do not leave an offscreen focusable subtree.

## React Native sketch

```tsx
const handleTargetChange = (next: number) => {
  x.value = withSpring(next, { stiffness: 500, damping: 35, mass: 1, reduceMotion: ReduceMotion.System });
};
```

Assign the new target instead of waiting for a callback from the previous animation. For gestures, update the shared value directly while tracking and retarget the settling spring on release.

## Reduced motion

Jump to the new state immediately. Keep the ability to change one's mind; reduced motion must never create an interaction lock.

## Sources

- <https://developer.apple.com/videos/play/wwdc2018/803/?time=418>
- <https://developer.apple.com/design/human-interface-guidelines/motion#Providing-feedback>
- <https://rauno.me/craft/interaction-design#responsive-gestures>
- <https://motion.dev/docs/react-transitions>
