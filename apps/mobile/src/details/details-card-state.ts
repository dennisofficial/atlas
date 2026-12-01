export type TDetailsCardState = { open: boolean; sessionId: string }

export const closedDetailsCardOf = (sessionId: string): TDetailsCardState => ({
  open: false,
  sessionId,
})

export const reconciledDetailsCardOf = ({
  state,
  sessionId,
  drawerOpen,
}: {
  state: TDetailsCardState
  sessionId: string
  drawerOpen: boolean
}): TDetailsCardState => {
  if (state.sessionId !== sessionId) return closedDetailsCardOf(sessionId)
  if (state.open && drawerOpen) return closedDetailsCardOf(sessionId)
  return state
}
