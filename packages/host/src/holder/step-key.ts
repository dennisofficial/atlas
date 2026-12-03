import type { HostStepPort } from './record/host-step'

export const stepKeyOf = async (args: {
  step: HostStepPort | undefined
  op: string
  input: object
}): Promise<{ stepKey?: string | undefined }> => {
  if (args.step === undefined) return {}
  const found = await args.step({ op: args.op, input: args.input })
  return found === undefined ? {} : { stepKey: found.key }
}
