# Doherty threshold: acknowledge at once, keep work moving

**What:** Responsive exchanges preserve attention. The common UX shorthand is feedback within 400 ms, but a visible acknowledgment is not the same as completing the task that fast. Measure input-to-visible-feedback and input-to-usable-result separately.

**Use:** Immediate pressed and pending feedback, optimistic changes where the state is reversible and failure is handled, reserved-layout skeletons while real content loads, incremental results, and honest progress for long work. Start the visible response before the slow request finishes.

**Do not use:** As permission to wait 400 ms before reacting, to add a 400 ms animation to every action, to fake completion with a skeleton, or to show invented determinate progress. Do not optimistically claim a destructive or irreversible operation completed when it was only queued. Do not add an artificial minimum delay to make a spinner easier to see.

## Numbers

| Time | Interpretation |
| --- | --- |
| 100 ms | NN/g's approximate instant, direct-manipulation limit |
| 400 ms | Laws of UX's Doherty heuristic, not a cliff |
| 1 s | NN/g's approximate uninterrupted-flow limit |
| 10 s | NN/g's approximate attention limit; show real progress and allow cancel |

Doherty and Thadani's permitted reproduction emphasizes subsecond responses with examples at 0.3 s, 0.25 s and 0.84 s, and defines response time as ending when the complete response is displayed. It does not establish a universal 400 ms cliff. These are human-factors heuristics, not guarantees.

## Web sketch

```tsx
<button type="button" disabled={pending} aria-busy={pending} onClick={handleSave}>
  {pending ? "Saving…" : "Save"}
</button>
<p role="status">{pending ? "Saving changes" : resultLabel}</p>
```

`handleSave` sets pending synchronously, awaits the work, handles failure and clears pending in a `finally`. A skeleton for content keeps its reserved size and stays decorative; one status announces loading. Do not unmount the page, lose focus or flash an empty state between pending and content.

## React Native sketch

```tsx
<Pressable disabled={pending} accessibilityRole="button" accessibilityState={{ busy: pending, disabled: pending }} onPress={handleSave}>
  <Text>{pending ? "Saving…" : "Save"}</Text>
</Pressable>
```

Use the app's existing status announcement and spinner primitives. A label change is enough; do not announce every streaming token or progress tick.

## Reduced motion

Use static skeleton blocks and a textual pending state instead of a shimmer or pulse. Stop decorative spinner motion when the product offers a readable alternative. Never remove the loading or error information.

## Sources

- <https://lawsofux.com/doherty-threshold/>
- <https://www.nngroup.com/articles/response-times-3-important-limits/>
- <https://jlelliotton.blogspot.com/p/the-economic-value-of-rapid-response.html>
- <https://m3.material.io/styles/motion/transitions/transition-patterns>
