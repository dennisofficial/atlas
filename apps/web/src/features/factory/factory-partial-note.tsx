export function FactoryPartialNote({ words }: { words: string | null }) {
  if (words === null) return null
  return <p className="text-xs text-muted-foreground">{words}</p>
}
