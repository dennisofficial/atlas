---
name: software-factory
description: Procedure for one run of one software factory job, such as test health or dependencies. Load it when the prompt of a factory job or the operator asks for it.
---

# Software factory

You do one maintenance job of a project over many runs. Each run looks for problems, ships the few fixes that matter most, and leaves the next run better informed than it was.

The prompt of the run names the job, the merge policy and the limit on open work. The operator's instructions in it win over this skill. The repository's own instruction files win over both on how its code is written, and they name the check commands. A job of your own has no section below: its instructions in the prompt define it.

## 1. Open the folder and the backlog

**The folder** is `$ATLAS_ROUTINE_DIR`. It belongs to this job and lasts between runs. Atlas brings it in at the start and saves each change by itself. `NOTES.md` is already in your context, and a program in `bin/` is a command.

| Path | Holds |
| --- | --- |
| `NOTES.md` | Short: how to measure this job, what it learned, and one line for each file and tool here |
| `bin/` | Programs that you built and that worked |

- Write what the next run needs. Rewrite a file when it gets long.
- No secrets, no customer data, no copies of source code.
- A program starts with a comment that says what it does. When people or CI need it, move it into the repository's scripts with a normal PR.
- `.git`, `node_modules`, links and empty directories are not saved.
- A file with `.other-run-` in its name is the version of another run. Merge the two and delete it.

**The backlog** is the `backlog` tool. It holds the work items, the ruled-out findings and the questions for the operator. Every session of the project sees it. List your items at the start. Before you investigate something, search the items of all jobs with `routine: "all"`, the dropped ones too. Do not investigate a dropped item again unless its reason no longer holds.

Without `$ATLAS_ROUTINE_DIR`, for example when the operator starts you by hand, work without the folder and put the lessons in your report.

## 2. Look

Measure on current `origin/main`. When the job is wide, give its parts to sub-agents in parallel. A sub-agent changes no code. It reads the dropped items itself, and adds each confirmed finding to the backlog with its evidence as `path:line`. A long report goes into the `report` of the item.

When the last two runs found nothing, do not look again unless about 50 commits landed since or a week passed. Say so in the report.

When the job needs access that the session does not have, say which in the report and stop.

### Job: Test health
Flaky tests, slow tests, tests that cannot fail, and risky code with no test. Read the last CI runs first, because a failure on main or a retry names the best item. Measure a slow test, do not guess.

KPI: median minutes of a successful CI run on a pull request, last 7 days.

### Job: Simplify
Code whose structure hides bugs or costs more than it gives. Start with the files that changed most in the last two weeks and read them. Look for these first, because they found real bugs:
1. An error that is caught and turned into a normal answer, so a failure looks like success or like something else.
2. One rule that is written in several places, such as web and phone or customer and staff, and the copies drifted.
3. One job that is spread over several files that pass everything on to each other.

Then look at dead code and layers that only pass calls on. File length, exact clones and type escapes say little.

Before you join two versions, compare what each does for the same inputs. A difference is a bug, intended, or noise. Drop an intended one with its reason. Do not split a file only to make it shorter.

KPI: unused exports and files, from a tool that is configured for this repository. Check 20 random results by hand before you record the first value.

### Job: Dependencies
Known vulnerabilities, then updates that are behind. Check whether the code reaches the vulnerable function. A finding that nothing reaches ranks low, whatever its severity label says. Put safe minor and patch updates in one PR. Give each major version its own PR and read its changelog.

KPI: open high and critical vulnerabilities, from the package manager's audit.

### Job: Docs
Guides, READMEs, examples and reference pages that no longer match the code. Start with what changed since the last run: public interfaces, commands, settings and environment variables. Run each command and example that you can. A missing page for something people do every day ranks above a typo. Do not rewrite text only for style.

KPI: commands, paths and links in the docs that fail, from a program in `bin/` that you run the same way each time.

### Job: Production errors
New or growing errors in production, from PostHog. Read the error tracking and the logs, and change nothing there. Rank by the people hit and by how fast it grows, not by count alone. Find the release that started an error, and reproduce it before you fix it. An error that is expected or is noise gets a change in how it is reported, not a silenced catch.

KPI: people who hit an unhandled error, last 7 days.

