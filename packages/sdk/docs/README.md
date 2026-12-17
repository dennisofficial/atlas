# Atlas Agent SDK guides

[`@byatlas/agent-sdk`](https://www.npmjs.com/package/@byatlas/agent-sdk) runs the Atlas loop in your application. Vercel AI SDK 7 supplies the model interface. Atlas decides when to call the model again, execute a tool, wait for a person or stop.

[Send your first message](./getting-started.md) or [run an example](../examples/). Read these guides at https://docs.byatlas.io/sdk and every export in the [SDK reference](https://docs.byatlas.io/sdk/reference).

## What are you building?

- **Coding agent:** [Add file and shell tools](./tools.md#prebuilt-tools), [turn on the coding plugins](./plugins.md#ready-made-plugins), [ask before a tool runs](./durable.md#ask-before-a-tool-runs) and [limit the turn](./durable.md#stop-conditions-and-output).
- **Chat app:** [Build a web chatbot](./web-chat.md), [stream approvals through Vercel AI SDK UI](./ai-sdk.md#send-an-answer-from-react) and [read committed events](./events.md) after a reconnect.
- **Document assistant:** [Send a screenshot or PDF](./conversations.md#send-an-image-or-a-file) and [validate the final answer](./controls.md#validate-the-final-reply).
- **Automated workflow:** [Choose which tools can run](./controls.md#decide-which-tools-can-run), [set a budget](./controls.md#bound-a-turn) and [handle a failed turn](./troubleshooting.md).
- **CI worker:** [Queue a job and resume it](./durable.md), [check status from another process](./durable.md#check-from-a-different-process), [choose a database](./durable.md#pick-a-backend) and [handle an interrupted write](./durable.md#what-happens-to-unfinished-tools). Your application starts the worker.

## Choose an entry point

Import `createAgent` from `@byatlas/agent-sdk`. The same entry point exports the model, event, tool, plugin and storage contracts. Only `bashTool`, `fileTools` and `PathOutsideRootError` come from `@byatlas/agent-sdk/tools`.

For the exact version you installed, read `node_modules/@byatlas/agent-sdk/docs/reference.md`. The guides and complete examples also ship in the package, under `docs/` and `examples/`.

## Cookbooks

Each tutorial builds one program. Add the blocks in order to the files named in the steps. Compare your result with the working example at the end.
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

The SDK does not restore your workspace or guarantee that an external action happens exactly once. See [Limits](./limits.md).

## Extend the agent

- [Models](./models.md): set generation options, switch providers or implement a model port.
- [Conversations](./conversations.md): steer an active turn, send files and handle outcomes.
- [Vercel AI SDK](./ai-sdk.md): generate a reply, stream one or answer a tool request from React.
- [Plugins](./plugins.md): start from the coding and web plugins, or add prompts, hooks, tools and events.
- [Sub-agents](./sub-agents.md): delegate work with `subAgentsPlugin` or a tool of your own.
- [Advanced](./advanced.md): supply context compaction or change loop dependencies.
- [Analytics](./analytics.md): see what the SDK sends and how to opt out.
