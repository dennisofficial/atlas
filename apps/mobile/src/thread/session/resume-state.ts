export const RESUME_FAILED = 'Resume failed. Try again.'

export const resumeFailureNoticeOf = (failure: unknown): string => {
  if (failure instanceof Error && failure.message.length > 0) return failure.message
  return RESUME_FAILED
}

export const resumePendingOf = (args: { inFlight: boolean; queued: boolean }): boolean =>
  args.inFlight || args.queued
