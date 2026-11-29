# Atlas configuration

Use this guide without an Atlas source checkout. Establish the session's current project directory
and Atlas home before inspecting files. For Cloud execution and sign-in, read cloud.md; for services, services.md; for plugins, plugins.md; for worktrees, worktrees.md.
These instructions describe configuration mechanisms, not the live values in this session.

## Locate the configuration

Atlas home is non-empty `ATLAS_HOME`, otherwise `~/.atlas`. A project is the session's working
directory, including an entered worktree. A shell's environment may differ from Atlas's launch
environment. Use current workspace reminders; do not assume the repository's main checkout.

| Kind         | User                                                    | Project                                                                   |
| ------------ | ------------------------------------------------------- | ------------------------------------------------------------------------- |
| Settings     | `<atlas-home>/settings.json`                            | `<project>/.atlas/settings.json`                                          |
| MCP          | Atlas Cloud user and group MCP servers                  | Atlas Cloud project MCP servers, `<project>/.mcp.json`                    |
| Instructions | Atlas Cloud personal instructions (Settings → Instructions) | `AGENTS.md` from the repo root down to the project directory, plus nested |
| Skills       | Atlas Cloud user skills                                 | Atlas Cloud group and project skills, `<project>/.agents/skills`          |
| Agent types  | built-in types                                          | `<project>/.agents/agents`                                                |

Personal instructions are edited in the web app's Settings → Instructions and live in Atlas Cloud,
not in a file on disk. Skills install through `skill_install`, which writes the Cloud rows or the
clone's `.agents/skills`. Cloud user settings follow the attached terminal; sandbox edits do not sync
back. Change them on the terminal.

Read only relevant non-secret configuration. If a file can contain tokens or headers, inspect key
names or masked values. Do not dump `auth.json`, `secrets.json`, vault keys, or credential values.
Atlas has no `atlas config` CLI or effective-settings inspection tool. The slash commands below
are typed by the operator in Atlas, not run in `bash`; ask for relevant non-secret output if needed.

## Settings

Settings files are flat JSON objects keyed by dotted id, for example `{"sidebar.width": 42}`.

- Precedence: built-in default < user file < project file < the setting's declared environment
  variable. Environment overrides come from Atlas's launch environment.
- Unknown ids and invalid values are rejected; the next valid lower layer applies. Keys starting
  with `$` are dropped. Secret settings belong in the app's credential controls, not settings JSON.
- Invalid JSON is reported. At startup it supplies no overrides; a watcher can retain the prior
  valid document after a broken edit. Repair the file rather than assuming the value reset.
- `/settings` shows labels, descriptions, current values, and `layer · origin` provenance.
  It does not show file ids or raw choice values. Use the verified ids below for file edits;
  for other settings, prefer the UI and inspect its resulting non-secret configuration.
- Settings UI changes write the user file. A project or environment override can still win.
  Files are watched, but activation depends on the consumer: some configuration is captured at
  launch. Restart when a launch-only setting changes.
- Default model preferences differ from the model saved on an existing conversation. `/model`
  changes that conversation. Child model settings affect new spawns, not existing children.

## Instructions

Two sources, both re-read every turn.

Project instructions are `AGENTS.md`: discovery walks from the repository root down to the project
directory, and a nested `AGENTS.md` in a directory the agent touches with its tools adds its own.
More specific instructions take precedence. No other filename is read, so a repository that also
serves Claude Code symlinks `CLAUDE.md` → `AGENTS.md` and keeps per-machine text out of the committed
file.

The operator's personal instructions come from Atlas Cloud, for every project, and are edited in the
web app's Settings → Instructions; they reach the session through its Cloud port, not a file on disk.
The reader has a 40,000-character budget and skips whole overflowing files.

There is no setting to select instruction filenames, to switch either source off, or to change when
they reload: both are read every turn.

## Skills

Install skills with `skill_install`. The operator's user skills, the group's skills and the project's
skills are Atlas Cloud rows, edited in the app's Skills settings. A project inherits the skills of the
group it belongs to. A repository's own skills live in `.agents/skills`, read from the clone with
symlinks followed; nothing under `.atlas/` is a skill root.

