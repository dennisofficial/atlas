import { EStage, type AfterTool, type RegisteredHook } from '@dltech/atlas-core'

export const githubRefusalHook = (args: {
  refusal: () => string | undefined
}): RegisteredHook<AfterTool> => {
  let told: string | undefined
  return {
    name: 'github-refusal',
    order: { stage: EStage.Observe, nudge: 0 },
    run: async () => {
      const reason = args.refusal()
      if (reason === told) return {}
      told = reason
      if (reason === undefined) return {}
      return {
        contextKey: 'current',
        additionalContext: `Your shell no longer has a GitHub token. ${reason}`,
      }
    },
  }
}
