export type TDetailsCardState = { open: boolean; sessionId: string }

export const closedDetailsCardOf = (sessionId: string): TDetailsCardState => ({
  open: false,
  sessionId,
})

export const reconciledDetailsCardOf = ({
  state,
  sessionId,
  drawerCoversSession,
}: {
  state: TDetailsCardState
  sessionId: string
  drawerCoversSession: boolean
}): TDetailsCardState => {
  if (state.sessionId !== sessionId) return closedDetailsCardOf(sessionId)
  if (state.open && drawerCoversSession) return closedDetailsCardOf(sessionId)
  return state
}
