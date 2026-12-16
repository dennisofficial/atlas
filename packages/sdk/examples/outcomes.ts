import { createInterface } from 'node:readline/promises'
import { anthropic } from '@ai-sdk/anthropic'
import { EToolApproval, ETurnStatus, createAgent, type TurnResult } from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { z } from 'zod'

const refund = tool({
  description: 'Simulate a refund for one order. No money changes hands.',
  inputSchema: z.object({ orderId: z.string() }),
  execute: async ({ orderId }) => `refunded ${orderId}`,
})

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: { refund },
  toolApproval: { refund: EToolApproval.UserApproval },
  maxSteps: 6,
  timeoutMs: 60_000,
})

const askHuman = async (callId: string): Promise<boolean> => {
  const call = (await agent.history()).find(
    (row) => row.type === 'tool-called' && row.callId === callId,
  )
  if (call?.type !== 'tool-called') return false
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  try {
    const answer = await terminal.question(
      `Allow ${call.name} ${JSON.stringify(call.input)}? [y/N] `,
    )
    return answer.trim().toLowerCase() === 'y'
  } finally {
    terminal.close()
  }
}

const report = (outcome: TurnResult): void => {
  switch (outcome.status) {
    case ETurnStatus.Completed:
      console.log('done:', outcome.text)
      console.log('spend:', outcome.spend?.steps, 'steps', outcome.spend?.costUsd, 'usd')
      return
    case ETurnStatus.Paused:
      console.log('needs approval for call', outcome.callId)
      return
    case ETurnStatus.Parked:
      console.log('call', outcome.callId, 'finishes outside the turn')
      return
    case ETurnStatus.Idle:
      console.log('nothing to do')
      return
    case ETurnStatus.Interrupted:
      console.log('interrupted after work was committed:', outcome.committed)
      return
    case ETurnStatus.Failed:
      console.log('failed:', outcome.message)
      return
    case ETurnStatus.HandoffPaused:
      console.log('paused at a boundary')
      return
    case ETurnStatus.WaitingForModel:
      console.log('waiting for a model slot')
      return
  }
}

let outcome = await agent.send('Refund order 1042.')

while (outcome.status === ETurnStatus.Paused) {
  report(outcome)
  const approved = await askHuman(outcome.callId)
  outcome = await agent.respondToApproval({ callId: outcome.callId, approved })
}

report(outcome)
