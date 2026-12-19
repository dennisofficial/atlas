# Cookbook: stream a multi-turn chat

A traveller types `Plan three days in Rome.` and watches the itinerary appear word by word. Then they type `Make the last day a day trip.` and the plan you just streamed has to be there as context. Print the answer twice, or lose the first turn, and the chat feels broken.

Build a terminal chat in one file. One agent keeps the thread, the loop streams each reply and Ctrl-C leaves the process clean.

You need Bun and an OpenAI-compatible chat model that can stream and follow a conversation. The assistant calls no tools, so the model needs no tool calling.

## 1. Point the agent at a model

In an empty directory, install the dependencies. Create `chat.ts` and add each TypeScript block below to that file, in order.

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
```

Set `baseURL` to your server’s OpenAI-compatible URL, including `/v1`. The client appends the chat route. Use `MODEL_ID` to select a model and `MODEL_API_KEY` if your server requires one. `includeUsage` asks the server to send token counts with the stream. If your server rejects `stream_options`, [omit this setting](./models.md#token-usage-from-an-openai-compatible-endpoint).

```ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAgent } from '@byatlas/agent-sdk'
import { createInterface } from 'node:readline/promises'

const provider = createOpenAICompatible({
  name: 'local',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})

const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')
```

Create the agent once, outside the input loop. The SDK keeps the conversation in memory by default. Reusing the same agent lets the model see the Rome itinerary when the traveller asks about “the last day”.

```ts
const agent = createAgent({
  model,
  systemPrompt: [
    'You plan short trips. Reply with one line per day, at most five lines.',
    'Reuse every detail the traveller already gave you before asking anything.',
    'Ask exactly one question when the request is too vague to plan.',
  ].join('\n'),
})
```

## 2. Write the deltas as they arrive

Subscribe to `chunk` once, before the first `send()`. Each `text-delta` adds a piece of the reply while the turn is still running.

```ts
let streamed = false

agent.on('chunk', ({ chunk }) => {
  if (chunk.type === 'text-start') {
    // A turn that calls a tool writes text more than once, so keep the blocks apart.
    if (streamed) process.stdout.write('\n\n')
    return
  }
  if (chunk.type !== 'text-delta') return
  streamed = true
  process.stdout.write(chunk.text)
})
```

`text-delta` carries the words. `text-start` and `text-end` bracket one block of text, and one turn can hold several blocks when a tool call sits between them. The blank line keeps two blocks from running into one sentence.

## 3. Never print the reply twice

The turn result also holds the finished reply in `outcome.text`. Write that after the deltas and the traveller reads the itinerary a second time. Keep a flag per turn instead, and use `outcome.text` only for a turn that streamed nothing.

```ts
async function ask(text: string): Promise<void> {
  streamed = false

  const outcome = await agent.send(text)

  if (outcome.status === 'failed') {
    console.error(`\nplan! ${outcome.message}`)
    return
  }
  if (outcome.status === 'interrupted') {
    console.error('\nplan! stopped before the answer finished')
    return
  }
  if (outcome.status !== 'completed') {
    console.error(`\nplan! the turn ended ${outcome.status}`)
    return
  }
  // A provider can finish without deltas; the completed turn still has the text.
  if (!streamed && outcome.text !== undefined) process.stdout.write(outcome.text)
}
```

Reset `streamed` before each turn. If a turn fails after some text has appeared, report the error rather than presenting that partial reply as a complete answer.

## 4. Read lines without hanging

Read one line at a time and wait for `ask()` to finish before sending the next one. Otherwise a second `send()` can [steer the current turn](./conversations.md#steer-a-running-turn). The loop ends when input closes or the traveller types `quit`.

```ts
const terminal = createInterface({ input: process.stdin, output: process.stdout })

terminal.on('SIGINT', () => {
  agent.interrupt()
  terminal.close()
})

process.stdout.write('you> ')
for await (const line of terminal) {
  const text = line.trim()
  if (text.length === 0) {
    process.stdout.write('you> ')
    continue
  }
  if (text === 'quit') break
  process.stdout.write('\nplan> ')
  await ask(text)
  process.stdout.write('\nyou> ')
}
```

Ctrl-C during a model call now stops that call and closes the terminal. The loop finishes the turn it is in, asks for no further line and ends.

## 5. Report what the thread kept

When the loop ends, count the traveller’s messages in the thread record. Don’t count `chunk` events. One question can produce many chunks.

```ts
const history = await agent.history()
const asked = history.filter((event) => event.type === 'user-said')
console.log(`\nbye. ${asked.length} questions kept in this thread.`)
```

## 6. Run it

Start your model server. Substitute its URL and model ID below. Set `MODEL_API_KEY` only if your server requires one.

```sh
export MODEL_BASE_URL=http://127.0.0.1:8080/v1
export MODEL_ID=qwen3
bun chat.ts
```

Try these three lines at the `you>` prompt:

```text
Plan three days in Rome.
Make the last day a day trip.
quit
```

Check that the second reply still refers to Rome even though you didn’t repeat the city. The last line should read `bye. 2 questions kept in this thread.`

Two failures are worth seeing. Delete the `!streamed` guard from step 3 and every reply prints twice, because the same text arrives as deltas and again in `outcome.text`. Stop your model server between two questions and the turn ends `failed`: you get `plan! …` and the next prompt, and both questions are still in the thread.

To keep the thread after the process exits, pass a [`fileStore`](./storage.md#filestore) as `store` and a fixed `threadId` to `createAgent`. The next run loads the same conversation and the traveller can still say “the last day”.

To stream the same conversation into a browser instead of a terminal, see [Build a web chatbot](./web-chat.md). When the agent runs in another process, `liveEvents(agent)` and `toUIMessageStream` carry the same turn over HTTP; see [Draw a run](./ui-stream.md) and [Remote transport](./remote.md).

## See a working example

[Open the complete streaming chat](../examples/streaming-chat.ts). Copy it beside `chat.ts` and run it with the same settings:

```sh
cp node_modules/@byatlas/agent-sdk/examples/streaming-chat.ts .
bun streaming-chat.ts
```
