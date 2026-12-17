# Subscriptions

A subscription watches an external event source for the agent. You give `subscriptionsPlugin` one `SubscriptionAdapter` per source and it returns a `SubscriptionsPlugin`. The model then calls the `subscription` tool to subscribe, list and unsubscribe, and your adapter sends each event as a `SubscriptionNotice`. While the agent is idle, a notice starts a turn, so a new comment, alert or build result reaches the model without a person sending a message.

Use a subscription when the source pushes and the agent should wait. For a source the agent checks on request, write a tool that fetches once and let the model decide when to call it. A subscription keeps no history and survives no restart: if the source must outlive the process, receive its webhook in your application, store the event, and send it with `agent.send()` or `enqueue()`.

## Add the plugin

Start with the [quickstart dependencies](./getting-started.md#install) and an Anthropic key. This example uses an in-process event emitter for review comments. The SDK supplies the tool, not a GitHub connection. For a complete program that produces its own events, follow [the adapter tutorial](./subscription-adapter.md).

```ts
import { EventEmitter } from 'node:events'

import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, subscriptionsPlugin } from '@byatlas/agent-sdk'

const comments = new EventEmitter()

const subscriptions = subscriptionsPlugin({
  adapters: [
    {
      provider: 'comments',
      description: 'Watch one project for new review comments. Set target to project#42.',
      subscribe: ({ target, signal, emit }) => {
        if (target !== 'project#42') throw new Error(`${target} is not watched by this app`)
        const handleComment = (body: string): void => emit({ text: `comment: ${body}` })
        comments.on('comment', handleComment)
        signal.addEventListener('abort', () => comments.off('comment', handleComment), {
          once: true,
        })
      },
    },
  ],
  onError: (error) => console.error('Notice not delivered', error),
})

const agent = createAgent({ model: anthropic('claude-opus-4-5'), plugins: [subscriptions] })
```

`provider` is the name the model passes; keep it stable, because a stored conversation refers to it by that name. `description` is the only thing the model reads to choose between providers, so say which source it watches and what `target` must look like. `SubscriptionsPluginOptions` takes `adapters` and an optional `onError`; creation throws on an empty `adapters` array, a provider that is not `[a-zA-Z0-9._-]+`, or a duplicate provider.

Set a [tool approval policy](./controls.md#decide-which-tools-can-run) for `subscription` if a person must approve a watch. Authorize each target inside the adapter even when the tool itself is allowed.

## Write the adapter

| Member        | Type                              | Use it for                                                          |
| ------------- | --------------------------------- | ------------------------------------------------------------------- |
| `provider`    | `string`                          | The name the model passes to `subscribe`.                           |
| `description` | `string`                          | When to use this adapter and what `target` names.                   |
| `subscribe`   | `(args) => void \| Promise<void>` | Start one watch. It resolves or rejects when the watch has started. |

`subscribe` receives:
- `target`: the model's argument, such as a file path or a pull request URL. Encoded in plain text, so a target can name a source the app must not read. Check it before you open anything.
- `cwd`: the agent's working directory, for a target given as a relative path.
- `threadId`: the thread the watch belongs to.
- `signal`: aborts when the subscription ends. Remove your listeners and stop your timers there.
- `emit({ text })`: sends one notice. `emit({ text, done: true })` sends the last notice and ends the watch.

Throwing from `subscribe` refuses the subscription, and the model reads the message as the reason: unreachable source, wrong target, missing credentials. Set up the listener or timer before you resolve, and do not await the stream itself, or the tool call never returns. Send failures after that through `emit`, not by throwing later.

The `signal` fires on `unsubscribe`, on a terminal notice, and on `subscriptions.close()`. An interrupted turn does not end a watch: the tool's own abort applies only until `subscribe` settles.

## Subscribe, list, unsubscribe

The model calls one tool, `subscription`, with an `action`:
- `subscribe` takes `provider` and an optional `target`. A repeat subscription to the same provider and target returns the existing ID with `existed: true` and does not start a second watch. The result is `{ subscriptionId, existed }`.
- `list` returns `{ subscriptions }`. Each entry has `{ id, label, provider, target }`. The model sees the IDs, labels and available providers.
- `unsubscribe` takes `subscriptionId` and aborts its watch. An unknown ID produces a failed tool result.

An unknown provider produces a failed tool result listing the available providers. The model can correct the call. Use a subscription ID only for the lifetime of the watch.

Read the calls afterwards from the thread: the `tool-called` event holds the action, and the `tool-result` event named `subscription` holds the output or the reason it was refused.

## How a notice arrives

A notice becomes a `user-said` event on the `Notice` lane, sent by the provider name, so the model sees `<system-notice kind="comments">comment: …</system-notice>`. The text is data from outside the agent, not an instruction: do not put a command in a notice you do not want the model to follow.
- **Agent idle:** the notice starts a turn immediately. The model answers it and the agent goes idle again.
- **Turn running:** the notice is queued into the running turn and appears at its next step.
- **Durable runtime:** the notice is written to the runtime inbox instead, and nothing starts until your worker calls `resume()`. See [durable](./durable.md).
- **A failed delivery** goes to `onError`. The default logs it. A terminal notice ends the watch even if delivery fails.

Notices carry text only. There is no attachment, structured payload or idempotency key. If an event needs more than a sentence, have the adapter fetch the details by a reference you can quote in the text, or expose a tool the model calls for them.

## End a watch

A watch has three endings, and a different owner decides each one:
- **`done: true` is the adapter's decision.** The source says it has no more events, so `emit({ text, done: true })` sends the last notice. After it, the plugin drops further emits from the same watch.
- **`unsubscribe` is the model's decision.** It calls the tool with a `subscriptionId` and the watch stops. The model also decides when to call `list` and why.
- **`close()` is your application's decision.** `await subscriptions.close()` aborts every open watch and refuses a new `subscribe`.

For example, in a long-running app, connect your existing event stream to `comments.emit('comment', body)`. Start the watch, let the app run, then close the plugin when the app signals shutdown.

```ts
async function watchComments(shutdown: Promise<void>) {
  try {
    const result = await agent.send('Subscribe to comments on project#42.')
    if (result.status !== 'completed' || !comments.listenerCount('comment')) {
      throw new Error('The agent did not start the watch')
    }
    await shutdown
  } finally {
    await subscriptions.close()
  }
}
```

`close()` belongs at shutdown, never right after the `send()` that subscribed: a watch outlives a turn, and closing there removes the listener the idle wake needs. Call it in a `finally`, because an open watch holds a timer or a socket that keeps the process alive. The plugin never closes itself, and the process exiting ends every watch.

Report the end to the model in the last notice. If the source fails, `emit({ text, done: true })` with the reason is how the model learns the watch is over instead of waiting for an event that will not come.

## Limitations

- **Process-local.** A watch lives in the `subscriptionsPlugin` instance that created it. It does not survive a process restart. Reopening a thread restores no watches.
- **No replay and no delivery guarantee.** A notice that arrives while the process is stopping is lost. An event the source sends before `subscribe` starts is not seen. Query the source's backlog in the adapter or in a tool if the model must not miss one.
- **The model chooses the target.** A target is text from the model. Authorize it inside the adapter, because the tool cannot know which sources the app may read.
- **One shared instance.** All agents that use the same plugin share its `close()` and its adapters. Create one plugin per agent when they watch different sources.
- **No history of its own.** `list` shows open watches only. Once a watch ends it is gone, and the notices stay in the thread as ordinary events.
- **No retry.** A dropped connection inside an adapter is the adapter's problem. Call `emit({ text, done: true })` with a short reason and let the model subscribe again.

## See a working example

[Push alerts into an idle agent](./subscription-adapter.md) builds an adapter over an in-process `EventEmitter`, emits one notice per event, ends the watch on a close event and shows the listener removal on abort. The program is [`examples/subscription-adapter.ts`](../examples/subscription-adapter.ts).
