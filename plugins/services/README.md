# @dltech/atlas-plugin-services

Long-running services for a pod: a dev server, a database or a cache that keeps serving until it
stops. The API composes it as the `services` plugin, and a surface reads the `services` view for
its roster and its preview URLs.

## Owns

- The lifecycle of the long-running services of a pod, and the `service` tool that drives it.
- The declared services file `.atlas/services.yaml`: its names, its hashes and its start order.
- The public URL of a service port: the control plane mints the hostname and the token, and the pod
  ensures its one tunnel runs (`previews.ensure`).
- The resume of declared services after the daemon restarts the pod.
- Sub-agent starts are mirrored to the main thread for the Services panel with the owning `agentId`. Only the starting sub-agent receives its ending notice; the main thread records the ending without a notice and does not resume that declared service.
- `preview_tunnel_redial` product analytics from daemon redials, including a redial the daemon
  retains for five minutes while no host was linked. The hook deduplicates direct and retained
  delivery by redial id within the API process, and carries `redial_id` for correlation across
  holder changes. It writes no transcript event or notice.
- The `services.lifecycle` prompt fragment points to `references/services.md`. It tells the agent to start servers and watchers by name and add missing declarations. It reserves `command` for one-off services and rules out servers in `bash`.

## Does not own

- A monitor that exits on its own. That is a background shell (`@dltech/atlas-plugin-shells`).
- The tunnel. The daemon supervises one `cloudflared` per pod from boot; a publish only ensures it
  runs. A service stopping never stops the tunnel.

## Entry points

| Import                                  | Use it for                                                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-plugin-services/core`    | `servicesCoreSlots`, the declaration parser, the `services` view, `ServiceRow` and the two events. |
| `@dltech/atlas-plugin-services/pod`     | `servicesPod`: the tool, the daemon hook, the reconcile, the resume, the command and the fragment. |
| `@dltech/atlas-plugin-services/control` | `servicesControl`, an empty control slot.                                                          |
| `@dltech/atlas-plugin-services/client`  | `servicesClient`, `servicesOfView`, `previewsOfView` and the `PreviewItem` type.                   |

## Capabilities

### Read the declaration

- `DECLARED_SERVICES_FILE`: `['.atlas', 'services.yaml']`.
- `declaredServicesOf(content)`: the declarations and their hashes, or the reason to refuse the file.
- `declaredOrder({ declared, name })`: the dependencies of `name` in start order, then `name`. It refuses a cycle and an unknown name.
- `declaredNames(services)`: the names, sorted, for a message.

### Read the open services

- `openServicesView`, `OPEN_SERVICES_VIEW`, `lostServicesIn(state)`: a host view with the services that started and never ended. The reconcile and the resume read it with `ctx.view`; the `service` tool, the daemon frames and the declared start read `ctx.history()`.

### Read the roster

- `servicesOfView(views)` returns an empty list when the `services` view is absent.
  Use `servicesOfEvents` or `foldServices` from `/core` if you have events instead of the view.
- `currentServiceIdOf({ rows, serviceId })`: the id of the newest service that a chain of restarts made from `serviceId`. A row names the service it replaced in `replaces`.
- `serviceLabelOf(row)`: the name of a service, with its worktree branch when it has one.
- `previewsOfView(views)`: the running rows that have a port and a url, one for each port, sorted by port.

## Plugin contributions

### The tool the model sees

`service` takes one `action`:

| Action    | What it does                                                                                                                                                                                                                                                                                                      |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start`   | Start a declared `name` or an ad-hoc `command`, never both. A `port` makes the call wait until the port answers, then publishes a URL. A command that exits before the port answers fails the call at once. `exposePort: false` skips the exposure and returns no URL, so the service stays local to the sandbox. |
| `stop`    | Signal the service and its process group. It takes a `serviceId` or a `name`.                                                                                                                                                                                                                                     |
| `restart` | Stop the service if it runs, then start it under a new id. A `serviceId` that an earlier restart replaced resolves to the newest service. A `name` re-reads the declaration.                                                                                                                                      |
| `list`    | Name each service with id, name, state and port. `runningOnly` leaves out ended services.                                                                                                                                                                                                                         |

`start` also takes a `description` and a `workdir` for an ad-hoc `command`, and a `readyTimeoutMs` in either form.

### The core and client slots

`servicesCoreSlots` registers the `service-ready` and `previews-ready` events, the `services` view and the `openServicesView` host view.
It also contributes one command:

| Command    | Arguments              | What it does                                                                     |
| ---------- | ---------------------- | -------------------------------------------------------------------------------- |
| `/service` | `<stop\|restart> <id>` | Stop or restart a service by id. Runs in the host, never in a session catalogue. |

`/service` calls the same stop and restart paths as the `service` tool. It has no `start` action.
It refuses a line with no service id, and a refused stop or restart carries the daemon's own
sentence.

`servicesClient` gives one hook, `services-roster`, which applies to the `service-*` events.

## Usage

```ts
import { definePlugin } from '@dltech/atlas-plugin-sdk'
import { servicesClient } from '@dltech/atlas-plugin-services/client'
import { servicesControl } from '@dltech/atlas-plugin-services/control'
import { servicesCoreSlots } from '@dltech/atlas-plugin-services/core'
import { servicesPod } from '@dltech/atlas-plugin-services/pod'

definePlugin({
  name: 'services',
  ...servicesCoreSlots,
  pod: servicesPod,
  control: servicesControl,
  client: servicesClient,
  transport: 'stream',
})
```

## Rules

- Declare a service under `services:` in `.atlas/services.yaml`. Each `ServiceDeclaration` in `@dltech/atlas-core` requires `command`.
  Use `needs` to start dependencies first. A `health` path must start with `/`.
- A declared service runs in the checkout the thread stands in. In a worktree, its `.atlas/services.yaml` is read, a relative `cwd` resolves inside the worktree, and its `setup` runs once for that worktree.
- One declared name runs once per checkout. Two worktrees run the same name at once: the second gets a port of its own (derived from the name and the checkout) when another service already runs on the declared port, so its preview URL differs too. The command must listen on `$PORT`.
- A process outside Atlas does not change the declared port. A container on that port can satisfy the port check.
  Set `health` to require an HTTP response from a specific path.
- `${services.<name>.url}` and `${services.<name>.port}` in `env` resolve against the services of the same checkout, and start them first. `${services.<name>.publicUrl}` resolves against the same checkout, but it does not start the service. When the service does not run, its declared `portal` mints the URL.
- `start` of a declared `name` adopts a daemon service that has no record, has the same `command` and runs on the declared `port`. It does not start a second copy.
- `stop`, `restart` and the stale mark of a `name` act on the service of the current checkout. A list row names the worktree branch.
- When the daemon restarts, or a host reattaches after one, and the daemon lists no service, each
  declared service that was running is stopped in the sandbox, ended in the transcript with cause
  `PodRestarted` and started again in the order of its start records, on the same port and behind
  the same URL. A pid the record cannot prove was
  that service is left running, and may still hold the port. An ad-hoc `command`
  service stays ended: its env and its setup exist only in the call that started it.
- Import the pod tier in a pod only. It spawns processes on the host of the session.

## See also

- `docs/architecture.md`
- `docs/decisions/0019-v2-package-map.md`
- `.atlas/services.yaml` in this repository for a real declaration.
