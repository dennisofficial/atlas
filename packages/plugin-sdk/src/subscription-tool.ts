import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { z } from 'zod'

export enum ESubscriptionAction {
  Subscribe = 'subscribe',
  Unsubscribe = 'unsubscribe',
  List = 'list',
}

const baseSchema = z.strictObject({
  action: z.enum(ESubscriptionAction),
  provider: z.string().min(1).optional(),
  target: z.string().optional(),
  subscriptionId: z.string().min(1).optional(),
})

export type SubscriptionInput = z.output<typeof baseSchema>

const REQUIRED: Readonly<Record<ESubscriptionAction, readonly (keyof SubscriptionInput)[]>> = {
  [ESubscriptionAction.Subscribe]: ['provider'],
  [ESubscriptionAction.Unsubscribe]: ['subscriptionId'],
  [ESubscriptionAction.List]: [],
}

export const subscriptionInputSchema = baseSchema.superRefine((input, context) => {
  for (const field of REQUIRED[input.action]) {
    if (input[field] !== undefined) continue
    context.addIssue({
      code: 'custom',
      path: [field],
      message: `action ${input.action} needs ${field}`,
    })
  }
})

export type SubscriptionTargetArgs = {
  provider: string
  target: string
  cwd: string
  signal: AbortSignal
}

export type SubscriptionToolHooks = {
  description: string
  list: () => Promise<ToolOutcome>
  subscribe: (args: SubscriptionTargetArgs) => Promise<ToolOutcome>
  unsubscribe: (args: { subscriptionId: string }) => Promise<ToolOutcome>
}

const missingFieldRefusal = (action: ESubscriptionAction): ToolOutcome => ({
  ok: false,
  reason: `action ${action} needs ${REQUIRED[action].join(', ')}`,
})

export class SubscriptionTool extends SchemaTool<typeof subscriptionInputSchema> {
  readonly name = 'subscription'
  readonly description: string
  readonly effect = EToolEffect.Write
  readonly inputSchema = subscriptionInputSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly hooks: SubscriptionToolHooks) {
    super()
    this.description = hooks.description
  }

  override readonly isConcurrencySafe = (input: SubscriptionInput): boolean =>
    input.action === ESubscriptionAction.List

  protected override async run({
    input,
    projectDirectory,
    signal,
  }: ToolRun<typeof subscriptionInputSchema>): Promise<ToolOutcome> {
    if (input.action === ESubscriptionAction.List) return await this.hooks.list()

    if (input.action === ESubscriptionAction.Unsubscribe) {
      const { subscriptionId } = input
      if (subscriptionId === undefined) return missingFieldRefusal(input.action)
      return await this.hooks.unsubscribe({ subscriptionId })
    }

    const { provider } = input
    if (provider === undefined) return missingFieldRefusal(input.action)
    return await this.hooks.subscribe({
      provider,
      target: input.target ?? '',
      cwd: projectDirectory,
      signal,
    })
  }
}
