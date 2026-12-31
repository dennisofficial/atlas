# @dltech/bun-test-incremental

A `bun:test` preload that skips a spec file while the inputs it read did not change since its last
passing run. CI uses it to run only the specs that a change can affect. A failure is never cached,
so a red spec always runs again.

## Owns

- The record of the files, directories and environment variables that one spec read.
- The fingerprint of those inputs, and the cached result store.
- The skip decision per spec file.
- The commands that plan, force and clear a run.

## Does not own

- The test runner. Bun runs the specs.
- A path filter or sharding. CI runs the whole selection, and the nightly run uses `force`.
- Test isolation. A spec that leaks state fails on its own.

## Entry points

| Import                                 | Use it for                                                     |
| -------------------------------------- | -------------------------------------------------------------- |
| `@dltech/bun-test-incremental`         | `PRELOAD_PATH`, `loadConfig`, `modeFromEnv`, `EMode`.          |
| `@dltech/bun-test-incremental/preload` | The preload itself. Name it in `bunfig.toml` `[test] preload`. |

The package also installs a binary: `bun-test-incremental <plan|force|clear|run> [bun test args]`.

## Capabilities

### Read the mode

- `modeFromEnv(value)` returns the `EMode` for `BUN_TEST_INCREMENTAL`, or `undefined` when the preload is off.
- `loadConfig({ env, cwd })`: the resolved `IncrementalConfig`, or `undefined` when the preload
  is inert.
- `PRELOAD_PATH`: the absolute path of the preload, for a wrapper script.

### Run from the command line

- `plan`: print the decision for each spec, and run nothing.
- `force`: run every spec and record the results.
- `clear`: delete the cache directory, and stop. Given test arguments, it deletes the directory and
  then runs like `force`. It refuses a directory that the package did not create.
- `run`: run the selection. It passes the other arguments to `bun test`.

## Usage

Add the preload to a package `bunfig.toml`. This is the line in `apps/web/bunfig.toml`.

```toml
[test]
preload = ["../../bun-test.setup.ts", "../../packages/bun-test-incremental/src/preload.ts", "./test-dom-setup.ts"]
```

Then set the mode in the environment.

```sh
BUN_TEST_INCREMENTAL=1 bun test
```

## Rules

- Set `BUN_TEST_INCREMENTAL` to `1` or `true` for an incremental run. `force`, `plan` and
  `clear` select the other modes. The value is case-insensitive. An empty or whitespace-only value
  disables the preload, and so do `0` and `false`. Any other value throws.
- A run with a name filter (`-t`, `--test-name-pattern`, `--only`) is partial. A partial run records
  no result.
- Put an input that sits outside the import graph, such as a fixture schema, in
  `BUN_TEST_INCREMENTAL_GLOBAL_INPUTS`. A change to it changes the global key and reruns everything.
- The global key of a project holds the part of `bun.lock` that the project can resolve: the root
  workspace, the project, the workspaces they link, and every package entry reached by resolving
  each dependency up its lockfile key path. It also holds the manifests of those workspaces and the
  patches of those packages. In another workspace's manifest, the key reads only the fields that a
  dependency resolution can use, so a change to a `script`, a version or a description does not
  change the key. In the project's own manifest, the key reads every field, but of the `scripts`
  only `test`, the scripts it runs and their `pre` and `post` hooks. A dependency bump in another
  project therefore reruns nothing here.
  An unmodelled `lockfileVersion`, a required dependency with no entry, or a project that is no
  workspace falls back to the whole lockfile and every workspace manifest. A package that imports
  a dependency it does not declare gets the hoisted version, which the key does not see; the
  nightly `force` run covers that.
- A spec that imports code outside its project's lockfile closure is never cached. The same rule
  applies to traced child processes. Reading a fixture or scanning another workspace as data is
  different: the cache checks the files and directory listings the spec read.
- In a package whose `package.json` sets `"sideEffects": false`, an import follows only the
  re-exports that supply the names it imports. An edit to a module behind a barrel that the spec
  never names keeps the spec cached. A namespace import, a dynamic import, a `require`, or a name
  that no re-export supplies follows every re-export. A module in a package without that flag is
  always followed, and a change to the flag changes the global key.
- A re-exporting module in such a package is keyed on the names a spec imports through it: its own
  code, its re-exports from packages with side effects, and the module that supplies each name. A
  re-export added or removed for other names keeps the spec cached.
- An imported module is keyed on the code Bun runs for it, with decorator metadata kept. An edit
  that changes only its types or comments keeps the spec cached. A spec file itself, and a module
  a spec reads as text, are keyed on their bytes. The modules of a `bun` or `node` script that a
  spec spawns are keyed the same way as its imports.
- Put an environment variable name that a spec reads in `BUN_TEST_INCREMENTAL_ENV`, as a
  comma-separated list, to add it to the global key.
- Put `BUN_TEST_INCREMENTAL_CACHE_DIR` in the environment to move the cache. The default is
  `.cache/incremental-tests` under the repository root. `BUN_TEST_INCREMENTAL_REPO_ROOT` sets the
  root when no workspace `package.json` is above the working directory.
- Put `BUN_TEST_INCREMENTAL_SUMMARY_DIR` in the environment to write one JSON summary for each test
  process: its project, its global key, `reused`, `executed` and `failedFiles`.
- Each passing record is its own file, named by its pass time and its content. After every run except
  `plan`, the whole cache keeps the two newest records of each spec and the two newest global keys of
  each project. CI merges the caches of its shards, so a limit on the specs of one run would not hold.
- The loopback port in `ATLAS_TEST_DATABASE_URL` and `ATLAS_TEST_REDIS_URL` is not an input. Docker
  picks it for each run. The rest of the URL is an input.
- A miss caused by a changed input names the pass it was compared to. A miss caused by an
  environment change names the variables that appeared, vanished or changed value, and never a
  value. The record stores an 8-bit tag for each value it reads.
- A spec that starts an unknown program with a repository working directory always runs again. A
  prisma CLI run in a directory that holds `prisma.config.ts` is known: every file below that
  directory becomes an input of the spec.
- Keep `BUN_TEST_INCREMENTAL` out of a nested `bun test` that a spec spawns as the thing under test.

## See also

- `.github/workflows/ci.yml` for the CI wiring.
- `packages/bun-test-incremental/__tests__/fixture-run.spec.ts` for the behaviour of each mode.
