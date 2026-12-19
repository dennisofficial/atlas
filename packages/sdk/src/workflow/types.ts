import type { ApprovalAnswer } from '../approvals'
import type { TurnCost } from '../spend-ledger'
import type { Agent, SendInput } from '../types'

/** Builds the agent inside the step. Mark the factory with `'use step'`. */
export type WorkflowAgentFactory = () => Agent | Promise<Agent>

export type AgentTurnJob = {
  createAgent: WorkflowAgentFactory
  threadId: string
  /** The stable name of this turn's step. A repeat of it returns the first result. */
  jobId?: string | undefined
  input?: SendInput | undefined
  idempotencyKey?: string | undefined
  answer?: ApprovalAnswer | undefined
}

/** One turn, in a shape a Workflow step can persist. */
export type WorkflowTurn = {
  status: string
  text?: string | undefined
  output?: unknown
  callId?: string | undefined
  reason?: string | undefined
  message?: string | undefined
  spend?: TurnCost | undefined
}

export type WorkflowApproval = {
  approved: boolean
  callId?: string | undefined
}

export type WorkflowInput = {
  /** The thread that received the message. The message itself is in the runtime inbox. */
  threadId: string
}

export type AgentWorkflowOptions = {
  /** The durable thread the factory builds its agent for. */
  threadId: string
  createAgent: WorkflowAgentFactory
  /** A message to enqueue before the first turn. */
  input?: SendInput | undefined
  /** Makes a repeated `input` a no-op. Needs a runtime with `features.idempotencyKey`. */
  idempotencyKey?: string | undefined
  /** Keep the run alive after a turn and wait for the next input hook payload. */
  waitForInput?: boolean | undefined
  /** Fails the run after this many turns. Defaults to 1000. */
  maxTurns?: number | undefined
}

export type AgentWorkflowResult = {
  status: string
  text?: string | undefined
  turns: readonly WorkflowTurn[]
}

export type AgentWorkflowPorts = {
  runTurn(job: AgentTurnJob): Promise<WorkflowTurn>
  waitForApproval(args: {
    token: string
    callId: string
    reason: string
  }): Promise<WorkflowApproval>
  waitForInput(args: { token: string }): Promise<WorkflowInput>
}
