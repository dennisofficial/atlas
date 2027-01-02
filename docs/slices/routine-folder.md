# Routine folder

Each routine has one durable folder. Every run of the routine finds the files the earlier runs left.
Inside the sandbox it is an ordinary directory, `/atlas/home/routine`, named by `ATLAS_ROUTINE_DIR`.
A session that no routine started has no folder. A teammate that a run spawns has none either.

## Where the bytes live

R2 is the only list. There is no table and no index.

| Key                                                                      | Content                                  |
| ------------------------------------------------------------------------ | ---------------------------------------- |
| `routine-folders/<routine id>/live/<path>`                               | the folder now, one object for each file |
| `routine-folders/<routine id>/snapshots/<run start>-<session id>/<path>` | the folder when that run started         |

The bucket is `atlas-artifacts`, which already holds the change and context stores. It has no public
domain. `apps/artifacts-host` serves only the keys that a `routes/<id>.json` names, and only the API
writes those, always under `artifacts/`.

An object carries the file mode in its metadata, so the executable bit survives. Empty directories,
`.git`, `node_modules` and the write tool's `.atlas-*.tmp` files are not kept. A symbolic link is not
kept either, and the agent is told.

## Access from the sandbox

The host signs a temporary R2 credential and passes it to the daemon with each sync call. The
credential is limited to `routine-folders/<routine id>/` and ends after 12 hours. The long-lived keys
stay in the API. Signing is local and takes less than 1 ms. A presigned URL for each file would need a
round trip to the host for every change, and uploads would stop while no host holds the session.

## Sync

The daemon owns the sync, so an upload does not depend on a host. It keeps a baseline in its home on
the sandbox disk: the inode of the root directory and, for each path, the ETag, size, mtime in
nanoseconds and mode of the version that disk and R2 last agreed on. An object is always one PUT, so
its ETag is the MD5 of the file.

One daemon call does everything: `folder.sync { root, access, snapshot, pull, waitMs }`.

| When                                      | Call                                      | Who waits                                         |
| ----------------------------------------- | ----------------------------------------- | ------------------------------------------------- |
| The sandbox is prepared, new or reused    | `pull: true`                              | the prepare; runs beside the clone                |
| A later turn starts on an awake sandbox   | `pull: true`                              | the first model call; runs beside the other hooks |
| The daemon restarted under a running host | `pull: true`                              | nobody                                            |
| A file changed                            | none; file system events, 500 ms debounce | nobody                                            |
| A turn completes                          | `pull: false`                             | the end of the turn, at most 15 s                 |

A turn that is stopped, fails or moves to another host skips the last row. The daemon uploads its
changes all the same. The daemon runs one pass at a time, and only a pull pass downloads.

An event never names the work. It starts one pass that compares the directory with the baseline, and a
pass hashes only files whose size, mtime or mode moved. The call at the end of a turn makes the same
pass, so a lost event costs time and not a file. Nothing runs on a timer except the backoff after a
failed request.

## Rules for one path

`B` is the baseline, `L` the disk, `R` the R2 listing.

| Case                            | Action                                                       |
| ------------------------------- | ------------------------------------------------------------ |
| only `L` changed                | PUT with `If-Match: B`, or `If-None-Match: *` for a new file |
| only `R` changed                | download to a staged file, then rename into place            |
| `L` and `R` hold the same bytes | record the baseline, send nothing                            |
| `L` deleted, `R` unchanged      | DELETE with `If-Match: B`                                    |
| `R` deleted, `L` unchanged      | delete on disk                                               |
| `L` changed, `R` deleted        | PUT as a new file                                            |
| `L` deleted, `R` changed        | download `R` again                                           |
| both changed                    | keep `L` at the path, write `R` beside it, upload both       |
| `L` and `R` both gone           | drop the baseline entry                                      |

R2 checks the condition in the same step as the write, so two runs cannot overwrite each other. A 412
answer can also be the echo of our own retried write. So the daemon reads the object again and compares
the bytes before it calls anything a conflict.

These rules protect files from our own faults:
- Only a baseline entry can cause a delete, and only a complete listing can say that `R` is gone.
- Before the daemon replaces or deletes a file on disk, it moves the file aside and hashes the moved
  bytes. Bytes that differ from the baseline, or that change during the hash, are a local change: they
  go back, and the path goes to the conflict row. A new version is linked into place, which fails when
  a file is there.
- A file that was moved aside keeps its path in `.atlas-aside-<hex>/`. Each pass first brings back what
  a crash left there, so a missing file is never taken for a deletion. If the name is in use by then,
  the file is kept as a conflict copy. If it cannot go back yet, its object in R2 stays.
