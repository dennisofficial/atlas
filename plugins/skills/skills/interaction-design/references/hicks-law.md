# Hick's law: structure the decision

**What:** Decision time tends to grow with the number and complexity of choices. Reduce unnecessary decision work with grouping, clear labels, recommendations, progressive disclosure and sensible defaults. Do not remove useful functionality to get a smaller number.

**Use:** One clearly primary next action, grouped settings, task-relevant menus, optional advanced fields, and search for large sets. Help people understand the choices instead of walking them through a maze of tiny steps.

**Do not use:** To justify a universal seven-item menu limit, to hide navigation behind unlabeled icons, to split a simple form across many screens, or to remove options people need to compare. Familiarity, predictability, unequal option probabilities and the task itself all matter. The law is not a complete product-choice model.

## Numbers

| Claim | Status |
| --- | --- |
| "Only 3 choices" | Not a consequence of Hick's law |
| "7 ± 2 choices" | Not a consequence of Hick's law |
| A universal maximum option count | Not given by any reviewed source |

Treat the logarithmic decision model as explanatory. Do not calculate checkout conversion from an option count. Laws of UX explicitly warns against simplifying to abstraction.

## Web sketch

```tsx
<fieldset><legend>Quality</legend>{commonOptions}</fieldset>
<details><summary>Advanced options</summary>{advancedOptions}</details>
<button type="submit">Export</button>
```

## React Native sketch

```tsx
<Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={handleToggleAdvanced}>
  <Text>Advanced options</Text>
</Pressable>
{expanded ? <AdvancedOptions /> : null}
```

These are structural disclosure examples, not an instruction to animate the decision. Keep the chosen value visible after collapsing, and preserve input state when an advanced panel hides.

## Reduced motion and accessibility

Disclosure can be immediate. Keep a named trigger, expanded/collapsed state, logical reading order, field labels and focus. Do not reveal essential options only on hover.

## Sources

- <https://lawsofux.com/hicks-law/>
- W. E. Hick (1952), *On the rate of gain of information*, <https://doi.org/10.1080/17470215208416600>. The publisher endpoint returned a bot check, so the original text was not verified. Do not describe Hick and Hyman as joint authors of one paper.
