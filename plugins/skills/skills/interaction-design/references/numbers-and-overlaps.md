# Numbers, and which effects combine

Calibrate against the product's existing tokens and a real device. A value marked **published** belongs to a named source; a **starting value** is ours to test.

## Timings and physics

| Property | Published evidence | Starting application |
| --- | --- | --- |
| Press scale | Emil: 0.97 | Scale the visual inside a stable target; omit under reduced motion. |
| Success pulse | none found | `1 → 1.04 → 1`, 200 ms, once on confirmed success. |
| Icon blur | Emil: 2 px | 120–180 ms on a small icon only; no blur under reduced motion. |
| Small UI timing | Emil: usually under 300 ms, example 180 vs 400 ms | Common discrete UI 120–240 ms, usually zero for repeated keyboard navigation. |
| M3 classic short timings | 50/100/150/200 ms | Use existing product tokens; the classic system is legacy. |
| Classic M3 standard curve | `cubic-bezier(0.2, 0, 0, 1)` | A reference for old M3 transitions; do not mix easing families arbitrarily. |
| Classic M3 emphasized decelerate | `cubic-bezier(0.05, 0.7, 0.1, 1)` | A contextual reference for a visible arrival. |
| M3 Expressive effects | fast 150 ms `(0.31, 0.94, 0.34, 1)`; default 200 ms `(0.34, 0.80, 0.34, 1)` | For non-overshooting opacity and color; spring effects should not overshoot. |
| M3 Standard spatial | fast 350 ms, default 500 ms, `(0.27, 1.06, 0.18, 1)` | Current Material spatial tokens can outlast the small-UI rule; do not force them onto tiny frequent interactions. |
| Bounded drag | Motion `dragElastic` 0–1, example 0.1 | Start at 0.1 and keep native scrolling rather than emulating it. |
| Spring | library-specific; Reanimated 4 defaults are stiffness 900, damping 120, mass 4 | Our 500/35/1 is a tuned-start candidate, not an Apple or Material standard. Damping coefficient 35 is not damping ratio 1. |

Reanimated durations are milliseconds; Motion durations are seconds.

## Combining effects

- **Pulse + icon crossfade + immediate pending state.** Immediate press acknowledgment, an honest pending state, then a success crossfade or pulse. These are phases of one action. Never chain them into a serial animation that delays the result.
- **Expand + mask + scrim.** An expanding surface may clip to preserve text geometry and use a scrim to establish focus. Not every expansion needs all three, and geometry continuity never substitutes for modal semantics.
- **Rubber band + interruptibility.** An elastic boundary feels correct only when it tracks the finger continuously, keeps plausible release behavior and stays interruptible.
- **Fitts + Hick.** Put a clear, large primary action where the task happens. Reducing decision complexity does not excuse tiny secondary actions or hidden labels.
- **Hick + Doherty.** Progressive disclosure cuts initial decision work; skeletons reduce uncertainty about missing content. Neither should hide available information or add steps.
- **Doherty + optimistic UI.** Optimism changes perceived responsiveness and skeletons show pending content. Neither makes a slow backend fast, and neither permits false success. Keep failure, rollback and real progress honest.
- **Every effect + accessibility.** Every principle still works when decorative motion is absent. Reduced motion changes presentation, not the state model, labeling, focus or availability.

## Sources

- <https://emilkowal.ski/ui/7-practical-animation-tips>
- <https://emilkowal.ski/ui/you-dont-need-animations>
- <https://m3.material.io/styles/motion/overview/how-it-works>
- <https://m3.material.io/styles/motion/easing-and-duration/tokens-specs>
- <https://motion.dev/docs/react-drag>
- <https://docs.swmansion.com/react-native-reanimated/docs/animations/withSpring/>