- A directory that took the name of a file during the check goes back whole, and the agent is told.
- The stored stat is taken before the file is read and checked after. A write in between leaves the
  path dirty.
- A root directory with another inode is a new directory. The baseline is dropped, the two sides are
  merged, and nothing is deleted. `rm -rf` on the contents keeps the inode, so it does delete; the
  run's snapshot is the way back.
- A PUT sends `Content-MD5`, so a file that changes during its upload is refused and sent again.
- A key with an empty, `.` or `..` segment is never written to disk.

One limit: a mode change alone keeps the ETag, so a run that is already awake does not see it. Another:
when one run has a file `plan` and another has a directory `plan/`, R2 keeps both, but a disk cannot.
The agent is told which name is blocked, and renames one of them.

## Conflicts

The other version is saved as `NOTES.other-run-<8 hex digits>.md` beside `NOTES.md`. The order is:
upload the copy, write it on disk, upload `L` with `If-Match` on `R`. Only a finished upload of `L`
moves the baseline. If that upload fails, the next pass confirms the copy in R2 again first, because
the other run can have merged and deleted it by then.

The digits are a hash of the folder's inode, the path, `B` and `R`. A repeat after a crash therefore
finds the same name, and two sandboxes never share one. With a shared name, a run that merges an older
conflict could delete the copy that another run just confirmed. A copy never replaces an existing file
with other bytes; the name takes more digits instead.

That name is the whole conflict state: a conflict is open while the file exists. The agent merges and
deletes it. Each sync returns the open conflicts, and the host lists them in the folder's context
block. The copy is in R2 too, so if this run has no later turn, the next run sees it. Atlas does not
wake a finished run for it.

## Way back

The first sync of a run copies `live/` to the run's snapshot prefix inside R2. Uploads wait for these
copies and the model does not. The snapshot name comes from the session, so a repeated copy after a
crash never replaces an object that the first copy wrote. The daemon then deletes all but the newest 30 snapshots. An R2
lifecycle rule can count only days, and 30 days is four snapshots of a weekly routine.

## Faults

| Fault                                               | Result                                                                                                      |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Host drains or is killed                            | the daemon finishes the upload; the next host's prepare syncs again                                         |
| Sandbox dies before the upload                      | the file is on the disk; the next wake uploads it                                                           |
| Sandbox dies between the PUT and the baseline write | the ETag equals the file's MD5, so nothing is sent again                                                    |
| Sandbox is lost for good                            | the folder is as new as the last upload, normally under 2 s old                                             |
| R2 does not answer                                  | the daemon retries with backoff; the turn ends after 15 s and the next turn's block names the unsaved files |
| The first pull fails                                | the block says the folder is incomplete; nothing is deleted                                                 |

## Reading another routine's folder

`routine` action `read_folder` takes a routine of the session's project and brings a copy of its
`live/` folder to `/atlas/home/routine-copies/<routine id>`, outside the routine's own folder. The
agent reads the copy with its ordinary file tools.
- The control plane checks that the routine belongs to the project of the session. A routine of
  another project gets the same answer as one that does not exist.
- The credential has the scope
  [`object-read-only`](https://developers.cloudflare.com/r2/api/s3/temporary-credentials/#scope),
  covers only `routine-folders/<routine id>/` and ends after 1 hour.
- The daemon does the copy with one call, `folder.copy { root, access }`, and streams each file to
  disk. It builds the new copy beside the old one. Then it moves the old one aside, moves the new one
  in and deletes the old one, so a failed or stopped copy keeps the old one. The next copy cleans up
  what a crash left. A file that did not change is linked, not downloaded again. A file whose
  download fails is not in the copy, and the answer names it.
- The copy is never uploaded. Reading the folder again replaces it, and a file that is gone in the
  folder is gone in the copy.
- The call is a recorded step. A host that takes the session over joins the copy that is running.
  After a sandbox restart the call ends as interrupted, and the agent can run it again.
- For the run's own routine the tool points to `$ATLAS_ROUTINE_DIR`.
- A daemon that is older than the op answers that it cannot run it, and the tool says so.

To leave a routine something, a session adds a backlog item for it. A run of a routine is told when
open items wait in its backlog.

## What the agent sees

- A prompt fragment: the folder lasts between runs, `NOTES.md` is its notebook, `bin/` is on PATH.
- A context block with `NOTES.md`, sent when its current text came from another run. The agent's own
  edits are not sent back to it.
- A context block with open conflicts and unsaved files, sent when it changes.
- `ATLAS_ROUTINE_DIR` in every shell, service and terminal, and in the file tools.

## Left out

No writing into the folder of another routine, no live push between running sessions or into a copy,
no screens, no history for each file. Deleting a routine leaves its objects in R2.
