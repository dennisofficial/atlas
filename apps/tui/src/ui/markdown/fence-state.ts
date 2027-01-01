export enum EFenceState {
  Naming = 'naming',
  Writing = 'writing',
  Resting = 'resting',
  Closed = 'closed',
}

export const FENCE_OPENER = /^ {0,3}(`{3,}|~{3,})/

export function fenceState(raw: string): EFenceState {
  const opener = FENCE_OPENER.exec(raw)?.[1]
  if (opener === undefined) return EFenceState.Closed
  if (!raw.includes('\n')) return EFenceState.Naming

  const lines = raw.trimEnd().split('\n')
  const closer = lines.length > 1 ? (lines[lines.length - 1]?.trim() ?? '') : ''
  const isClosingFence =
    closer.length >= opener.length && closer === opener.charAt(0).repeat(closer.length)

  if (isClosingFence) return EFenceState.Closed

  return raw.endsWith('\n') ? EFenceState.Resting : EFenceState.Writing
}
