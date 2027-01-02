# Daemon keeper: replacing the daemon without stopping its work

A release that raises the minimum link protocol makes the host post `/restart` to every awake pod
([0017](../decisions/0017-wire-protocol-skew.md)). The daemon used to own every child through pipes,
so a restart killed background shells, services, foreground calls, MCP servers and the preview
tunnel. Now a second process owns them. The daemon can be replaced while they run.

**Each pod still loses its work once, at its first restart after the release.** A daemon that is
already in a pod has no keeper, so what it started dies with it. Every later replacement keeps it.
One exception at that first restart: that daemon sends SIGTERM and leaves without waiting, so a
foreground command that ignores SIGTERM can outlive it.
This change raises no protocol minimum, so by itself it makes no host restart a running daemon.

The version rule of 0017 does not change. The sandbox image does not change.

## The keeper

The keeper is the daemon bundle started with `--keeper <home>`, detached into its own session. It
inherits the daemon's OOM score and `atlas-serve` cgroup (architecture §10). It listens on
`/tmp/atlas-keeper-<24 hex of sha256(home)>.sock` (mode 0600). The socket is not under the daemon
home because a network volume there may refuse unix sockets, and `sun_path` holds about 100 bytes.
Beside it are a lock file and the keeper's pid. Its log and the process list are in `<home>/keeper/`.

It holds no product logic. It does only this:
- spawns the command the daemon computed, with the env and cwd the daemon chose, in a workload box
- writes output to the file the daemon names, with a byte cap and an optional tail
- keeps a bounded in-memory window of output for a stream the daemon reads as it arrives
- holds stdin, and sends input, end of input and signals
- records the exit code, signal and box OOM kills
- keeps an opaque `meta` value per process for the daemon

Timeouts, deadlines, shell and service records, readiness checks and every decision stay in the
daemon. The daemon rebuilds its tables from the keeper's process list and `meta`, so there is no
second copy that can disagree.

Output goes from the keeper to its final file. The daemon never copies it, so a replacement cannot
lose or double it, and a daemon that is away causes no backpressure. The caps that bounded memory and disk before
are the caps the keeper applies: 1 MiB plus a 128 KiB tail for a foreground call, the requested
limit for a call or shell, 32 MiB for a service log.

The protocol is newline-delimited JSON with its own `KEEPER_PROTOCOL` number, independent of the
daemon link. A daemon that meets a keeper of another version tells it to shut down and starts its
own. `shutdown` is part of every version.

A daemon that cannot start a keeper runs the same process table in its own process. Its restart
then stops the work and reports a new `bootId`, as before.

## One keeper, one owner

A keeper holds an exclusive lock for its home before it checks the socket, reaps or listens. The
kernel drops the lock when the keeper dies. A second keeper that cannot take it does nothing.

A connection owns the keeper only after it claims it, and only the owner gets events and may change
processes. A health probe owns nothing. A claim while another daemon owns the keeper waits for that
owner to leave. Ownership is never taken from a live connection, so no daemon loses it while it is
connected. A daemon whose connection closes exits, and atlas-boot starts the next one.

The claim answer is the snapshot of all processes. The daemon applies it before it reads the next
message, and the keeper sends an owner no event before it, so an exit cannot fall between them.

A released process is done with its id. At the release the keeper closes its capture, so a held tail
lands before the file can be used again, and it drops what the process writes after that. The daemon
sends nothing for a released process, and ignores what arrives under its id until the start of the
replacement is answered.

## A daemon that lags

For a stream the daemon acknowledges the byte offset it has consumed.
- An MCP stream is lossless. With half a window unacknowledged, the keeper stops reading the
  server's pipe, so the server blocks on its next write. The window then still holds everything the
  daemon has not consumed, also over a replacement.
- The tunnel log is lossy. The keeper drops what the daemon cannot take and never blocks it.
- A queued "output grew" notice is replaced by a newer one.

## A keeper that does not answer

The greeting and the claim have a 30 s deadline, `sync` 10 s and `shutdown` 15 s. A daemon kills a
silent keeper by its recorded pid and start time, then starts a new one, which reaps what the old
one ran. That is a new `bootId`, so the host reports the work interrupted. If the keeper cannot be
killed, or another daemon owns it, the daemon exits. It never runs local processes while a keeper
holds the lock, because the same work could then run twice.

A start (`spawn`, and the redirect that moves a command to the background) has a 60 s deadline. A
start that passes it may still happen, so the call is answered `interrupted`, effects unknown, it is
never asked again, and a `release` is sent behind it: a keeper that wakes up does the start and then
kills it. A missed start deadline does not kill the keeper. With 64 busy loops on 4 cores and 50
starts at once, the slowest of 500 took 3.1 s, so a keeper that is only slow stays far inside it.

## bootId names the keeper

The host reads `bootId` as "the pod's processes are the ones I knew". The keeper is what owns them,
so `bootId` is now the keeper's generation id. A daemon replacement is then a relink to the host:
no reconcile, no "ended" notice, no "pod restarted" notice, and no host change. A host that drains
or dies during a replacement takes over as for any other link loss.

A `hello` that raises the epoch is answered only after the keeper confirmed that it holds the new
one, and the claim gives it back, so a replaced daemon still refuses an older host. A lower epoch is
refused at once, also while a higher one waits. With no confirmation in 10 s there is no answer, and
the host links again. The round trip added about 0.1 ms to such a `hello` (p50 over 300, 0.3 ms at
p95). The epoch is in keeper memory, as long-lived as the `bootId`: a full or damaged disk cannot
reset it.

