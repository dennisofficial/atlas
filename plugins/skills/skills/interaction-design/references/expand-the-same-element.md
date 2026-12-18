# Expand the same element

**What:** Keep an object's visual identity as a compact card, image, search field or button becomes a larger detail surface. This is a container transform or shared-element transition. It makes the relationship between the start and the end state explicit.

**Use:** A thumbnail opening its photo, a card revealing its details, a compact field expanding into a focused editor. Preserve one meaningful container or hero element, and keep the return path coherent.

**Do not use:** To imply that unrelated screens are the same object, to replace native iOS stack behavior without a reason, or for frequent tiny actions where the morph costs more than it explains. Do not stretch text and icons with the container; animate the container geometry and keep the content's own geometry.

## Numbers

| Property | Value | Status |
| --- | --- | --- |
| Material legacy FAB into sheet | 400 ms | Published, legacy |
| Material legacy card to full screen | 500 ms | Published, legacy |
| Ordinary UI animation | under 300 ms | Published (Emil Kowalski) |
| Same-screen expansion | 200–280 ms | Starting value |
| Spring alternative | `{ stiffness: 500, damping: 35, mass: 1 }` | Starting value |

The two ranges answer different scales of change. Neither means every expansion should last 500 ms. Larger native transitions should normally use the platform's own implementation.

## Web sketch

One component, CSS decides the compact and expanded geometry.

```tsx
<motion.section layout className={expanded ? "expanded" : "compact"}
  style={{ borderRadius: 16 }} transition={{ layout: { duration: rm ? 0 : 0.24, ease: "easeOut" } }}>
  <motion.div layout="position">{content}</motion.div>
</motion.section>
```

For separately rendered surfaces, give both a unique `layoutId` inside one `LayoutGroup`. Motion corrects child distortion with child layout props, and corrects border-radius and box-shadow distortion when those values come through style or animation props. A scroll container needs `layoutScroll`.

## React Native sketch

Same-screen layout only. Do not promise a cross-screen shared element on the version this repository installs.

```tsx
<Animated.View layout={LinearTransition.duration(240).reduceMotion(ReduceMotion.System)}
  style={expanded ? styles.expandedCard : styles.card}>{content}</Animated.View>
```

Shared-element transitions in Reanimated are documented for 4.8+, and called experimental behind a flag on 4.2–4.7. This repository's mobile app pins 4.7.1, so use layout animation or native navigation instead. Do not paste a `SharedTransitionBoundary` example into it.

## Reduced motion

Change the geometry immediately and optionally fade the content briefly. Focus, back navigation and the return position must still work without the spatial transition.

## Sources

- <https://m3.material.io/styles/motion/transitions/transition-patterns>
- <https://emilkowal.ski/ui/you-dont-need-animations>
- <https://motion.dev/docs/react-layout-animations>
- <https://docs.swmansion.com/react-native-reanimated/docs/shared-element-transitions/overview/>
