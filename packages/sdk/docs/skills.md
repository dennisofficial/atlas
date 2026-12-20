# Skills

A skill is a packaged procedure: a short description the model sees, and a body it loads only when the work calls for it. `skillsPlugin` finds skills in the workspace, lists them in the prompt and adds the `skill` tool.

For example, give a release assistant a reusable checklist. Install the [quickstart dependencies](./getting-started.md#install), set `ANTHROPIC_API_KEY` and save this as `skills.ts` in a trusted checkout. With no key, run the same program on a scripted model: see [Testing](./testing.md).

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, skillsPlugin } from '@byatlas/agent-sdk'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  cwd: process.cwd(),
  plugins: [skillsPlugin()],
})
```

## Where it looks

By default the plugin reads `.agents/skills` under the agent's `cwd`. Each direct child is one skill, in either form:

```text
.agents/skills/
  release/
    SKILL.md
    references/checklist.md
  review.md
```

- A directory skill holds a `SKILL.md` (the name is matched without case) and may hold any files it references.
- A flat skill is one `.md` file. It has no directory, so it bundles no files.
- The plugin does not search deeper than one level. A directory without `SKILL.md` is ignored.

Both forms use frontmatter. Create `.agents/skills/release/SKILL.md`:

```markdown
---

name: release
description: Prepare a release for the current repository.
when_to_use: The operator names a version to ship.
---

Run the release checklist for $ARGUMENTS.
Read references/checklist.md before you tag.
```

Put a specific check such as “Verify the changelog” in `.agents/skills/release/references/checklist.md`.

`name` defaults to the directory or file name and is lowercased. Give every skill a description: it is the line the model selects from. `when_to_use` is optional and is appended to the description as `Use when: …`. `disable-model-invocation: true` keeps the skill out of the listing and makes the tool refuse it; the SDK has no slash command, so only your own code can load such a skill.

## The listing

Before every turn the plugin writes the model-invocable skills into the prompt under `Skills available to load:`, one line per skill. The listing is prompt text, not a thread event.

The listing aims to fit 16,384 characters. When the full descriptions do not fit, the plugin shortens them; when even the shortest form does not fit, some skills are listed by name only. Keep descriptions short and specific so the model can tell similar skills apart.

Discovery runs on every turn and on every `skill` call, so a skill added to the workspace is available on the next turn and an edited body is read the next time it loads.

## Load a skill

Append this to `skills.ts`. Ask the model to load the procedure and the reference separately. The `skill` tool takes three fields. Only `name` is required.

```ts
const result = await agent.send(
  'Load the release skill for 3.4.0 and its references/checklist.md. List the checks without running them.',
)
console.log(result.status, result.text)
for (const row of await agent.history()) {
  if (row.type === 'tool-called' && row.name === 'skill') console.log(row.input)
}
```

Run `bun skills.ts`. Look for one call with `arguments: '3.4.0'` and another with `path: 'references/checklist.md'`. Compare the answer with your checklist.

| Field       | Use it for                                                       |
| ----------- | ---------------------------------------------------------------- |
| `name`      | The skill to load, exactly as the listing spells it.             |
| `arguments` | The subject of the task, expanded into the body.                 |
| `path`      | One bundled file to read, relative to the skill's own directory. |

With no `path`, the result is the skill body. The plugin prefixes it with a line naming the skill's directory, so the model knows where relative references resolve.

`$ARGUMENTS` is replaced with the full `arguments` string. `$1` to `$9` are replaced with the words of that string. A positional placeholder with no matching word is left as written. Loading a skill without arguments leaves `$ARGUMENTS` empty, so word the body to read sensibly either way.

`path` reads a file inside the skill directory. A path that is absolute, climbs out with `..`, or resolves through a symbolic link is refused. A flat skill refuses every `path`. This lets a skill ship long references without putting them in the prompt until the model asks.

An unknown name fails with the names that are available. A skill with `disable-model-invocation` fails with the reason, so the model can choose another.

## Options

Use `SkillsPluginOptions` to choose a directory or reader.

| Option        | Type                | Use it for                                                     |
| ------------- | ------------------- | -------------------------------------------------------------- |
| `directories` | `readonly string[]` | Replace `.agents/skills`. Resolved against the agent's `cwd`.  |
| `files`       | `WorkspaceFiles`    | Read from a virtual workspace instead of the local filesystem. |

Pass several directories to search more than one root. The earlier directory wins when two hold the same skill name. An explicit list replaces the default; it does not add to it. A directory outside `cwd` becomes its own trusted root, so the adapter must enforce the boundary you intend.

## Limits

- The plugin has no catalogue of its own. It reads repository files or your `WorkspaceFiles` adapter. It does not reach Atlas Cloud or a managed skill store.
- A skill's name is not a security boundary. Loading a skill only adds text and reads files under that skill's directory; the body can still instruct the model to call any tool the agent has.
- Local checks skip symbolic links, even when they point inside the directory. They cannot prevent concurrent file swaps. Isolate untrusted workspaces and enforce access inside each adapter method.

## See a working example

[Build a workspace adapter](./workspace-files.md) for skills and [repository instructions](./instructions.md). The [complete example](../examples/workspace-files.ts) includes a release skill and the file it references.
