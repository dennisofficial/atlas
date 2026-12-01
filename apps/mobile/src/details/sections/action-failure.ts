export const actionFailureTextOf = (failure: unknown): string =>
  failure instanceof Error && failure.message.length > 0 ? failure.message : 'The action failed'
