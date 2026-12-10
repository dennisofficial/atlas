export function clipCodePoints({ text, limit }: { text: string; limit: number }): string {
  if (limit <= 0) return ''
  const codePoints = [...text]
  if (codePoints.length <= limit) return text
  return `${codePoints.slice(0, limit - 1).join('')}…`
}
