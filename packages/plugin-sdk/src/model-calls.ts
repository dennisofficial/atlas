import type { ModelCallTag, ModelUsage } from '@dltech/atlas-core'

export type PodModelCallReport = (usage: Partial<ModelUsage> | undefined) => void

export type PodModelCalls = {
  traced<T>(args: {
    call: ModelCallTag
    provider: string
    model: string
    run: (report: PodModelCallReport) => Promise<T>
  }): Promise<T>
}

export const EMPTY_MODEL_CALLS: PodModelCalls = Object.freeze({
  traced: <T>(args: { run: (report: PodModelCallReport) => Promise<T> }): Promise<T> =>
    args.run(() => {}),
})

export const modelCallsOf = (ctx: { modelCalls?: PodModelCalls | undefined }): PodModelCalls =>
  ctx.modelCalls ?? EMPTY_MODEL_CALLS
