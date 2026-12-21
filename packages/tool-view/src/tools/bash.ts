/**
 * What a shell command actually DID.
 *
 * A run of `bash` calls is the least informative thing a transcript can say, because `bash` is not
 * one tool — it is every tool. So each command is read before it is counted: the ones that are
 * really reads join the read clause, the ones that are really searches join the search clause, and
 * the handful worth naming get a sentence of their own.
 *
 * Ordered: the first matcher that fires wins, so the specific ones come before the general.
 */

import { EDetail, EGather, EToolClass, type Classified } from './kinds'
import {
  ECountUnit,
  EMeasureKind,
  EStatus,
  ETargetKind,
  countOf,
  labelOf,
  statusOf,
  type ToolMeasure,
  type ToolTarget,
} from '../view/target'

export type Shell = {
  command: string
  /**
   * What the MODEL said the command does.
   *
   * The bash tool asks for it on every call and it is the one field in the payload written to be
   * read — `Rename wide to roomy and typecheck` beats `cd … && python3 - <<'PY'` in every row it
   * ever appears in.
   */
  description: string
  stdout: string
  exitCode: number | null
  ok: boolean
  backgrounded?: boolean | undefined
  shellId?: string | undefined
}

/**
 * A shell line exits with the status of its LAST stage, while `readShell` reads the clause from the
 * EARLIEST recognised one. `grep -rn foo src | head -20; ls apps; cat missing.json` is a search that
 * found its matches and exits 1 because `cat` did not.
 *
 * So a gathered clause may only trust the exit code when the line held a single stage. Across 30
 * real threads every gathered call marked failed was a multi-stage line whose command had worked;
 * the status belonged to somebody else's stage. A named command keeps trusting it either way —
 * reading that code is the whole reason those matchers exist.
 */
type Staged = Shell & { ownsExit: boolean }

type Matcher = {
  when: RegExp
  read: (shell: Staged) => Classified
}

const lines = (text: string): number => (text.length === 0 ? 0 : text.trim().split('\n').length)

const gathered = (args: {
  gather: EGather
  shell: Staged
  detail?: EDetail
  /** Whether this clause's metric is worth TOTALLING. The note is drawn either way. */
  counts?: boolean
  /**
   * The status this command exits with to say it found NOTHING, which is a result and not a failure.
   *
   * POSIX reserves grep's exit 1 for "no lines were selected" and 2 for an error, and rg, ack and
   * ugrep all follow it. A search that came back empty answered the question it was asked.
   * https://pubs.opengroup.org/onlinepubs/9699919799/utilities/grep.html
   */
  empty?: number
}): Classified => {
  const printed = lines(args.shell.stdout)
  const foundNothing = args.empty !== undefined && args.shell.exitCode === args.empty
  const broke = args.shell.ownsExit && !args.shell.ok && !foundNothing

  const measure: ToolMeasure = broke
    ? { kind: EMeasureKind.Exit, value: args.shell.exitCode ?? 1 }
    : printed > 0
      ? countOf(ECountUnit.Line, printed)
      : { kind: EMeasureKind.None }

  return {
    klass: EToolClass.Gathered,
    gather: args.gather,
    target: commandTarget(args.shell),
    failed: broke,
    measure,
    metric: broke || args.counts === false ? null : printed,
    detail: args.detail ?? EDetail.Terminal,
  }
}

const said = (shell: Shell): string =>
  shell.description.length > 0 ? shell.description : firstLine(shell.command)

const commandTarget = (shell: Shell): ToolTarget => ({
  kind: ETargetKind.Command,
  value: said(shell),
})

const named = (args: {
  target: ToolTarget
  measure: ToolMeasure
  failed: boolean
  detail?: EDetail
}): Classified => ({
  klass: EToolClass.Command,
  gather: null,
  target: args.target,
  failed: args.failed,
  measure: args.measure,
  metric: null,
  detail: args.detail ?? EDetail.Terminal,
})

export const firstLine = (command: string): string => command.split('\n')[0]?.trim() ?? command

