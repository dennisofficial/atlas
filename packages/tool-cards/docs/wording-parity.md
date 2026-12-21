# Wording parity: Cloud web rows and the shared cards

This is the comparison Decision 1 of the tool-cards spec asks for. It was written before the Cloud refactor. The cards render from the same files the registry ships, so Cloud must show exactly the strings it shows today.

## Method

`packages/tool-cards/scripts/wording-parity.ts` reads every tool call in `packages/client/src/transcript/__tests__/fixtures/real-slice.json` (86 calls), builds each `ToolView` with `toolViewOf`, recomputes Cloud's current `titleOf` from the same inputs, and compares it with `cloudCardFormatter.title(view)`. It also compares the row body.

The slice has no recognised test run, typecheck, push, commit or fetch, so the script adds eight synthetic calls that do: a test run and a failed one, a typecheck and a failed one, a push, a commit, a fetch and an unsorted grep. That is 94 titles compared. The script exits non-zero when a title differs.

Result: **94 of 94 titles equal** (86 stored, 8 synthetic). The body is equal for 76 of 86; the ten differences are listed under "Output" below.

## Titles

Cloud's Y title is a verb from `TOOL_KINDS` followed by the call label, and it changes with the state. A call whose kind is not one of the six tool kinds (an agent, a plan, a memory call) uses the shell verbs while it is running or waiting, and the view's own line once it is done, failed or denied.

| State             | Known tool kind (label = target) | Unknown kind             |
| ----------------- | -------------------------------- | ------------------------ |
| running           | `{running} {label}`              | `Running {label}`        |
| awaiting approval | `{ask} {label}?`                 | `Run {label}?`           |
| done              | `{done} {label}`                 | `cloudTextOf(view).line` |
| failed            | `{error} {label}`                | `cloudTextOf(view).line` |
| denied            | `Denied {label}`                 | `cloudTextOf(view).line` |

The verbs per kind (from `packages/ui/src/ai/internal/kinds.tsx`):

| Kind   | running       | ask        | done         | error                |
| ------ | ------------- | ---------- | ------------ | -------------------- |
| shell  | Running       | Run        | (empty)      | Failed to run        |
| read   | Reading       | Read       | Read         | Failed to read       |
| search | Searching for | Search for | Searched for | Failed to search for |
| edit   | Editing       | Edit       | Edited       | Failed to edit       |
| web    | Fetching      | Fetch      | Fetched      | Failed to fetch      |
| skill  | Using skill   | Use skill  | Used skill   | Failed to use skill  |

`cloudCardFormatter` (`packages/tool-cards/src/cloud/formatter.ts`) reproduces all of it from the view alone: `toolKindOf(view)` maps `ECallKind` to `EToolKind`, and the label is `view.label`, the call's own label (a command's description, a path, a URL or the tool name), falling back to the target's `value` and then `view.name`. The label is on the view because a recognised test run carries only its pass and fail counts in `target`, and Cloud's old row showed the command's description there. It is a Cloud-only module; the registry does not ship it. Cloud passes it as the card's `formatter`, so Cloud and a consumer use one card code path.

The cards' own default is `cloudFormatter.title` (`cloudTextOf(view).alone ?? cloudTextOf(view).line`). That is the SDK's stated wording and it does not change in this PR. It differs from Cloud for a running or waiting call, which is why Cloud passes its own formatter.

## Output

Cloud shows the settled model text for a done call, the note for a failed call, and the note for a denied call, clipped to the last 4,000 characters. The card's default body is `view.detail.lines`.

| Case                               | Cloud               | View detail | Decision                  |
| ---------------------------------- | ------------------- | ----------- | ------------------------- |
| search done (9 calls in the slice) | one model-text line | two lines   | Cloud passes `outputText` |
| edit failed (1 call)               | the note            | no lines    | Cloud passes `outputText` |
| every other call                   | equal               | equal       | no override               |

`outputText` is the one body override the spec allows for text the view cannot give. `ToolOutput` renders it in the same `CodeBlock` the row uses today.

## Icons and MCP titles

Cloud's icon can be an MCP mark or a family icon, and an MCP title is two colours. A formatter returns a string, so these stay as the card's `icon` and `title` props, as the spec allows. Every other row uses the kind icon and the formatter title.

## Group

Cloud's work segment passes its own `title` ("Worked for 2m"), `duration`, `running`, `summary`, `live`, `hint`, `failures` and children to `ToolGroupCard`. The card's defaults are the formatter's `sentence` (title) and `measure` (summary), not Cloud's wording, so Cloud keeps its strings by passing them.

## Elapsed

Both use `formatElapsed(+view.elapsedMs)`. Cloud's `call.elapsed` is `cloudElapsedOf(view)`, which is the same function. No change.
