# @dltech/atlas-plugin-mcp

Connects a session to the MCP servers that the operator configures in Atlas Cloud. The plugin reads the server definitions, connects to each server, and gives each MCP tool to the model as `mcp__<server>__<tool>`.

## Owns

- The configuration reader for the cloud rows. The plugin does not read a repository's `.mcp.json`.
- The merge of the sources into one server list, and the rejections when an entry is bad.
- The `stdio` and `http` transports, their Mac proxy path, and the connection to each server.
- The bridged tools `mcp__<server>__<tool>`.
- The `operator_mcp_sign_in` tool for an `http` server that needs a sign-in, or whose last sign-in was refused.
- The `mcp` view: one row for each server with its transport, status, tool count and layer.
- The events `mcp-server-changed`, `mcp-server-removed`, `mcp-sign-in-started` and `mcp-sign-in-resolved`.
- The MCP instructions in the context slot `McpInstructions`.
- A handoff that is invisible: a token the API could not fetch keeps the last recorded row and tools, marked `retry: true`, instead of showing `needs-auth`.
- An outage that leaves the tools declared: a reload of a connected server that times out, answers 5xx or cannot be reached keeps the last recorded row and tools with the same `configHash`, marked `retry: true`. The declarations sent to the model stay byte-identical, and a call during the outage answers that the server is unreachable and to retry. Only a real sign-out, a config change or a removal drops the tools.
- A live `http` connection that answers 401: the client asks `PodMcpControl` for a current token once and retries the request once. A second 401 reports a sign-in. When the API cannot give a token, a legacy connection reports a sign-in without a retry.
- A 2026-07-28 server: the tools resource probes each non-proxied `http` server once with a pinned `server/discover`, records `protocol: 'modern'` and the discover result in the snapshot, and a call reads that from the snapshot. A server without the revision gets the legacy requests.
- A task answer: a main-thread call to a modern server that advertises `io.modelcontextprotocol/tasks` declares the extension and answers the model that the task is followed. The plugin records the task through `PodMcpControl.task`. A sub-agent thread calls without the extension, so a task answer fails the call.
- A refused sign-in that stays visible: the API keeps the provider's reason on the server row, so the row reads `failed` with that reason, and a new attempt clears it.

## Does not own

- The OAuth grant, the token store and the callback. The `PodMcpControl` port carries them; `apps/api` serves them.
- The MCP settings screen. `apps/web` owns it, and the `mcp-edit` agent tool in `apps/api` writes the rows.
- The tool approval policy. `packages/core` owns the tool effect rules.

## Entry points

