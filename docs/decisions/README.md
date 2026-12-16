# Decision records

One file per durable decision: context, decision, reason, consequences. Records are numbered in
the order they were accepted and are not edited once a later record replaces them; the later one
says what it supersedes. Tactical choices and decisions that were later reversed are not recorded.

`docs/architecture.md` describes the system these decisions produced, and the v1 design they replaced is history.

| #                                                         | Decision                                                                                                               |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [0001](0001-pods-not-sandboxes.md)                        | The per-session container is a pod; the provider is a runner (Vercel part superseded 2026-11-30)                       |
| [0002](0002-docker-is-the-only-local-engine.md)           | Docker, through the Engine API, is the only local engine                                                               |
| [0003](0003-local-pod-security-boundary.md)               | Local pods run privileged, with only their own named volumes                                                           |
| [0004](0004-public-sandbox-image.md)                      | The sandbox image is public on GHCR and pulled anonymously (VCR copy superseded 2026-11-30)                            |
| [0005](0005-api-owns-oauth-tokens.md)                     | The API owns OAuth model tokens; pods lease access tokens                                                              |
| [0006](0006-ssh-signing-key-replaces-gpg.md)              | A per-user SSH signing key replaces the GPG export                                                                     |
| [0007](0007-pod-home-label.md)                            | Local pods carry the hash of the Atlas home that owns them                                                             |
| [0008](0008-no-api-preview-environments.md)               | The API has no preview environments                                                                                    |
| [0009](0009-memory-is-rows-behind-tools.md)               | Memory is database rows behind tools, and starts empty                                                                 |
| [0010](0010-projects-resolved-from-origin.md)             | A pod's workspace comes from a Project, found by the origin remote                                                     |
| [0011](0011-explicit-atlas-push.md)                       | Skills, instructions and MCP config reach pods by `atlas push`                                                         |
| [0012](0012-cloud-state-starts-empty.md)                  | Pod mode starts empty: no import, no old threads                                                                       |
| [0013](0013-pods-behind-a-flag.md)                        | Pods sit behind `experimental.pods`; the TUI stays local, the web goes cloud-first                                     |
| [0014](0014-local-pod-principal-is-sandbox-reach.md)      | A local pod's token reaches what a Vercel pod's does, minus the Vercel-only controls (superseded by 0015)              |
| [0015](0015-local-pod-threads-stay-local.md)              | A local pod's threads stay local; its token reaches only an allow-list                                                 |
| [0016](0016-cloud-settings-are-the-source-of-truth.md)    | Cloud settings are the source of truth; pods pull, clients never push                                                  |
| [0017](0017-wire-protocol-skew.md)                        | The newer side talks down: the wire protocol tolerates skew                                                            |
| [0018](0018-v2-pod-first-architecture.md)                 | v2 is a pod-first redesign: one writer per fact, the record in the control plane                                       |
| [0019](0019-v2-package-map.md)                            | v2 package map: foundations in `packages/`, plugins and commands in their own roots                                    |
| [0020](0020-v2-sub-agent-worktrees-and-peer-sessions.md)  | v2 sub-agents work in a worktree pinned at spawn and never subscribe; peer sessions replace nested teammates           |
| [0021](0021-v2-loop-runs-on-the-agent-host.md)            | v2 runs the agent loop on the agent host; sandboxes only execute (Vercel Sandbox superseded 2026-11-30; Agent37 only)  |
| [0022](0022-v2-background-jobs-in-apps-trigger.md)        | v2 background jobs and schedules run on trigger.dev in their own `apps/trigger`; v1's stay in the API until v1 retires |
| [0023](0023-observability-package.md)                     | Telemetry, operational logs and tracing live in `packages/observability`                                               |
| [0024](0024-v2-realtime.md)                               | v2 real-time: a WebSocket stream fed by NOTIFY pointers and read by seq; token deltas are a separate Redis channel     |
| [0025](0025-v2-connection-bound-leases.md)                | v2 leases are held by the host's Postgres connection; the epoch fences, nothing renews                                 |
| [0026](0026-v2-hosts-pull-sessions.md)                    | v2 hosts pull sessions with `SKIP LOCKED`; a held session is one scope that always settles its lease                   |
| [0027](0027-both-backends-own-their-work.md)              | The agent host calls the API for nothing: each backend does its own DB/Redis work, and both are NestJS                 |
| [0028](0028-mac-shell-is-electron.md)                     | The Mac shell is Electron; electrobun is deleted                                                                       |
| [0029](0029-agent-host-is-a-nest-http-app.md)             | The agent host is a Nest HTTP app (Express + ws), the same stack as the API                                            |
| [0030](0030-api-and-agent-host-are-one-render-service.md) | The API and the agent host run as one Nest app on one Render service; clients call both over tRPC                      |
| [0031](0031-embedded-agent-runtime.md)                    | Embedded agents share Cloud's turn and recovery contracts, not its control plane                                       |
