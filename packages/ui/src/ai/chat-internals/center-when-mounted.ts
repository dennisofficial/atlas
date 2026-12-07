export const CENTER_RETRY_FRAMES = 10

export type Box = { top: number; height: number }

export const centerDeltaOf = (args: { target: Box; viewport: Box }): number =>
  Math.round(
    args.target.top + args.target.height / 2 - (args.viewport.top + args.viewport.height / 2),
  )

export function centerWhenMounted(args: {
  find: () => { target: Element; viewport: Element } | null
  reveal: () => void
  scrollBy: (delta: number) => void
}): void {
  let frames = 0
  const attempt = (): void => {
    const found = args.find()
    if (found !== null) {
      const target = found.target.getBoundingClientRect()
      const viewport = found.viewport.getBoundingClientRect()
      args.scrollBy(centerDeltaOf({ target, viewport }))
      if (found.target instanceof HTMLElement) found.target.focus({ preventScroll: true })
      return
    }
    if (frames === 0) args.reveal()
    frames += 1
    if (frames < CENTER_RETRY_FRAMES) requestAnimationFrame(attempt)
  }
  attempt()
}
