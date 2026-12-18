# Fitts's law: large, near, separated targets

**What:** Acquiring a target depends on its size and its distance from the point of action. Larger, nearer, well-separated interactive areas are easier to select. This does not mean every visual icon must be huge.

**Use:** Primary actions near their input, full-row click and tap targets, larger close controls, generous icon-button padding, and deliberate separation between adjacent destructive actions. Keep the target geometry stable during press feedback.

**Do not use:** To put every action in one bottom corner, to justify giant dense controls, or to enlarge invisible hit areas until they overlap. Desktop edge and corner advantages come from a screen edge that constrains the pointer; a rounded card edge or a browser panel edge has no infinite width.

## Published numbers

| Standard or platform | Number | Correct interpretation |
| --- | --- | --- |
| Apple HIG | 44×44 pt default, 28×28 pt minimum for iOS/iPadOS | Aim for the 44 pt default. Do not misquote the HIG as an absolute 44 pt minimum. |
| Android accessibility | 48×48 dp | Recommended focusable and touch target; larger is fine. |
| WCAG 2.2 SC 2.5.8 AA | 24×24 CSS px, with exceptions | A conformance floor, not the preferred mobile target. Targets can pass by the spacing exception when the 24 px circle centered on each one does not intersect another target or the circle of another undersized target. |
| WCAG SC 2.5.5 AAA | 44×44 CSS px, with its own exceptions | A different criterion from Apple's points and from AA. |

CSS px, native pt/dp and hardware pixels are not the same unit.

## Web sketch

Arbitrary Tailwind sizes avoid depending on a customized spacing scale.

```tsx
<button type="button" aria-label="Close" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center">
  <X aria-hidden="true" size={20} />
</button>
```

## React Native sketch

Prefer real padding or a minimum size over a set of overlapping `hitSlop` regions. Native pt/dp are layout units, so do not multiply them by pixel ratio.

```tsx
<Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={handleClose}
  style={{ minWidth: Platform.OS === "ios" ? 44 : 48, minHeight: Platform.OS === "ios" ? 44 : 48,
    alignItems: "center", justifyContent: "center" }}><CloseIcon /></Pressable>
```

## Reduced motion and accessibility

Size and placement work without animation. Keep focus-visible, accessible labels, keyboard activation and target bounds independent of any decorative inner-icon scaling.

## Sources

- <https://developer.apple.com/design/human-interface-guidelines/accessibility>
- <https://developer.android.com/guide/topics/ui/accessibility/apps>
- <https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html>
- <https://lawsofux.com/fittss-law/>
- <https://rauno.me/craft/interaction-design#fittss-law>
- Fitts (1954), *The information capacity of the human motor system in controlling the amplitude of movement*, Journal of Experimental Psychology 47(6), 381–391, <https://doi.org/10.1037/h0055392>