Write `<repo>/.agents/skills/<name>/SKILL.md` or a flat `<repo>/.agents/skills/<name>.md`. A repo
skill overrides a project skill of the same name, which overrides a group skill, which overrides a
user skill, which overrides a built-in. `/skills` reloads and
reports changes.

Put `name` and `description` in YAML frontmatter, followed by the Markdown procedure. Write the
frontmatter as strict YAML: double-quote any value containing `: ` or ` #`, or Atlas Cloud's skill
editor has to rewrite it on load.

Use lowercase names with digits and hyphens, matching the folder, at most 64 characters. Descriptions
have a 1,024-character limit and teach the model when to load the body. `user-invocable` defaults true;
`disable-model-invocation` defaults false. The prompt lists descriptions; the `skill` tool loads bodies
on demand. A built-in with a references folder is materialized under Atlas home when loaded, so its directory is readable.
To substitute invocation arguments, write a dollar sign followed by `ARGUMENTS` or a digit `1`–`9`.
Substitution applies throughout the body, including fenced examples. Other accepted frontmatter is
not proof of tool restrictions or model switching; verify behavior before promising enforcement.

## Agent types

Add flat `<repo>/.agents/agents/<name>.md` files; subdirectories are not scanned. Frontmatter uses `name`,
required `description`, and optionally `model`. The body is the agent prompt. Names match
`^[a-z][a-z0-9-]*$`; `teammate` is reserved. An unusable model or invalid definition refuses the
type. A repo type overrides a built-in, and the first definition of a name in `.agents/agents` wins.
Restart after edits; `/agents types` reports loaded, refused, and shadowed definitions.

An agent type changes the prompt and the model, never the tools: every agent type gets the same tool
set, minus the denials that follow what an agent is (a sub-agent cannot spawn, subscribe or talk to
the operator; a teammate loses only `operator_input`). Other frontmatter fields, including Claude
Code's `tools`, `disallowed-tools` and `max-effect`, are ignored, so a Claude Code agent file dropped
into `.agents/agents` loads unchanged — a `tools: Read, Grep` line does not restrict the agent, and prose that promises a
read-only or shell-less agent is a briefing rather than an enforced limit.

## MCP servers

MCP servers come from Atlas Cloud (user, group and project layers) and from the repo's root `.mcp.json`.
Cloud entries use the native shape, a server-name map:

HTTP example: `{"docs": {"transport": {"kind": "http", "url": "https://example.com/mcp"}}}`.
Stdio example: `{"local": {"transport": {"kind": "stdio", "command": "my-mcp-server", "args": [], "env": {}}}}`.

Entries support `transport` and optional `disabled`; a disabled stub may omit transport. HTTP accepts
`headers`; stdio accepts `args` and `env`. Names contain letters, digits, `_`, or `-`.
Group entries override user entries, and project entries override group ones. Project-root `.mcp.json` accepts Claude-compatible
`command`/`args`/`env` or `type`/`url`/`headers` entries, only for names no Cloud layer defines.
It is a compatibility fallback, not an override of Cloud configuration. Atlas reads no `mcp.json` under `.atlas/`.

Values are literal: `${VAR}` is not expanded. Stdio inherits only `PATH`, `HOME`, and its explicit
`env`. Keep credentials out of committed files. `/mcp signin <name>` handles HTTP OAuth.
Prefer `mcp-edit` to modify one named server in the chosen layer; inspect its current entry first.
Enable/disable replace the entry, so supply its transport to preserve it. Restart after config edits;
`/mcp` reports each server's status, tool count, and layer. Available tools use `mcp__<server>__<tool>`.

## Change and verify

1. Choose user scope for personal configuration, group scope for every project of a group, or project
   scope for one project.
2. Inspect the existing file without exposing secrets; preserve unrelated keys in the smallest edit.
3. Validate JSON without printing it (`jq empty <file>`). Use verified file ids/values;
   use `/settings` itself when the installed version's file schema is not known.
4. Report the changed path and activation: settings according to their consumer, instructions on the
   next turn, `/skills` for skills, restart for MCP and agent types.
5. Verify through the matching operator command or runtime evidence. Stored overrides alone do not
   prove the running session's state. For ignored changes, check home, project directory, shadowing,
   invalid entries, and activation before retrying.
