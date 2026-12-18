---
name: interaction-design
description: Motion, feedback and interaction timing for web, mobile and terminal UI. Use whenever adding or reviewing animation, transitions, micro-interactions, press and success feedback, gesture and drag behaviour, overscroll, modal and focus staging, masks and reveals, tap target size, menu and choice count, perceived latency, optimistic UI, skeletons and loading states, or reduced-motion behaviour.
---

# Interaction design

Make every action clear, immediate, physically coherent and usable without motion. A change must explain a state, a relationship, a boundary or a change of attention. If it explains nothing, do not animate it.

## Choose the least motion

1. Is the task high-frequency or keyboard-driven (typing, arrow-key navigation, command palette, repeated toggles)? Prefer no motion, and always no transition that chases the input.
2. What does the change need to say: acknowledgment, continuity, boundary feedback, focus, or progress? Pick that one, and the smallest effect that carries it.
3. Does an accessible or native primitive already do it (dialog, sheet, menu, disclosure, tooltip, scroll view)? Use the primitive and animate only its presentational layer. Never rebuild focus, inertness, Escape or gesture physics to get a look.
4. Use the product's existing motion tokens, durations and easing. The numbers in the references are starting values to calibrate against real devices, not a second design system. Use the animation library the app already installs; do not add a second one.
5. Verify on a real device: normal and reduced motion, rapid repeated input and reversal, keyboard and focus, long text and Dynamic Type, target bounds, real latency and error states, and frame stability on a slower device.

## Guardrails

- Support reduced motion in every effect. A direct state change or a short opacity fade is enough. Keep state, labels, focus and availability identical when motion is gone.
- Never animate high-frequency keyboard actions. The highlight follows the keypress, not a timeline.
- Never delay a mutation, navigation, focus change or error until an animation completes. Never use `onAnimationComplete` as the source of truth for whether something is open.
- Update the semantic state first and let the animation accompany it. A pending state is not a success state, and a shake is not an error message.
- Keep the hit target and surrounding layout stable during press feedback. Size the target, not only the icon.
- Do not scale from `scale(0)`, do not blur body text, and do not stack modal layers.
- For layout, color, type and density, use the `ui-design` skill. This skill covers motion and interaction only.

## References

Read one file when its question is the question in front of you.

| File | What it answers | Read when |
| --- | --- | --- |
| [`references/acknowledge-and-confirm.md`](references/acknowledge-and-confirm.md) | Press acknowledgment versus success confirmation; pulse and press scale | A save, copy or selection needs visible feedback |
| [`references/expand-the-same-element.md`](references/expand-the-same-element.md) | Container transform, `layout` and shared identity | A card, thumbnail or field opens into a larger surface |
| [`references/crossfade-icons-with-blur.md`](references/crossfade-icons-with-blur.md) | Overlapping icon substitution, small transient blur | A play/pause, copy/check or menu/close icon flips |
| [`references/rubber-band-past-the-edge.md`](references/rubber-band-past-the-edge.md) | Elastic overscroll and bounded drag | A gesture or scroll reaches a limit and must say so |
| [`references/reveal-with-masks.md`](references/reveal-with-masks.md) | Clip and height reveals from a meaningful edge | A menu, disclosure or panel appears from its trigger |
| [`references/stage-the-focus.md`](references/stage-the-focus.md) | Scrim, inertness and modal focus staging | A dialog, sheet or focused edit interrupts the page |
| [`references/fitts-law.md`](references/fitts-law.md) | Target size, distance and separation | Sizing buttons, icons, rows or close controls |
| [`references/hicks-law.md`](references/hicks-law.md) | Decision cost, grouping and progressive disclosure | A menu, form or settings set has many choices |
| [`references/doherty-threshold.md`](references/doherty-threshold.md) | Perceived latency, optimistic UI, skeletons, pending state | A request is slow or content is still loading |
| [`references/make-motion-interruptible.md`](references/make-motion-interruptible.md) | Retargeting, reversal and velocity across interruptions | A sheet, drawer, toggle or gesture can change its mind |
| [`references/adjacent-principles.md`](references/adjacent-principles.md) | Correct origin, economical exits, grouped tooltips | Popovers, departures and tooltips |
| [`references/numbers-and-overlaps.md`](references/numbers-and-overlaps.md) | Durations, easings, springs, and which tips combine | Choosing a value, or combining two effects |
| [`references/accessibility-and-reduced-motion.md`](references/accessibility-and-reduced-motion.md) | WCAG, MotionConfig, Reanimated and Apple reduce-motion rules | Every effect, before you call it done |

The tips these files describe come from a widely shared design reel, public essays and platform guidance. They are practical techniques, not a validated scientific framework. Numbers marked **published** belong to a named source; numbers marked **starting value** are calibrations to test, not constants.
