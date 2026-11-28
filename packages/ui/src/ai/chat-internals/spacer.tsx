export function ChatSpacer({ inset }: { inset?: string }) {
  return <div className="h-3" style={inset ? { height: `calc(0.75rem + ${inset})` } : undefined} />
}
