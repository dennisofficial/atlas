export enum EToolApproval {
  Approved = 'approved',
  Denied = 'denied',
  UserApproval = 'user-approval',
}

export type ToolApprovalRequest = {
  name: string
  input: unknown
  callId: string
}

export type ToolApprovalAnswer = `${EToolApproval}` | boolean | undefined

export type ToolApprovalCallback = (
  request: ToolApprovalRequest,
) => ToolApprovalAnswer | Promise<ToolApprovalAnswer>

export type ToolApprovalRecord = Readonly<
  Record<string, `${EToolApproval}` | boolean | ToolApprovalCallback | undefined>
>

export type ToolApproval = `${EToolApproval}` | boolean | ToolApprovalRecord | ToolApprovalCallback

export type ApprovalAnswer = {
  callId: string
  approved: boolean
}
