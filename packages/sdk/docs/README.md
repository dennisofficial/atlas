# Atlas Agent SDK guides

[`@byatlas/agent-sdk`](https://www.npmjs.com/package/@byatlas/agent-sdk) runs the Atlas loop in your application. Vercel AI SDK 7 supplies the model interface. Atlas decides when to call the model again, execute a tool, wait for a person or stop.

[Send your first message](./getting-started.md) or [run an example](../examples/). Read these guides at https://docs.byatlas.io/sdk and every export in the [SDK reference](https://docs.byatlas.io/sdk/reference).

## What are you building?

- **Coding agent:** [Add file and shell tools](./tools.md#prebuilt-tools), [run them in a sandbox](./sandbox.md), [turn on the coding plugins](./plugins.md#ready-made-plugins), [ask before a tool runs](./durable.md#ask-before-a-tool-runs) and [limit the turn](./durable.md#stop-conditions-and-output).
- **Chat app:** [Build a web chatbot](./web-chat.md), [stream approvals through Vercel AI SDK UI](./ai-sdk.md#send-an-answer-from-react), [draw a saved or remote run](./ui-stream.md) and [read committed events](./events.md) after a reconnect.
- **Tool UI:** [Draw tool calls](./tool-parts.md) with the readers, or build the rows from [headless parts](./headless.md) that own the open state, the approvals and the accessibility.
- **Team chat bot:** [Answer Slack mentions with your agent](./chat.md) through the Chat SDK, with streamed replies and an Approve button.
- **Document assistant:** [Send a screenshot or PDF](./conversations.md#send-an-image-or-a-file) and [get a typed result](./controls.md#get-a-typed-result).
- **Automated workflow:** [Choose which tools can run](./controls.md#decide-which-tools-can-run), [set a budget](./controls.md#bound-a-turn) and [handle a failed turn](./troubleshooting.md).
- **Workflow app:** [Run the agent on the Workflow SDK](./workflow.md), one durable step per turn, and answer approvals through a hook.
- **CI worker:** [Queue a job and resume it](./durable.md), [check status from another process](./durable.md#check-from-a-different-process), [choose a database](./durable.md#pick-a-backend) and [handle an interrupted write](./durable.md#what-happens-to-unfinished-tools). Your application starts the worker.

## Choose an entry point

Import `createAgent` from `@byatlas/agent-sdk`. The same entry point exports the model, event, tool, plugin and storage contracts. Only `bashTool`, `fileTools` and `PathOutsideRootError` come from `@byatlas/agent-sdk/tools`. Sandbox providers come from `@byatlas/agent-sdk/sandbox`, the Vercel provider from `@byatlas/agent-sdk/sandbox/vercel`, and the eve adapter from `@byatlas/agent-sdk/sandbox/eve`. Test helpers come from `@byatlas/agent-sdk/testing`. The tool-call view model comes from `@byatlas/agent-sdk/tool-view`, and the unstyled web and native parts from `@byatlas/agent-sdk/tool-view/react` and `@byatlas/agent-sdk/tool-view/react-native`.

For the exact version you installed, read `node_modules/@byatlas/agent-sdk/docs/reference.md`. It documents the root entry point, and one page per subpath covers the rest: `reference-tools.md`, `reference-sandbox.md`, `reference-sandbox-vercel.md`, `reference-sandbox-eve.md`, `reference-workflow.md`, `reference-remote.md`, `reference-store.md`, `reference-store-sqlite.md`, `reference-store-postgres.md`, `reference-folder.md` and `reference-chat.md`. The guides and complete examples also ship in the package, under `docs/` and `examples/`.

To keep the prompt, the model and the tools in files, [put the agent in a folder](./agent-folder.md) and build it with `createAgentFromFolder`.

## Stream, transport and secrets

- [Draw a run with the AI SDK UI](./ui-stream.md): replay a stored thread or follow a live turn as UI chunks.
- [Draw tool calls](./tool-parts.md): narrow a live part or a stored row to its tool, title a group and read an edit diff.
- [Run the agent in one process and draw it in another](./remote.md): post the events, receive them, and run the loop in a sandbox with stored events and a pushed inbox.
- [Keep secrets out of the store and the screen](./redaction.md): redact text, tool input and tool output before the store, the UI and the wire.

## Headless components

Build the tool rows yourself, with the data and the behaviour already done. The parts carry no styles and no wording.
- [Headless tool calls](./headless.md). What headless means, the install, and which entry point to use.
- [The tool view model](./tool-view.md). `toolViewOf`, the typed target and measure, the detail, the counts and your own wording. Any framework or the server.
- [React parts](./headless-react.md). The parts, their props and `data-*` attributes, `asChild`, open state, approvals, styling and accessibility.
- [React Native parts](./headless-react-native.md). The same list on `View`, `Text` and `Pressable`.
- [Styled cards (shadcn registry)](./styled-cards.md). Install Atlas Cloud's cards with one command, then theme or edit them.

## Plugins

[Choose a plugin](./plugins.md) or [build your own](./plugins.md#definesdkplugin). Each built-in is optional.
- [Coding guidance](./coding-agent.md): give a reviewer a prompt that matches its tools.
- [Repository instructions](./instructions.md): load `AGENTS.md` at startup and when the agent touches a directory.
- [Skills](./skills.md): offer procedures and bundled references on demand.
- [Sub-agents](./sub-agents.md): delegate with separate tools and permissions.
- [MCP clients](./mcp.md): connect tools over stdio or Streamable HTTP, or bring your own client.
- [Web search and fetch](./web.md): read a URL or search with a Jina key.
- [Subscriptions](./subscriptions.md): receive notices from the event sources you provide.

## Cookbooks

Each tutorial builds one program. Add the blocks in order to the files named in the steps. Compare your result with the working example at the end.
- [Connect an event source](./subscription-adapter.md). Start a watch, wake an idle agent and release the listener.
- [Answer Slack mentions](./chat.md). Map a Chat SDK thread to an Atlas thread, stream the reply and approve a tool from a card.
- [Read a virtual workspace](./workspace-files.md). Use one file adapter for instructions and skills.
- [Run tools in a sandbox](./sandbox.md). Run bash and file tools as another user or in a Vercel microVM, and resume the same sandbox after a restart.
- [Stream a conversation](./streaming-chat.md). Print each part of a reply once and keep the context for a follow-up.
- [Build a web chatbot](./web-chat.md). Stream to AI SDK UI and restore a chat or a pending approval from SQLite after a reload.
- [Triage support tickets](./ticket-triage.md). Validate the model’s output with Zod and route uncertain cases to a person.
- [Look up an order](./order-lookup.md). Let the model supply the order number while your application selects the customer account.
- [Approve a refund](./approve-refund.md). Inspect a proposed tool call and approve or deny it from a second process.
- [Run a background job](./background-job.md). Queue a weekly digest, retry deliveries safely and read the validated result after a restart.
- [Delegate a review](./delegate-review.md). Let an editor ask a child agent to check a claim against the changelog.
- [Investigate a CI failure](./ci-investigator.md). Separate test output from instructions, ask a sub-agent to trace a refund bug and resume from SQLite.

## Choose what survives a restart

| Option                                | What it keeps                             | When to use it                            |
| ------------------------------------- | ----------------------------------------- | ----------------------------------------- |
| Default memory store                  | History until the process exits           | One-off calls and tests                   |
| [`fileStore`](./storage.md#filestore) | Conversation history on disk              | One writer, no durable queue              |
| [`sqliteRuntime`](./durable.md)       | History, pending inputs and worker leases | Persistent local disk, Bun or Node 22.13+ |
| [`postgresRuntime`](./durable.md)     | The same records in a shared database     | Workers on different machines             |
| [Workflow SDK](./workflow.md)         | Run and step state in a Workflow World    | The World runs and retries the steps      |

The SDK does not restore your workspace or guarantee that an external action happens exactly once. See [Limits](./limits.md).

## Extend the agent

- [Models](./models.md): set generation options, switch providers, use the AI Gateway or implement a model port.
- [Telemetry](./telemetry.md): emit OpenTelemetry GenAI spans and pass AI SDK telemetry settings.
- [Conversations](./conversations.md): steer an active turn, send files and handle outcomes.
- [Vercel AI SDK](./ai-sdk.md): generate a reply, stream one or answer a tool request from React.
- [Compaction](./compaction.md): see how a long thread is summarized, tune it or turn it off.
- [Advanced](./advanced.md): replace the default compaction or change loop dependencies.
- [Test your agent](./testing.md): script the model, assert on tool calls and write an eval with a judge.
- [Analytics](./analytics.md): see what the SDK sends and how to opt out.
