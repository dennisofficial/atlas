const ELLIPSIS = '…'

export const clipped = (args: { text: string; maximum: number }): string => {
  const text = args.text.trim()
  if (text.length <= args.maximum) return text
  if (args.maximum <= 1) return text.slice(0, Math.max(0, args.maximum))
  return `${text.slice(0, args.maximum - 1).trimEnd()}${ELLIPSIS}`
}
