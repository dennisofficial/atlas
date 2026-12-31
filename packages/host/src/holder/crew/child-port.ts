import type { Attachment } from '@dltech/atlas-core'
import type { PodCrew, SubagentSaid, SubagentSnapshot } from '@dltech/atlas-plugin-sdk'

const refusal = (message: string): Error => new Error(message)

export const childPortOf = (args: {
  say(said: {
    agentId: string
    text: string
    clientId?: string | undefined
    attachments?: readonly Attachment[] | undefined
  }): Promise<SubagentSaid | undefined>
  report(report: {
    text: string
    clientId?: string | undefined
    attachments?: readonly Attachment[] | undefined
  }): Promise<SubagentSnapshot>
}): PodCrew => ({
  spawn: async () => {
    throw refusal('a sub-agent cannot spawn sub-agents')
  },
  say: async (said) => args.say(said),
  stop: async () => {
    throw refusal('a sub-agent cannot stop other agents')
  },
  resume: async () => {
    throw refusal('a sub-agent cannot resume other agents')
  },
  setModel: async () => {
    throw refusal('a sub-agent cannot change the model of other agents')
  },
  list: () => [],
  report: async (report) => args.report(report),
})
