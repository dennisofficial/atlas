export const messageOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : String(failure)

export const messageOfFailure = (failure: unknown): string =>
  failure instanceof Error && failure.message !== '' ? failure.message : 'Request failed'
