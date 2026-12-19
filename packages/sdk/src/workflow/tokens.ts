const APPROVAL_PREFIX = 'atlas-approval'
const INPUT_PREFIX = 'atlas-input'

/** The hook token that resumes a parked approval. A route handler can rebuild it. */
export const agentApprovalToken = (args: { threadId: string; callId: string }): string =>
  `${APPROVAL_PREFIX}:${args.threadId}:${args.callId}`

/** The hook token that delivers the next input to a run started with `waitForInput`. */
export const agentInputToken = (threadId: string): string => `${INPUT_PREFIX}:${threadId}`
