# Stage the focus

**What:** Reduce competing visual information while a focused task appears, usually with a scrim behind a dialog or sheet. Staging means real interaction and focus management, not only darkening the page.

**Use:** A modal task, a destructive confirmation that warrants interruption, or focused editing where background interaction truly must stop. Establish one clear foreground layer and an obvious escape route.

**Do not use:** On routine navigation, every inline edit, or a nonmodal popover whose background should stay usable. Avoid nested modal stacks, cinematic background blur or zoom, spotlight tours that block normal work, and making "everything else" unreadable when the task needs the background for comparison.

## Numbers

| Property | Value | Status |
| --- | --- | --- |
| Scrim opacity | 0.25–0.4, by theme | Starting value |
| Scrim fade | 120–180 ms | Starting value |
| Delay before controls usable | none | Rule |

WAI-ARIA APG requires a modal's background to be inert and typically obscured or dimmed, focus inside, contained Tab navigation, Escape to close, and focus return to the invoker. It prescribes no alpha or timing. Validate real contrast; the alpha is not a contrast guarantee.

## Web sketch

Let an existing accessible dialog primitive own the modal semantics, portal, inertness, Escape, focus trap and focus return. Animate only its presentational overlay and content.

```tsx
<motion.div aria-hidden="true" className="fixed inset-0 bg-black/30"
  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
  transition={{ duration: rm ? 0 : 0.15 }} />
```

The overlay alone is not a dialog. Do not put the dialog inside a subtree marked `aria-hidden` or inert, and never treat a visual blur as inertness.

## React Native sketch

Use native modal, sheet and navigation infrastructure where it fits. Animate a custom scrim only when that infrastructure does not already do it.

```tsx
const scrimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
dim.value = withTiming(open ? 0.3 : 0, { duration: 150, reduceMotion: ReduceMotion.System });
```

The foreground must be the sole active modal accessibility context, with focus moved and restored by the chosen modal infrastructure.

## Reduced motion

Keep the staging and the modal semantics. Use an instant scrim or a small opacity fade, without background scaling or animated blur.

## Sources

- <https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/>
- <https://developer.apple.com/design/human-interface-guidelines/accessibility>
- <https://motion.dev/docs/react-accessibility>
