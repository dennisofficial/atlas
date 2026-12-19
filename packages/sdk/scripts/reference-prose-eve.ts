import type { ReferenceGroupProse } from './reference-prose-types'

export const eveGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'eve sandbox',
    intro:
      '`fromEveSandbox` runs an eve sandbox provider under the SDK, through eve’s own `prepare`, `start`, `resume`, `onSessionIdle` and `onSessionEnd` lifecycle. Pass the value `provider.environment(options)` returns. eve stays an optional peer dependency.',
    entries: [
      {
        name: 'fromEveSandbox',
        summary:
          'Wrap the eve sandbox environment `provider.environment(options)` returns so the SDK runs it on its own ports.',
        members: {
          environment: 'The eve sandbox environment to wrap.',
          options: 'The artifact, the open options and the fallback workspace root.',
        },
      },
      {
        name: 'EveSandboxEnvironment',
        summary:
          'The eve value to wrap: the environment from a provider made with `defineSandboxProvider`.',
        members: {
          provider: 'The provider name.',
          open: 'Opens the session inside eve. The SDK does not call it.',
        },
      },
      {
        name: 'EveSandboxOptions',
        summary: 'What `fromEveSandbox` accepts besides the environment.',
        members: {
          artifact:
            'The artifact your eve build produced. The SDK runs the provider’s `prepare` on first start when omitted.',
          openOptions: 'The options eve passes to `start`, such as the provider’s `cwd`.',
          workspaceRoot: 'The workspace root when the connection does not report one.',
        },
      },
    ],
  },
]
