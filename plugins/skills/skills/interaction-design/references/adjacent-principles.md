# Adjacent principles

Four small rules that decide how the other effects feel.

## Enter from the correct origin, never from scale(0)

Start a popover or card at `scale(0.9)` or higher, not zero. Emil uses 0.93 in his example. A popover should scale from its trigger rather than the center, so use the positioned primitive's origin variable and keep collision handling correct.

```css
.popover { transform-origin: var(--transform-origin); }
.popover[data-starting-style] { opacity: 0; transform: scale(0.97); }
@media (prefers-reduced-motion: reduce) { .popover { transition: none; transform: none; } }
```

`--transform-origin` is Base UI's variable; Radix uses its own component-specific one. Use the primitive's contract, not a guessed property. A lower starting scale is not automatically better.

## Do not animate repeated keyboard actions

For command palettes, arrow-key selection, editing and repeated keyboard navigation, update the selected state immediately. Do not let a highlight chase the keypresses. Emil advises against animation for keyboard-initiated actions; Rauno describes removing motion from frequent core keyboard interactions.

Apply this narrowly to high-frequency operational feedback; it does not deny a keyboard user every helpful transition. Test held keys and rapid reversal, not one leisurely click. Keep the same real-time behavior under reduced motion.

## Make departures economical

Closing an obstruction should not be slower than opening it. Our starting choice is 180 ms in, 120 ms out, with no exit stagger. The exact ratio is not established by the sources.

```tsx
<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.18 } }}
  exit={{ opacity: 0, transition: { duration: 0.12 } }} />
```

Shorten or remove both under reduced motion. Never let a fast exit strand focus on a removed element; the dialog or menu primitive still owns focus restoration.

## Delay the first tooltip, not the rest

Prevent accidental tooltip activation with the primitive's initial delay. Once one tooltip in a group is open, its neighbours open with no extra delay and no animation. Repeated delays make exploration feel slow.

```css
.tooltip { transition: opacity 125ms ease-out, transform 125ms ease-out; }
.tooltip[data-instant] { transition-duration: 0ms; }
@media (prefers-reduced-motion: reduce) { .tooltip { transition: none; } }
```

125 ms is the animation duration, not the hover delay. Use the installed primitive's grouped provider or warmup API instead of writing timers. A tooltip must never hold the only accessible label or essential instruction, and touch needs another way to get essential information.

## Sources

- <https://emilkowal.ski/ui/7-practical-animation-tips#2.-don%E2%80%99t-animate-from-scale(0)>
- <https://emilkowal.ski/ui/7-practical-animation-tips#5.-make-your-animations-origin-aware>
- <https://emilkowal.ski/ui/you-dont-need-animations#frequency-of-use>
- <https://rauno.me/craft/interaction-design#frequency-novelty>
- <https://emilkowal.ski/ui/7-practical-animation-tips#3.-don%E2%80%99t-delay-subsequent-tooltips>
