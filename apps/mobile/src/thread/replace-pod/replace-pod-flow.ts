export const REPLACE_POD_FAILED = 'Could not replace the pod.'

export const replacePodFailureOf = (cause: unknown): string =>
  cause instanceof Error && cause.message.trim().length > 0
    ? `${REPLACE_POD_FAILED} ${cause.message}`
    : REPLACE_POD_FAILED

export const runReplacePod = (args: {
  confirm: (onConfirm: () => void) => void
  send: () => Promise<void>
  onStart: () => void
  onError: (message: string) => void
}): void => {
  args.confirm(() => {
    args.onStart()
    args.send().catch((cause: unknown) => args.onError(replacePodFailureOf(cause)))
  })
}
