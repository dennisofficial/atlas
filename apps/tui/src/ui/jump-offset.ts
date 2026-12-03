export function jumpOffsetOf(args: {
  top: number
  height: number
  viewportHeight: number
  scrollHeight: number
}): number {
  const centred = args.top - (args.viewportHeight - args.height) / 2
  const target = args.height > args.viewportHeight ? args.top : centred
  const furthest = Math.max(0, args.scrollHeight - args.viewportHeight)
  return Math.round(Math.min(Math.max(target, 0), furthest))
}
