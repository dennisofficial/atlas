<p align="center">
  <img src="assets/brand/atlas-icon.png" alt="Atlas" width="128" height="128" />
</p>

# Atlas

Atlas is a coding-agent harness for the terminal — not a wrapper around someone else's harness.
The agentic loop is ours: raw LLM calls through the Vercel AI SDK, with full control over what
context the model sees, which tools it may call, when a human is asked, and what happens on
rewind. Model-agnostic by construction — Claude and Codex subscription credentials are one
provider implementation among several.

Built with OpenTUI, React, and Bun. Ships as a single compiled binary.

## Documentation

[Atlas Cloud](https://docs.byatlas.io/cloud) | [Agent SDK](https://docs.byatlas.io/sdk) | [API reference](https://docs.byatlas.io/sdk/reference)

## Install

```sh
curl -fsSL https://install.byatlas.io | bash
```

No GitHub auth needed — the script verifies the sha256 and puts `atlas` at `~/.local/bin`; the
binary self-updates from then on. To run from source instead:

```sh
bun install
apps/tui/bin/atlas-dev
```

## Embed the Atlas agent loop

Use [@byatlas/agent-sdk](https://www.npmjs.com/package/@byatlas/agent-sdk) to run a coding agent, a chat assistant or a CI worker in your own process. You supply a Vercel AI SDK model and tools. Atlas runs the loop. You do not need the Atlas CLI or an Atlas Cloud account.
- [Run your first agent](packages/sdk/docs/getting-started.md) and stream its reply.
- [Resume work after a restart](packages/sdk/docs/durable.md) with SQLite or PostgreSQL, including pending tool approvals.
- [Browse the SDK guides](packages/sdk/docs/README.md) and [runnable examples](packages/sdk/examples/).

## Developing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the dev loop, and the PR flow. The architecture
lives in [docs/architecture.md](docs/architecture.md).