The price is that the daemon must keep everything else the host expects to live as long as a
`bootId`:

| State                | How a new daemon gets it back                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Shells and services  | the keeper's process list and `meta`, ended ones included                                                               |
| Running calls        | the call journal on disk plus the process, for `exec`, `shells.launch`, `services.start`, `mcp.spawn` and `mcp.request` |
| Call output          | `exec` writes to the journal's own output file, so the offsets the host holds stay true                                 |
| Other running calls  | the old daemon waits up to 3 s for them; one still running is answered `interrupted by restart`                         |
| MCP stdio servers    | the process and its stdout window; line numbers continue                                                                |
| Preview tunnel       | the running `cloudflared` is adopted, so it keeps serving and none is started                                           |
| File and git watches | specs saved under `<home>/carry`; the first connect reports each watch as changed                                       |
| Browser              | Chrome is already detached and found by its profile                                                                     |

A journaled call is resumed only before the daemon listens, so a host cannot race the resume. A
daemon that had to start a new keeper resumes nothing: it answers each such call `interrupted` when
the host asks for it, as before.

A daemon that hands over first stops taking frames, then waits up to 30 s for each call it already
took to reach its handler, so a process it journaled is also asked of the keeper. A call whose
journal is still being written after that is ended in the journal as `interrupted`, "did not start",
and is never started; the late write cannot replace that end. A call not journaled yet, and a frame
that arrives later, are not journaled, and the host sends them again to the next daemon. A crash has
no such step: a call that was journaled and not yet spawned is answered `interrupted`.

## Which exit keeps the work

| Event                         | Keeper                              | `bootId` | The host sees                    |
| ----------------------------- | ----------------------------------- | -------- | -------------------------------- |
| `/restart` (new bundle)       | stays                               | same     | a relink                         |
| Daemon crash or OOM kill      | stays                               | same     | a relink; resumable calls resume |
| `SIGTERM`, `SIGINT`, `/drain` | told to shut down, kills everything | new      | a restart, as before             |
| Keeper dies                   | the daemon exits, a new pair starts | new      | a restart, as before             |
| Keeper of another version     | told to shut down                   | new      | a restart, as before             |
| Pod restart or sleep          | gone with the VM                    | new      | a restart, as before             |

## Nothing runs twice

- A call is journaled before it runs. A journaled call is resumed against a process that exists, or
  answered `interrupted`. It is never run again. Read-only calls are re-run, as before.
- A resume never spawns. If the keeper has no such process, the answer is `interrupted`.
- A keeper records the pid, start time and workload box of each child. A new keeper kills the boxes
  and groups its dead predecessor left, detached descendants included, so a declared service cannot
  be started beside an orphan. In a pod with no cgroup boxes only the process groups are killed, so a
  descendant that left its group survives the keeper's death. The pod browser is started by the
  daemon, not the keeper, and lives on.

## Failure table

| Failure                                               | Result                                                                                                                             |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| The new bundle does not start                         | atlas-boot retries. The work keeps running and output keeps landing on disk                                                        |
| The new daemon crashes on a kept process              | a `meta` it cannot read is killed and dropped; it does not stop the boot                                                           |
| A command exits while no daemon is connected          | the keeper holds the exit; the next daemon settles the call, shell or service                                                      |
| A deadline or timeout passes while no daemon is there | it fires as soon as the next daemon reads it, from the absolute time in `meta`                                                     |
| The disk fills                                        | the keeper frees the disk reserve once and retries; output that still cannot be written is lost and the call reports `output lost` |
| The keeper is OOM killed                              | it has the daemon's score, so workloads die first; if it dies, it is the "keeper dies" row                                         |
| No daemon ever returns                                | a keeper with nothing running exits after a minute; one with running work stays until the pod stops                                |

## Measured

On a 4-core Linux machine, with the built bundle, 11 shells and 200 MB of output:

| What                                           | Value                   |
| ---------------------------------------------- | ----------------------- |
| `/restart` to the new daemon answering `hello` | 315 to 382 ms, 7 runs   |
| Keeper resident memory                         | 66 MB idle, 70 MB after |
| of which private (anonymous)                   | 31 MB idle, 33 MB after |
| Daemon resident memory                         | 70 to 73 MB             |

In a pod the pause is longer: `atlas-boot` waits 1 s and downloads the bundle before it starts the
new daemon. A call the old daemon must wait for adds up to 3 s, and one whose journal is still being
written adds up to 30 s.

## Left out

- **Terminals (PTY).** A replacement still closes them, as before, and the next read marks them
  ended. Keeping them needs a PTY spawn and resize in the keeper, scrollback from its window, a
  terminal hub that restores from it, and a terminal socket that tells the client to reconnect
  instead of "restarted".
- **A timeout that fires while the daemon is away.** The keeper has no timers.
- **`mcp.request` keeps its full timeout again** after a replacement, not the remainder.
- **Long `git`, folder and browser calls** that outlast the 3 s wait are reported as interrupted.
  They change files or pages, so they cannot be resumed without a risk of running twice.

## Alternative considered

Writing output to files and adopting children by pid needs no second process. It loses the exit
code unless every command is wrapped, needs a fifo for stdin, cannot keep a PTY, caps no output
while the daemon is away, and gives a crashed daemon no owner for its pipes. Replacing the daemon
image in place with `execve` keeps the descriptors but depends on Bun's internals.
