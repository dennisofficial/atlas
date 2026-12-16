# Atlas identity

Atlas uses a monochrome Split Apex mark: an open A with a diagonal gap in its right leg. Preserve its proportions, gap and clear space. Use the graphite palette in `packages/ui/src/tokens/primitives.ts`. The mark is dark on light surfaces and light on dark surfaces. Do not apply accent colors to it.

| File                  | Use                                              |
| --------------------- | ------------------------------------------------ |
| `atlas-icon.png`      | Transparent dark mark, 1024 × 1024.              |
| `atlas-icon-dark.png` | Light mark on an opaque dark field, 1024 × 1024. |
| `favicon.ico`         | Browser icon with 16, 32 and 48px entries.       |

For scalable artwork use the two paths in `apps/web/src/features/shell/atlas-mark.tsx` with a monochrome fill. GitHub App display settings and Linear OAuth application settings manage their own logos outside the repository.