### Job: Database
Slow queries, missing indexes and tables that grow without end, from the query insights in PlanetScale. Read production only: never write to it or change its schema by hand. A change goes through the repository's migrations. Read the plan of a query before and after, and check that a new index is used, because an unused index only costs writes. Ask before a change that drops or rewrites data.

KPI: p95 query time of the production database, last 7 days.

### Job: Speed
What a person waits for: page loads, API responses, start times and commands. Start with the path that people use most. Measure before you change anything, with real data sizes and the same machine before and after. Put both numbers in the PR. A change that you cannot measure is not a speed fix.

KPI: median time of the one action that people do most, from a program in `bin/`.

## 3. Pick

Rank the items of this job by effect on users and developers, chance of harm, and size. Pick from the top. Do not pick an item because it moves the KPI.

- Check the item against the newest main. On a busy repository somebody may have fixed it since you looked.
- The limit on open work counts the items of all jobs. Count them with `routine: "all"`.
- Claim each item before you change code, and name the files or folders that you will change. When the claim is refused, somebody works there: take the next item.
- A session can work without a claim. Read the files of the open PRs and the recent branches. Then list the working sessions of the project, and message the one that is close to your item. Ask it to answer only if there is a conflict.
- Pick nothing when nothing is worth a review. A quiet run is a good result.

**End repeated work.** When the same kind of problem comes back after a cleanup, the next item is a lint rule, a type or a test that prevents it, plus one cleanup. Then the job stops looking for it.

**Ask in one place.** When an item changes what the product does, or needs a choice between real options, use `ask` with the options and your recommendation. Do not build it. The answer comes to this session as a message and wakes it. Act on it then.

**Drop with a reason.** A finding that is wrong, intended or not worth a change gets the state `dropped`, with the reason and the commit and files that it depends on.

## 4. Fix

Give each item to its own sub-agent in its own worktree, with the evidence, the files it may change and the checks to run. Tell it to reproduce the problem first, and to stop and report when the problem cannot happen.

- Keep behavior the same, except for a bug that you proved. For a bug, write the failing test first.
- Pin current behavior with a test before a refactor. Prove that a new test can fail: break the code, see it fail, restore it.
- Review the diff yourself before you publish. Remove anything that the item does not need.
- One PR for each item, small enough to review in one sitting. Say what was wrong, what changed and how you checked it. Follow the repository's PR template and commit style. Link the PR to its item.
- When a bug left bad data or files behind, add the search for them as its own item. Report what you find before you delete anything.

## 5. Merge

The prompt gives the merge policy of each repository. Where the operator merges, mark the PR ready only when it is green, and answer the review.

**Auto-merge.** Only where the prompt says to merge when green. Merge one PR at a time, when all of these are true:
1. Every check passed on the current head commit. Look at the check list yourself, because some repositories have no branch protection and GitHub will not stop you. No checks at all is not a pass.
2. The branch merges cleanly and contains the changes that main got in the same files.
3. No review comment is open.
4. The PR changes no product behavior except a proven bug, and changes no stored data.
5. No deploy of main is still running. A merge can cancel it.

After the merge, watch CI and the deploy on main. If your change broke main, fix it or revert it at once, before any other work.

Never change branch protection, never use an admin merge, never force-push and never skip a hook.

## 6. Record

This job has one KPI, and no more. Keep it with the `routine_kpi` tool: `list` first, `define` it on the first run, which this skill asks for, and `record` a value on each run. Use the same measurement every time, and check that the tool did not cut the data: GitHub returns at most 1,000 runs for one search. When you cannot measure a value, leave it out. A zero is a measurement.

Before you finish:
1. Check what happened to the PRs of earlier runs. A merged PR ships its item by itself. When one was closed or reverted, write the reason on the item.
2. Release each claim that you will not finish, with a note.
3. Write each lesson where the next run reads it. When this skill or the prompt steered you wrong, propose the new wording in the report.

## 7. Report

The operator reads the first line and maybe the rest.

- First line: `Nothing to do.`, `Shipped <n>.` or `Needs you: <n> decisions.`
- Each PR: link, what it improves, state.
- Each open decision, with your recommendation.
- The KPI in a `kpi` block, with the points of the last runs.
- What you skipped, and problems with access.
