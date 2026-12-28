export const CARRIED_REQUEST_HEADING = 'The latest messages from this range, kept word for word:'

const GAP = '\n\n'

export function withCarriedRequest(args: { summary: string; carried: readonly string[] }): string {
  if (args.carried.length === 0) return args.summary
  return [args.summary, CARRIED_REQUEST_HEADING, ...args.carried].join(GAP)
}

export function summaryPartsOf(text: string): { markdown: string; verbatim?: string } {
  const boundary = text.indexOf(`${GAP}${CARRIED_REQUEST_HEADING}${GAP}`)
  if (boundary === -1) return { markdown: text }
  return { markdown: text.slice(0, boundary), verbatim: text.slice(boundary + GAP.length) }
}