/** `cd … && real command` — the prefix is where the agent stood, not what it did. */
export const withoutCd = (command: string): string =>
  command.replace(/^cd\s+(?:'[^']*'|"[^"]*"|\S+)\s*&&\s*/, '').trim()

const TEST_TALLY = /^\s*(\d+)\s+pass\b/m

const FAIL_TALLY = /^\s*(\d+)\s+fail\b/m

function testsRead(shell: Shell): Classified {
  const passed = Number.parseInt(TEST_TALLY.exec(shell.stdout)?.[1] ?? '', 10)
  const failed = Number.parseInt(FAIL_TALLY.exec(shell.stdout)?.[1] ?? '', 10)

  if (!Number.isInteger(passed)) {
    return named({
      target: commandTarget(shell),
      measure: statusOf(shell.ok ? EStatus.Done : EStatus.Failed),
      failed: !shell.ok,
      detail: EDetail.Tests,
    })
  }

  const broke = Number.isInteger(failed) && failed > 0
  return {
    klass: EToolClass.Command,
    gather: null,
    target: { kind: ETargetKind.Tests, passed, failed: Number.isInteger(failed) ? failed : null },
    failed: broke,
    measure: statusOf(broke ? EStatus.Failed : EStatus.Green),
    metric: null,
    detail: EDetail.Tests,
  }
}

const NO_MATCHES = 1

const TS_ERROR = /error TS\d+/g

function typecheckRead(shell: Shell): Classified {
  const errors = shell.stdout.match(TS_ERROR)?.length ?? 0
  const ok = shell.ok && errors === 0
  return named({
    target: { kind: ETargetKind.Typecheck, errors, ok },
    measure: statusOf(ok ? EStatus.Green : EStatus.Failed),
    failed: !ok,
  })
}

const branchOf = (command: string): string | undefined => {
  const explicit = /git\s+push\s+(\S+)\s+(\S+)/.exec(command)
  if (explicit !== null) return `${explicit[1]}/${explicit[2]}`
  return undefined
}

const subjectOf = (command: string): string | undefined =>
  /-m\s+(?:'([^']*)'|"([^"]*)")/.exec(command)?.[1] ??
  /-m\s+(?:'([^']*)'|"([^"]*)")/.exec(command)?.[2]

const MATCHERS: readonly Matcher[] = [
  {
    when: /^git\s+push\b/,
    read: (shell) => {
      const branch = branchOf(shell.command)
      return named({
        target: { kind: ETargetKind.Push, ...(branch === undefined ? {} : { value: branch }) },
        measure: statusOf(shell.ok ? EStatus.Pushed : EStatus.Failed),
        failed: !shell.ok,
      })
    },
  },
  {
    when: /^git\s+commit\b/,
    read: (shell) => {
      const subject = subjectOf(shell.command)
      return named({
        target: { kind: ETargetKind.Commit, ...(subject === undefined ? {} : { value: subject }) },
        measure: statusOf(shell.ok ? EStatus.Committed : EStatus.Failed),
        failed: !shell.ok,
      })
    },
  },
  {
    when: /^git\s+add\b/,
    read: (shell) =>
      named({
        target: { kind: ETargetKind.Staged },
        measure: statusOf(shell.ok ? EStatus.Staged : EStatus.Failed),
        failed: !shell.ok,
      }),
  },
  {
    when: /^git\s+(status|diff|log|show)\b/,
    read: (shell) => gathered({ gather: EGather.Read, shell }),
  },
  { when: /\b(bun|npm|pnpm|yarn)\s+(run\s+)?test\b/, read: testsRead },
  { when: /\b(tsc|typecheck)\b/, read: typecheckRead },
  {
    when: /^(rm|mv|cp|mkdir|chmod|touch)\b/,
    read: (shell) =>
      named({
        target: commandTarget(shell),
        measure: statusOf(shell.ok ? EStatus.Done : EStatus.Failed),
        failed: !shell.ok,
        detail: EDetail.None,
      }),
  },
  {
    when: /^(sleep|timeout)\b/,
    read: (shell) => gathered({ gather: EGather.Run, shell, counts: false }),
  },
  {
    when: /^(sed\s+-n|cat|head|tail|wc)\b/,
    read: (shell) => gathered({ gather: EGather.Read, shell }),
  },
  {
    when: /^(grep|rg|ugrep|ack)\b/,
    read: (shell) => gathered({ gather: EGather.Search, shell, empty: NO_MATCHES }),
  },
  {
    when: /^(ls|find|tree)\b/,
    read: (shell) => gathered({ gather: EGather.List, shell, counts: false }),
  },
]

/**
 * A shell line is rarely one command. `echo "=== x ===" && grep -rn … | head -40` is a SEARCH with
 * scaffolding either side of it, and matching only the first word calls it a `run`.
 *
 * Stage first, then matchers: the EARLIEST recognised stage wins, because that is the one the rest of
 * the line is feeding. Scanning matcher-first instead let a trailing `wc -l` outrank a leading `ls`
 * and call a directory listing a read.
 */
const stagesOf = (command: string): string[] =>
  command
    .split(/&&|\|\||\||;/)
    .map((stage) => stage.trim())
    .filter((stage) => stage.length > 0)

export function readShell(shell: Shell): Classified {
  if (shell.backgrounded === true) {
    return named({
      target: commandTarget(shell),
      measure: shell.shellId === undefined ? statusOf(EStatus.Background) : labelOf(shell.shellId),
      failed: false,
      detail: EDetail.Terminal,
    })
  }

  const command = withoutCd(shell.command)
  const stages = stagesOf(firstLine(command))
  const staged: Staged = { ...shell, command, ownsExit: stages.length <= 1 }

  for (const stage of stages) {
    const matcher = MATCHERS.find((candidate) => candidate.when.test(stage))
    if (matcher !== undefined) return matcher.read(staged)
  }

  return gathered({ gather: EGather.Run, shell: staged, counts: false })
}
