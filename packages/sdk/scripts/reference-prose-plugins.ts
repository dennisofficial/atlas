import type { ReferenceGroupProse } from './reference-prose-types'

export const pluginGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Plugins and prompts',
    intro:
      'A plugin adds tools, hooks, prompt fragments and event types. The SDK runs only part of the pod slot: the plugin’s tools, hooks and prompts. Every hook a plugin registers is composed with the hooks of the other plugins, then sorted by stage.',
    entries: [
      {
        name: 'defineSdkPlugin',
        summary:
          'Builds a plugin from the slots an in-process SDK plugin uses: a name, plus the tools, hooks, prompts and event bodies it adds. The slots the SDK ignores are filled with empty ones.',
        members: {
          args: 'The plugin: its name and the slots it fills. Every other slot is filled empty.',
        },
      },
      {
        name: 'SdkPluginArgs',
        summary: 'What `defineSdkPlugin` accepts.',
        members: {
          name: 'The plugin name. It labels the plugin when several are passed to one agent.',
          tools:
            'Builds the tools the plugin adds, from the context the agent passes once at creation.',
          hooks:
            'Builds the hooks the plugin adds, grouped by phase; each hook names its `order.stage`.',
          prompts: 'The prompt fragments added before every step.',
          events:
            'The zod bodies of the event types the plugin appends; an append of a type no plugin declares is rejected.',
        },
      },
      {
        name: 'definePlugin',
        summary: 'Builds a plugin with every slot named. The SDK runs only `pod`.',
        members: {
          plugin:
            'The plugin with every slot declared. A slot left out throws when the plugin is defined.',
        },
      },
      {
        name: 'Plugin',
        summary: 'A plugin: a name and its slots. Only `pod` runs in the SDK.',
        members: {
          name: 'The plugin name.',
          pod: 'The pod slot. The SDK runs its tools, hooks and prompts, and nothing else in the pod.',
          events: 'The zod bodies of the event types the plugin appends.',
          views: 'Host view folds. The SDK builds none and renders none.',
          hostViews:
            'Folded views the host renders. Unused by the SDK, and absent when a plugin leaves it out.',
          commands: 'Slash commands. The SDK builds none and runs none.',
          control: 'Control-plane hooks and commands. The SDK builds them and never runs them.',
          client: 'Client hooks and transcript folds. The SDK ignores this slot.',
          transport:
            'How the plugin reaches its daemon: `stream`, or `none` when it runs in this process.',
        },
      },
      {
        name: 'webPlugin',
        summary:
          'A ready plugin with the `web_search` and `web_fetch` tools and a reminder to treat page content as data. `web_search` needs a Jina key; without one `web_fetch` reads pages over plain HTTP.',
        members: {
          jinaKey:
            'Returns the Jina reader and search key when the agent is created, or `undefined` to run without one. Without it `web_search` fails and `web_fetch` reads directly, so `selector`, `remove`, `waitFor`, `render` and `page` are not applied.',
          fetcher: 'Replaces `fetch` for both tools, for a proxy or a test double.',
        },
      },
      {
        name: 'PromptFragment',
        summary:
          'Adds prompt text to every turn: subclass it with an `id` and `text`, then pass an instance in a plugin’s `prompts`.',
        members: {
          id: 'The fragment id, which names it among a plugin’s prompts.',
          applies:
            'Whether this fragment belongs in the step. The default includes every fragment.',
          text: 'The text this fragment adds, composed from the prompt context the step presents.',
        },
      },
      {
        name: 'PromptContext',
        summary: 'What a prompt fragment can read when it composes its text.',
        members: {
          toolNames: 'Names of the tools active for this model step.',
          groups: 'Prompt groups enabled by a host. Always an empty list in the embedded SDK.',
          provider: 'The provider id and model id the prompt is composed for.',
          projectDirectory: 'The directory the agent works in.',
          placement: 'Host execution location. Not supplied by the embedded SDK.',
          runner: 'Host runner information. Not supplied by the embedded SDK.',
          spawner: 'The parent session on a host. Not supplied by the embedded SDK.',
        },
      },
      {
        name: 'EStage',
        summary:
          'The hook stage a plugin hook names in its `order.stage`. Guard runs first, then policy, then observe.',
        members: {
          Guard:
            'Sorts first. A guard hook refuses or narrows a call before the later stages see it.',
          Policy: 'Sorts second, after every guard hook and before every observe hook.',
          Observe:
            'Sorts last. It adds context and drafts; its allow cannot override another hook’s denial.',
        },
      },
      {
        name: 'SdkEventNotDeclaredError',
        summary:
          'An appended body did not match a core event or a registered plugin schema. The entire batch is rejected.',
        members: {
          type: 'The event type the rejected append named.',
        },
      },
      {
        name: 'SdkUnsupportedError',
        summary:
          'A plugin member needs the daemon or the control plane, which the in-process SDK has no way to provide.',
        members: {
          member:
            'The context member the SDK cannot provide, such as `call`, `view` or `control.memory`.',
        },
      },
    ],
  },
  {
    title: 'AI SDK adapter and spend',
    intro:
      '`asAiSdkAgent` exposes an Atlas agent through the AI SDK’s `generate` and `stream`, one Atlas turn per AI SDK call. `TurnCost` is the spend of one turn.',
    entries: [
      {
        name: 'asAiSdkAgent',
        summary:
          'Wraps an agent as an AI SDK agent, so `generate`, `stream` and `createAgentUIStreamResponse` work. Each AI SDK call runs one turn on the agent’s current thread.',
        members: {
          agent: 'The Atlas agent to expose. Use one agent, and so one thread, per conversation.',
          id: 'The optional adapter identifier. It labels the AI SDK agent, not the Atlas thread.',
          tools:
            'The tools the AI SDK agent declares to its caller, for the client to render. Atlas runs the tools its own plugins and options give it.',
        },
      },
      {
        name: 'AtlasAiSdkAgent',
        summary:
          'An AI SDK agent over one Atlas thread. `generate` and `stream` return the AI SDK result plus `atlasResult`, the Atlas turn outcome. Its type parameters are the tool set and the output type.',
        members: {
          version: 'The AI SDK agent version, `agent-v1`.',
          id: 'The adapter identifier from the options, or `undefined` when they name none.',
          tools: 'The tools the AI SDK agent declares to its caller, for the client to render.',
          generate:
            'Runs one Atlas turn, then resolves with the AI SDK text result and `atlasResult`.',
          stream:
            'Runs one Atlas turn through the AI SDK stream. `atlasResult` is a promise that settles when the turn ends.',
        },
      },
      {
        name: 'TurnCost',
        summary: 'A turn’s spend. A field is left out when it is unknown, never set to zero.',
        members: {
          steps: 'Model steps the turn ran.',
          durationMs: 'How long the turn took, in milliseconds.',
          inputTokens:
            'Input tokens summed over the turn’s steps, present only when a step reported usage.',
          outputTokens:
            'Output tokens summed over the turn’s steps, present only when a step reported usage.',
          cacheReadTokens:
            'Cached input tokens the turn read, reported alongside the other token counts.',
          costUsd:
            'Dollars for the turn, present when the gateway reports a charge or the model declares a price.',
          source:
            'Where `costUsd` came from: `ESpendSource.Gateway` for the gateway’s own charge, `ESpendSource.Catalogue` for an estimate from the model price card.',
        },
      },
      {
        name: 'ESpendSource',
        summary:
          'Where a turn’s dollars came from. `Gateway` is the charge the AI Gateway reported; `Catalogue` is the SDK’s estimate from the model catalogue price.',
        members: {
          Gateway: 'The AI Gateway reported this charge for the model calls.',
          Catalogue: 'The SDK estimated the charge from the model’s catalogue price.',
        },
      },
    ],
  },
  {
    title: 'Context and loop',
    intro:
      'The loop dependencies a host can replace with `overrides`, and the relief that compacts a long thread. `TurnDeps` is the full set a turn runs with; `overrides` names eight of its fields.',
    entries: [
      {
        name: 'ContextRelief',
        summary: 'Supplies compaction when the thread nears the context window.',
        members: {
          decide:
            'Reads the projected token count and the window, and chooses to hold, nudge or rotate.',
          relieve: 'Applies the choice and reports whether it rotated, nudged or held.',
        },
      },
      {
        name: 'TurnDeps',
        summary: 'The dependencies one turn runs with. `overrides` replaces individual fields.',
        members: {
          record:
            'The thread record: appends drafts and reads the composed events the loop settles against.',
          modelContext:
            'Reads the events the model is shown, apart from the full record the loop settles against.',
          logPort:
            'The structured log sink. The SDK passes none, so nothing is logged until you supply one.',
          model: 'The model the loop steps: one streamed call per step.',
          ids: 'Mints thread, run, event and call ids.',
          assembly:
            'Builds the system prompt and the thread into the provider prompt before each step.',
          tools: 'The tool declarations offered to the model this step.',
          onChunk: 'Filters each stream chunk before it is recorded; return `null` to drop it.',
          output: 'Emits step and retry events to the caller’s live stream.',
          dispatch: 'Runs one tool call and returns the drafts it committed.',
          hooks: 'The plugin hooks the loop runs at each phase.',
          uploads: 'Places the files a user message carried into the working directory.',
          mediaUrls: 'Resolves a url for each image the prompt carries.',
          intake: 'The queue of messages and notices waiting for the next step.',
          contextRelief: 'Compaction that runs when the projected thread nears the window.',
          expandContext: 'Turns the context a message carries into the drafts that precede it.',
          spend: 'The turn ledger, with its clock and its telemetry.',
          applyLoopCut:
            'Truncates the thread to a sequence number and writes the notice that says so.',
          onLoopCut: 'Called with the cut the loop applied.',
          watchLoop: 'Judges whether the turn is stuck in a loop and returns a verdict.',
          onLoopWatch: 'Called when the watchdog starts watching a loop it suspects.',
          onLoopWatchCut: 'Called when the watchdog cuts the loop, with the step count it reached.',
          onLoopStop: 'Called when the watchdog stops the turn instead of cutting the loop.',
          launchDirectory: 'The working directory tools and assembly see for this turn.',
          retry:
            'The retry policy, and the clock, sleep and jitter the loop uses between model attempts.',
          sleepPrevention:
            'Holds the machine awake across the turn; `acquire` returns the release.',
          waitState: 'Reports when the turn waits on a slow model, so the caller can show it.',
          detachTool:
            'Returns true for a call whose result arrives outside the turn, so the loop stops waiting for it.',
          endsTurn:
            'Returns true for a settled call the turn ends on, such as the tool that carries its result.',
          normalizeFailure:
            'Turns a provider error into the normalized failure the loop retries and reports.',
          failureDiagnostics: 'Adds fields to the diagnostics a failed step records.',
          onceLedger:
            'Remembers a decision by key, so a retried or resumed step runs its side effect once.',
          trace:
            'The observability port the loop opens spans on. The SDK passes none, so spans are no-ops.',
          firstToken: 'Times the first streamed chunk of each step.',
          preferBilledUsd:
            'States the gateway charge a step reported instead of the catalogue price. The SDK sets it; Atlas Cloud leaves it off and keeps its catalogue pricing.',
        },
      },
    ],
  },
  {
    title: 'Chat restore',
    intro:
      '`restoreChat` turns a stored thread back into AI SDK UI messages, so a reloaded tab shows the conversation without another model call.',
    entries: [
      {
        name: 'restoreChat',
        summary:
          'Reads the committed thread and its status, and projects them into `messages` for `useChat`, plus `pendingApproval` when a tool call still waits. It starts no turn and writes nothing.',
        members: {
          args: 'The agent whose thread is read, with the `RestoreChatOptions` opt-ins beside it.',
        },
      },
      {
        name: 'RestoreChatOptions',
        summary:
          'Choose which stored details to send to the UI. Review the pending input before you share a restored chat.',
        members: {
          includeReasoning:
            'Include the assistant’s reasoning parts. The model’s working is left out by default.',
          includeOtherLanes:
            'Include `user-said` rows from lanes other than the operator’s. Left out by default.',
          includeAttachments:
            'Include the images and files a user message carried, as file parts. Left out by default.',
          includeToolInputs:
            'Show all tool inputs, or only the ones a function chooses. By default only the input awaiting a decision is visible.',
          includeToolResults:
            'Use `true` for raw results and errors or a function to choose what to show. Defaults to hidden results and generic errors.',
        },
      },
      {
        name: 'RestoredToolInput',
        summary:
          'The tool call a function form of `includeToolInputs` inspects. Return the value to show, or `undefined` to withhold the input.',
        members: {
          callId: 'The tool call id, so one call is singled out.',
          toolName: 'The tool name, so one tool is singled out.',
          input:
            'The input the model sent, as stored. The returned value is redacted before it reaches the UI.',
        },
      },
      {
        name: 'RestoredChat',
        summary: 'What `restoreChat` reads from one thread.',
        members: {
          status: 'The thread’s status at the moment it was read.',
          messages: 'The thread as AI SDK UI messages, oldest first.',
          pendingApproval: 'The tool call that still waits for an answer, when one does.',
        },
      },
    ],
  },
]
