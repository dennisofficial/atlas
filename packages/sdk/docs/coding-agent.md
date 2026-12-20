# Coding guidance

Build a reviewer that can explain the project but cannot edit it. `codingAgentPlugin` adds instructions for a coding task. It grants no tools and reads no files. You decide what the agent can do.

## Choose a model and a workspace

Follow the [quickstart](./getting-started.md#install) to install the SDK and Anthropic provider. Set `ANTHROPIC_API_KEY` in your environment. Create `review.ts` in a project with a `README.md` and add the TypeScript blocks in order. With no key, run the same program on a scripted model instead: see [Testing](./testing.md).

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { codingAgentPlugin, createAgent } from '@byatlas/agent-sdk'
import { fileTools } from '@byatlas/agent-sdk/tools'

const cwd = process.cwd()
const model = anthropic('claude-opus-4-5')
```

## Grant only inspection tools

`fileTools` includes `write`, `edit` and `multi_edit`. Select the tools you need instead of asking the model not to use the rest. Run this example only where it is appropriate to send file contents to your provider.

```ts
const inspect = new Set(['read', 'grep', 'glob'])
const tools = Object.fromEntries(
  Object.entries(fileTools({ root: cwd })).filter(([name]) => inspect.has(name)),
)
```

## Add guidance

Give `systemPrompt` the task-specific rule. The plugin appends the general advice: work from evidence, verify the result and cite files with line numbers.

```ts
const agent = createAgent({
  cwd,
  model,
  systemPrompt: 'Review the setup steps for a first-time contributor.',
  tools,
  plugins: [codingAgentPlugin()],
  maxSteps: 6,
})
```

The plugin checks `PromptContext.toolNames` when it builds the prompt. Here it names `read`, `grep` and `glob`, but gives no directions to edit or run a command. If you add [shell or editing tools](./tools.md#prebuilt-tools), the same plugin adds guidance for those tools. A tool that needs approval can still be present. Use [tool approvals](./controls.md#decide-which-tools-can-run) to enforce a policy.

## Check the result

Ask for something the model has to read. Inspect the tool history rather than relying on a claim that it read the file.

```ts
const result = await agent.send(
  'Read README.md. Which setup step should I run first? Cite the line.',
)
console.log(result.status, result.text)
for (const event of await agent.history()) {
  if (event.type === 'tool-result') console.log(event.name, event.error?.message ?? 'ok')
}
```

Run `bun review.ts`. Look for `read ok` and compare the cited line with your file. The model chooses which calls to make. If you need repository rules on every turn, add [repository instructions](./instructions.md). To offer procedures on demand, add [skills](./skills.md). Neither comes with the coding prompt.

## See a working example

[Read-only reviewer](../examples/review.ts) contains the program above. [Coding agent](../examples/coding-agent.ts) combines the prompt with instructions, skills, a child reviewer, web tools and optional MCP. That example gates writes, shell and MCP calls behind `ALLOW_CHANGES=1`. Check the workspace and server before enabling them.
