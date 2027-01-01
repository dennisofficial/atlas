---
name: atlas
description: "Atlas handbook: configure projects, Cloud access, skills, MCP, services and previews. Look up worktrees, delegation, scheduled sessions and routines, the project backlog, artifacts, subscriptions, memory entries, sandbox setup, logs and sign-in callbacks."
---

# Atlas

Atlas is a model-agnostic coding-agent harness. It runs the agent loop itself, with Claude, Codex or other
providers behind it. The terminal app (TUI) and Atlas Cloud are two surfaces over the same harness: a session
has the same hooks, tools, prompts and configuration wherever its loop runs (host, local Docker, or a cloud
sandbox). These pages describe mechanisms, not the live state of this session: establish the project directory
and Atlas home first. Atlas home is non-empty `ATLAS_HOME`, otherwise `~/.atlas`.

All paths below are relative to this skill's directory when they start with `references/`.

## Set up a repository for Atlas

Create only what the repo needs; each item is optional and commit the shared ones. Settings and MCP servers are not repo files: they live in Atlas Cloud.

1. Instructions: `AGENTS.md` at the repo root, and nested `AGENTS.md` files where a directory needs its own. Only that name is read; symlink `CLAUDE.md` → `AGENTS.md` when another harness needs the other name.
2. `.atlas/services.yaml`: every dev server and API the agent should run and expose. A good file gives one-press previews: each app starts with one press of play or one `service` call with action `start` and its `name`, and previews work first time. Follow "Writing a good services.yaml" in `references/services.md`.
3. `.agents/skills/`, `.agents/agents/`: repo skills and agent types, the same directories other harnesses read. `.atlas/` holds only Atlas's own files (services, worktrees).
4. Worktrees: Atlas creates them under `.atlas/worktrees` and writes its own `.gitignore` there. A fresh worktree has no gitignored files (`.env.keys`, local env files, caches). See `references/worktrees.md`.

## Every file Atlas reads

| File | Scope | Page |
| --- | --- | --- |
| Atlas Cloud settings | user, project | `references/config.md` |
| Atlas Cloud user, group and project MCP servers | user, group, project | `references/config.md` |
| Atlas Cloud memory entries and their index | global, group, project | `references/memory.md` |
| Personal instructions in Atlas Cloud (Settings → Instructions), `AGENTS.md` from the repo root down to the project directory and nested ones | user, project | `references/config.md` |
| `.agents/skills`, `.agents/agents` in the repo; Atlas Cloud user and project skills | user, project | `references/config.md` |
| `.atlas/services.yaml` | project | `references/services.md` |
| `.atlas/worktrees/` | project | `references/worktrees.md` |
| Cloud sign-in, sandbox settings, backup | user | `references/cloud.md` |

## Pages

Read the page for the task; do not load them all.

| Page | Covers |
| --- | --- |
| `references/config.md` | Cloud settings, instruction files, skills, agent types, MCP, verifying a change |
| `references/services.md` | Writing a good `services.yaml`, `services.yaml` fields, `needs`, `setup`, portals, env references, stale services, `service`, URLs, framework host allow-listing, crash loops |
| `references/cloud.md` | Placement, sandbox setup, `/container`, sign-in and backup, parking, cloud logs |
| `references/cloud-config.md` | `cloud_config` tool: project and personal settings, secrets, files, access grants and the project photo |
| `references/worktrees.md` | `enter_worktree`, `exit_worktree`, `worktree_list`, worktree location |
| `references/artifacts.md` | `artifact_create`, `artifact_push`, `artifact_pull`, `artifact_list`, `artifact_data`, `artifact_delete`, the shared data store, the build and worker blocks, publish and pull |
| `references/subscriptions.md` | The `subscription` tool, the two GitHub providers, PR and CI notices, one writer per round, one-shot workflow runs |
| `references/agents.md` | `agent_spawn` and groups, `spawn_teammate`, `spawn_session`, readable context, file transfer, scope, integration, reporting and archiving |
| `references/routines.md` | The `routine` tool: schedule one session for later or a repeating one, write its prompt, reuse a finished one. The `routine_kpi` tool: the numbers a routine is judged by |
| `references/backlog.md` | The `backlog` tool: claim a work item, add a finding, rule one out, ask the operator |
| `references/memory.md` | What to save with `memory`, when to link related entries and how to revisit stale guidance |

## Sandbox image and toolchains

There is no per-repo container config file. Local Docker runs the built-in Atlas image and a cloud
sandbox runs the image released for its runtime; nothing in the repo chooses an image, Dockerfile,
setup script or mounts. The image picks toolchain versions itself from the repository:
`mise.toml` / `.mise.toml`, `.tool-versions`, `.nvmrc`, `.node-version`, `.bun-version`, and
`packageManager` in `package.json`; `yarn` and `pnpm` come through corepack. A normal repository
needs no setup script — write one in the Atlas Cloud project settings only for what the toolchains
cannot cover (system packages, generated files, a database seeded at boot). Project secrets carry
environment variables into the sandbox, and project file mounts carry files that are not in the
repository.

## Ground rules

- Do not dump `auth.json`, `secrets.json` or credential values; inspect key names only.
- Slash commands (`/settings`, `/mcp`, `/skills`, `/container`) are typed by the operator, not run in `bash`.
- Make the smallest edit, validate it, then say which file changed and how it activates.
