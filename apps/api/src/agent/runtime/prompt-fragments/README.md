# Writing Atlas prompts

Give the agent clear responsibilities, useful tools and the freedom to choose how to reach the goal. A shorter prompt is useful when it removes distractions. Never trade away a necessary trigger, safety constraint or verification step for a lower character count.

## Put each instruction in one place

| If the agent needs to know…                                          | Put it in…                                                       |
| -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Who can authorize an action, what success means, or how to verify it | A shared fragment in this directory                              |
| That a feature exists and when to reach for it                       | One feature line from the plugin that owns it                    |
| How to call a tool or interpret its result                           | The tool description or result                                   |
| A procedure, worked example or configuration format                  | A reference page in the built-in `atlas` skill                   |
| Something that depends on current state                              | The notice, hook or context resource for that state              |
| The job of a particular sub-agent                                    | Its contract in `plugins/crew/src/core/agent-types.ts`           |
| A project convention or an operator preference                       | Project instructions or operator settings, not the shared prompt |

Tool descriptions also consume context. Moving a tutorial from the system prompt to an eager tool does not save that space. Keep the discovery line short. Put the detail where the agent can request it without loading unrelated pages.

### Example: subscriptions

Name the capability **Subscriptions**, not GitHub. The `subscription` tool lists available providers. GitHub pull requests and workflow runs are providers, not separate features. Describe only providers the tool supports. When another provider ships, extend discovery and its reference material, not the global workflow for every task.

Keep the trigger to subscribe after opening or pushing to a PR in the main prompt. Missing it can leave the thread asleep. Put target examples, queue behavior and feedback procedures in `references/subscriptions.md`. An event should describe what changed, not repeat the handbook. Send unchanged context only once while it remains available.

## Write in simplified technical English

Use STE as an editing style, not a vocabulary restriction. Keep technical names exact.
- Use short, active sentences. Give one instruction at a time. Use the same term for the same concept.
- State the condition and outcome. Explain why when the reason helps the agent decide. Reserve “always” and “never” for real constraints.
- Protect the main thread's context. Delegate when the conclusion matters more than the intermediate output. Do not use the number of files or tool calls as the threshold. A handoff can lose detail.
- Let the agent choose whether a task list, advisor or durable note helps. Do not require a second project of planning documents.
- Describe what the client can render. Do not dictate a chart type or response layout.
- Do not reread a file just to confirm an edit. The active conversation contains the edit arguments and success result. A formatter, another writer or compaction can justify reading again.
- Keep authority, privacy, publication and local verification explicit. A skill must not be the only place the agent can discover a rule it must follow before calling a tool.

## Add or change a fragment

1. Check the assembled prompt, tool descriptions and existing skills for the same rule. Remove duplicates rather than adding another reminder.
2. Give the fragment a stable `id`. Register shared fragments in `../prompt.ts`. A plugin contributes its own `pod.prompts` entries. The feature heading comes before the plugin lines. Start each line with `- Feature: ` and name the capability in operator terms.
3. Match `applies(ctx)` to tool access. For example, a main-thread-only tool must not be advertised to sub-agents. Avoid model-specific wording unless a repeatable failure warrants it. Gate that exception narrowly, as in `models.ts`.
4. Add detailed guidance under `plugins/skills/skills/atlas/references/`. Link the page in `SKILL.md`. Use `skill` with `name: "atlas"` and the relative `path` to read one page. Run `bun run generate` in `plugins/skills` to refresh the embedded skill.
5. Test required facts, role boundaries and reference availability. Avoid snapshots of whole paragraphs. Run `bun test src/agent/runtime/prompt-fragments src/agent/runtime/__tests__/prompt.spec.ts` in `apps/api`, then `bun test` in the affected plugin packages.

## Check what reaches the model

`agentHostPrompt` compiles the host and plugin fragments. Compare `compiled.parts` by id and character count. Inspect the joined text with the same model, project, plugins and prompt groups before and after. Check both the main thread and `SUB_AGENT_PROMPT_GROUPS`. Separately inspect tool descriptions, the first message and later notices. Characters are not tokens. Do not compare one layer to another system's full request.

The 2026-12-16 comparison of Claude Code 2.1.348 illustrated why this matters. In scripted first turns with the same fixture, Opus 4.6 and 5.5 received different system text lengths (28,434 and 7,207 characters). Plan mode added a reminder without enlarging the 5.5 system block. A sample skill added its description but not its body. Text present in a binary was not necessarily active. These observations suggest where to put instructions, not that a shorter prompt works better on every model.

For a behavior change, compare representative tasks across supported models. Check completion, missed actions, unnecessary reads, main-thread context, total cost and latency. Keep only guidance that improves the outcome.
