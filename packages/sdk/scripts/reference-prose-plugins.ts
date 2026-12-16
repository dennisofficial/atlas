import type { ReferenceGroupProse } from './reference-prose-types'

export const pluginGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Plugins and prompts',
    intro:
      'A plugin adds tools, hooks, prompt fragments and event types. The SDK runs only the pod slot: the plugin’s tools, hooks and prompts.',
    entries: [
      {
        name: 'defineSdkPlugin',
        summary:
          'Builds a full `Plugin` with the slots the SDK ignores left empty, so a tool, a hook and a prompt need no boilerplate.',
        members: {
          name: 'The plugin name, shown in analytics.',
          tools: 'The tools the plugin adds.',
          hooks: 'The hooks the plugin adds, each with its `order.stage`.',
          prompts: 'The prompt fragments added to every turn.',
          events: 'Event types the plugin appends; an undeclared type is rejected.',
        },
      },
      {
        name: 'SdkPluginArgs',
        summary: 'What `defineSdkPlugin` accepts.',
        members: {
          name: 'The plugin name, shown in analytics.',
          tools: 'The tools the plugin adds.',
          hooks: 'The hooks the plugin adds, each with its `order.stage`.',
          prompts: 'The prompt fragments added to every turn.',
          events: 'Event types the plugin appends; an undeclared type is rejected.',
        },
      },
      {
        name: 'definePlugin',
        summary: 'Builds a plugin with every slot named. The SDK uses only `pod`.',
      },
      {
        name: 'Plugin',
        summary: 'A plugin: a name and its slots. Only `pod` runs in the SDK.',
        members: {
          name: 'The plugin name.',
          pod: 'Tools, hooks and prompt fragments, plus prompt context.',
          events: 'Event types the plugin appends.',
          views: 'Host views. Empty in the SDK.',
          commands: 'Slash commands. Empty in the SDK.',
          control: 'Control-plane hooks. Empty without a control plane.',
          client: 'Client hooks. Unused by the SDK.',
          transport: 'How the plugin reaches its daemon. `none` in the SDK.',
        },
      },
      {
        name: 'webPlugin',
        summary: 'A ready plugin with the `web_search` and `web_fetch` tools.',
        members: {
          jinaKey: 'Returns the Jina reader and search key, or `undefined` to run without one.',
          fetcher: 'Replaces `fetch` for the web tools.',
        },
      },
      {
        name: 'PromptFragment',
        summary:
          'Adds prompt text to every turn: subclass it with an `id` and `text`, then pass an instance in a plugin’s `prompts`.',
      },
      {
        name: 'PromptContext',
        summary: 'What a prompt fragment can read when it composes its text.',
      },
      {
        name: 'EStage',
        summary:
          'The hook stage a plugin hook names in its `order.stage`. Guard runs first, then policy, then observe.',
      },
      {
        name: 'SdkEventNotDeclaredError',
        summary: 'A plugin appended an event type that no plugin declares in `events`.',
      },
      {
        name: 'SdkUnsupportedError',
        summary:
          'A plugin member needs the daemon or the control plane, which the in-process SDK has no way to provide.',
      },
    ],
  },
  {
    title: 'AI SDK adapter and spend',
    intro:
      '`asAiSdkAgent` exposes an Atlas agent through the AI SDK’s `generate` and `stream`. `TurnCost` is the spend of one turn.',
    entries: [
      {
        name: 'asAiSdkAgent',
        summary:
          'Wraps an agent as an AI SDK agent, so `generate`, `stream` and `createAgentUIStreamResponse` work.',
        members: {
          agent: 'The Atlas agent to expose. Use one thread per conversation.',
          options: 'The AI SDK agent id and the tools it declares.',
        },
      },
      {
        name: 'TurnCost',
        summary: 'A turn’s spend. A field is left out when it is unknown, never set to zero.',
        members: {
          steps: 'Model steps run in the turn.',
          durationMs: 'How long the turn took.',
          inputTokens: 'Input tokens the model reported.',
          outputTokens: 'Output tokens the model reported.',
          cacheReadTokens: 'Cached input tokens the model reported.',
          costUsd: 'Dollars, when the model declares a price.',
        },
      },
    ],
  },
  {
    title: 'Context and loop',
    intro:
      'The loop dependencies a host replaces with `overrides`, and the relief that compacts a long thread.',
    entries: [
      {
        name: 'ContextRelief',
        summary: 'Supplies compaction when the thread nears the context window.',
      },
      {
        name: 'TurnDeps',
        summary: 'The dependencies one turn runs with. `overrides` replaces individual fields.',
      },
    ],
  },
]
