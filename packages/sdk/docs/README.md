# Atlas Agent SDK guides

[`@byatlas/agent-sdk`](https://www.npmjs.com/package/@byatlas/agent-sdk) runs the Atlas loop in your application. Vercel AI SDK 7 supplies the model interface. Atlas decides when to call the model again, execute a tool, wait for a person or stop.

[Send your first message](./getting-started.md) or [run an example](../examples/). Read these guides at https://docs.byatlas.io/sdk and every export in the [SDK reference](https://docs.byatlas.io/sdk/reference).

## What are you building?

- **Coding agent:** [Add file and shell tools](./tools.md#prebuilt-tools), [ask before a tool runs](./durable.md#ask-before-a-tool-runs) and [limit the turn](./durable.md#stop-conditions-and-output).
- **Chat app:** [Keep one thread per conversation](./conversations.md), [stream replies to AI SDK UI](./durable.md#use-ai-sdk-ui) and [read committed events](./events.md) after a reconnect.
- **CI worker:** [Queue a job and resume it](./durable.md), [check status from another process](./durable.md#check-from-a-different-process), [choose a database](./durable.md#pick-a-backend) and [handle an interrupted write](./durable.md#what-happens-to-unfinished-tools). Your application starts the worker.

## Cookbook

[Investigate a CI failure](./ci-investigator.md). Queue a failed build, restart the worker and watch a sub-agent trace a refund bug. Inspect all four message lanes in the model request.

## Choose what survives a restart

| Option                                | What it keeps                             | When to use it                            |
| ------------------------------------- | ----------------------------------------- | ----------------------------------------- |
| Default memory store                  | History until the process exits           | One-off calls and tests                   |
| [`fileStore`](./storage.md#filestore) | Conversation history on disk              | One writer, no durable queue              |
| [`sqliteRuntime`](./durable.md)       | History, pending inputs and worker leases | Persistent local disk, Bun or Node 22.13+ |
| [`postgresRuntime`](./durable.md)     | The same records in a shared database     | Workers on different machines             |

The SDK does not restore your workspace or guarantee that an external action happens exactly once. See [Limits](./limits.md).

## Extend the agent

- [Models](./models.md): change providers or implement a model port.
- [Plugins](./plugins.md): add prompts, hooks, tools and events.
- [Sub-agents](./sub-agents.md): delegate work to a separate thread.
- [Advanced](./advanced.md): supply context compaction or change loop dependencies.
- [Analytics](./analytics.md): see what the SDK sends and how to opt out.