| Import                             | Use it for                                                                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-plugin-mcp/core`    | The entry schemas (`mcpSpecSchema`, `mcpTransportSchema`, `McpEntry`), the source merge, the row schema, the view fold, and the sign-in events. |
| `@dltech/atlas-plugin-mcp/pod`     | `mcpPod(args)`, the two resources, the transports, `loadMcpConfig` and the bridge tool.                                                         |
| `@dltech/atlas-plugin-mcp/control` | `mcpControl`: an empty control slot.                                                                                                            |
| `@dltech/atlas-plugin-mcp/client`  | `mcpClient`, `mcpSignInEntries` and `mcpIconsOfView`: the client hook, the sign-in fold and the icons.                                          |

## Capabilities

### Read the configuration

- `parseMcpRows({ rows, definedIn })`: reads the cloud rows into entries and rejections.
- `mergeMcpSources({ sources })`: gives the selected server of each name, the shadowed servers and the rejections.
- `loadMcpConfig({ cloud })`: parses one `McpCloudRead` and merges its rows.
- `McpCloudRow`: one cloud row, with its `source` (`user`, `group` or `project`), its `spec` and an optional `accessToken`.
- `McpConfigPort`: pass this port directly to `mcpPod({ config })`. Its `read({ sessionId })` returns the session's `McpCloudRead`.

### Talk to a server

- `McpClients` and `serverIdOf({ sessionId, name })`: the connection pool that keeps one client for
  each server, and opens a new client when the server's configuration or token changes.
- `StdioClient`, `HttpClient` and `ProxyClient`: the three transports. `StdioClient` sends
  `tools/call` through the daemon's `mcp.request` op when the daemon advertises it, so the call
  survives a host handoff; the handshake and `tools/list` stay on `mcp.send`.
- `McpBridgeTool` and `MCP_NAME_PREFIX`: the model tool for one tool of one server, and the `mcp__` prefix of its name.
- A result over 30,000 characters reaches the model as its front plus a note. The note names the file under `$ATLAS_SESSION_DIR/mcp-results/` that holds the whole result, or gives the reason the save failed. The file holds each long text field line by line, and wraps lines over 1,000 characters. An error result is cut at the same limit, and no file is saved.
- `McpSignInTool`: the `operator_mcp_sign_in` tool.

### Follow a server-side task

- `modernServerOf({ server, url, headers, token, timeoutMs? })`: the modern probe — the discover result, the tools, the instructions and the server info.
- `modernCallOf(args)`: a call through `tasks.callTool`; answers `{ kind: 'result' }` or `{ kind: 'task' }` with the server task id and its cadence. It declares `elicitation.url`, and calls again without it when the server asks inside the call. `modernPlainCallOf(args)` calls without the tasks extension.
- `modernTaskOf(args)`, `modernAnswerOf(args)`, `modernCancelOf(args)` and `isUnknownTask(error)`: one `tasks/get`, one `tasks/update` with the operator's `answers` to links, one `tasks/cancel`, and the `-32602` unknown-task test. `modernTaskOf` answers `undefined` for an unknown task. All three requests declare `elicitation.url`, stop after `timeoutMs`, and throw `McpUnauthorizedError` for a 401. `MCP_TASK_CHECK_TIMEOUT_MS` (15 s) is the deadline that the API passes to each request.
- `taskResultTextOf(result)` and `callResultOf(raw)`: a task result as the model reads it, with a picture replaced by a line that says so, and the `McpCallResult` shape from a raw result.
- `MCP_TASK_PROTOCOL`: the pinned revision, `2026-07-28`.

### Read the roster

- `MCP_VIEW` and `mcpRosterOfEvents(events)` (`/core`), and `rowsOf(snapshot)` (`/pod`): the view name `mcp`, and its rows from the events and from a tools snapshot.
- `mcpServerRowsSchema`: the rows of a `mcp` view.
- Each row carries `icon` (`{ light?, dark?, lightEdge?, darkEdge? }`) from `PodMcpControl.icon`, which the pod asks with the server's `serverInfo`.
- `mcpIconsOfView(views)` and `sameMcpIcons(left, right)` (`/client`): the icon (`McpServerIcon`) of each roster server by name, and whether two such maps are equal.
- The sign-in card shows the server as `title`, spelled by `mcpServerTitleOf` from `@dltech/atlas-core`.
- `mcpSignInEntries`: the transcript episode that pairs `mcp-sign-in-started` with `mcp-sign-in-resolved`.

### Open a sign-in

A sign-in card links to a browser-return start link (`/return/start/<state>`), not to the provider.
Each surface opens it with its browser-return opener and reads the result at once; the durable result
arrives through `mcp-sign-in-resolved`. See `docs/browser-return.md`.
- A failed card's "Try again" begins a new sign-in for the same server, exactly as its "Sign in" does, so no message reaches the agent.
- When the operator approves a sign-in, the API posts one `mcp-sign-in-granted` event to the session, and the event wakes the agent. The model then gets one system notice that names the server.
- `signInResolutionsOf({ sessionId, pending, rows, now })`: the `mcp-sign-in-resolved` events that the server rows settle go in `resolved`, and the sign-ins that stay open go in `outstanding`. A `connected` row gives `connected`. A `failed` row gives `failed` with its reason. A link past its `expiresAt` gives `failed` with `LINK_EXPIRED_REASON`.

### Resolve an icon

These pure `/core` functions give the API its icon rules. The API (`apps/api/src/agent/mcp-icons`) does the fetching, storing and serving.
- `iconHostOf({ url, serverInfo })`: the lowercase host of the http server url, else the host of an https `serverInfo.websiteUrl`. It gives nothing for a host that is not public: a host with no dot, an IPv4 address, or localhost.
- `serverIconCandidatesOf({ serverInfo, serverUrl })`: the `{ light, dark }` icon lists that pass the MCP icon rules. An https icon needs an origin that matches the server's origin, or the website host when the server has no url. A `data:` image passes on a server with a url. Raster comes before SVG, then the size nearest 64 px.
- `brandLogoPickOf(logos)`: picks `{ light, dark }` from a Context.dev `brand.logos` list. It prefers an `icon`, then a near-square `logo`, and never a wide wordmark. `light` means a logo for a light background, as the Context.dev docs define `mode`.
- `visibleShareOf({ width, height, rgba, background })`: the alpha-weighted share of an icon's pixels whose WCAG contrast against a page background is at least `VISIBLE_CONTRAST_FROM` (1.5), 0 for an icon with no opaque pixel. A transparent pixel never counts. `DARK_BACKGROUND` and `LIGHT_BACKGROUND` are the two page colours, and `BLENDS_BELOW_SHARE` (0.1) is the share under which an icon counts as blending in.
- `themedIconOf({ light?, dark? })`: from measured variants (`{ file, visibleShare: { light, dark } }`), picks the file for each theme. It swaps in the other variant when the own one blends in, and sets `lightEdge` or `darkEdge` when no variant stands out. It always fills both slots.
- `iconFreshness({ resolvedAt, outcome, now })`: `fresh` for 30 days after a found icon (`EMcpIconOutcome.Server` or `Brand`), and for 7 days after `None`.

## Plugin contributions

### Pod tier (`mcpPod`)

| Kind     | Name                    | What it adds                                                             |
| -------- | ----------------------- | ------------------------------------------------------------------------ |
| Tool     | `mcp__<server>__<tool>` | One tool for each tool of a connected server.                            |
| Tool     | `operator_mcp_sign_in`  | Starts a sign-in for an `http` server shown `needs-auth` or refused.     |
| Resource | `mcp-config`            | The resolved server list, with the layer that supplied each server.      |
| Resource | `mcp-tools`             | The tools of each server, with its status and the reason when it failed. |

Both resources declare the cloud setting `McpServers`. They watch no file. A tool that declares it changed `McpServers` (`mcp-edit`) reloads both in the same turn, so a new server takes `operator_mcp_sign_in` and shows its tools to `tool_search` at once.

After a Cloud change, an `http` or proxied server connects while the sandbox still wakes. A `stdio` server that runs in the sandbox waits for it. `mcp-tools` loads all servers as one value, so one such `stdio` server delays the tools of every server.

### Core tier (`mcpCoreSlots`)

| Kind      | Name                   | What it adds                                                                          |
| --------- | ---------------------- | ------------------------------------------------------------------------------------- |
| Event     | `mcp-server-changed`   | One server row changed.                                                               |
| Event     | `mcp-server-removed`   | One server left the roster.                                                           |
| Event     | `mcp-sign-in-started`  | A sign-in link exists for one server and one session.                                 |
| Event     | `mcp-sign-in-resolved` | The sign-in connected, failed or expired.                                             |
| View      | `mcp`                  | The server rows folded from the two roster events.                                    |
| Host view | `mcp.instructions`     | The instructions offered to the model for each server (`mcpInstructionsOfferedView`). |

### Client tier (`mcpClient`)

| Kind       | Name               | What it adds                                             |
| ---------- | ------------------ | -------------------------------------------------------- |
| Hook       | `mcp-roster`       | Applies to each event whose type starts `mcp-server-`.   |
| Entry fold | `mcpSignInEntries` | Draws the sign-in card and its result in the transcript. |

### Control tier (`mcpControl`)

Empty. The plugin has no control hook and no control command.

## Usage

```ts
import { mcpClient } from '@dltech/atlas-plugin-mcp/client'
import { mcpControl } from '@dltech/atlas-plugin-mcp/control'
import { mcpCoreSlots } from '@dltech/atlas-plugin-mcp/core'
import { mcpPod } from '@dltech/atlas-plugin-mcp/pod'
import { definePlugin } from '@dltech/atlas-plugin-sdk'

definePlugin({
  name: 'mcp',
  ...mcpCoreSlots,
  pod: mcpPod({ config: mcpServerPort(hostEnv) }),
  control: mcpControl,
  client: mcpClient,
  transport: 'stream',
})
```

## Rules

- A server name holds only letters, digits, underscores and hyphens, because the model reads it verbatim in a tool name.
- A server that is not disabled needs a `transport`.
- A `McpConfigPort` returns its rows from the lowest rank to the highest: user, group, project. A later row wins a name.
- Import `@dltech/atlas-plugin-mcp/pod` in the pod only. It starts processes and opens sockets.

## See also

- [The v2 package map](../../docs/decisions/0019-v2-package-map.md)
- [`packages/plugin-sdk/src/slots.ts`](../../packages/plugin-sdk/src/slots.ts)
- [`packages/plugin-sdk/src/mcp-proxy.ts`](../../packages/plugin-sdk/src/mcp-proxy.ts)
