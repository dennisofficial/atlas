export type SearchKeyAction =
  | { type: 'none' }
  | { type: 'move'; index: number }
  | { type: 'open'; index: number }
  | { type: 'clear' }

export function searchKeyAction({
  key,
  count,
  active,
  variant,
}: {
  key: string
  count: number
  active: number
  variant: 'dialog' | 'directory'
}): SearchKeyAction {
  if (key === 'Escape') return variant === 'directory' ? { type: 'clear' } : { type: 'none' }
  if (count === 0) return { type: 'none' }
  if (key === 'Enter') return { type: 'open', index: Math.max(0, active) }
  if (key === 'ArrowDown') return { type: 'move', index: (active + 1) % count }
  if (key === 'ArrowUp') return { type: 'move', index: active < 1 ? count - 1 : active - 1 }
  return { type: 'none' }
}
