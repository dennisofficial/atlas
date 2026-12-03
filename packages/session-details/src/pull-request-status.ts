import type { PullRequestEntry } from './pull-request-entry'

export enum ECheckCountTone {
  Muted = 'muted',
  Running = 'running',
  Passed = 'passed',
  Failed = 'failed',
}

export type CheckCountPart = {
  text: string
  tone: ECheckCountTone
}

export type PullRequestStatus = {
  state: string
  checks: CheckCountPart[]
  checksLabel: string | undefined
}

export const PULL_REQUEST_STATE_UNKNOWN = 'State unknown'
export const CHECKS_INCOMPLETE = 'Checks incomplete'

const countTextOf = (count: number | undefined): string =>
  count === undefined ? 'unknown' : String(count)

export const pullRequestStatusOf = (
  entry: Pick<PullRequestEntry, 'state' | 'checksRunning' | 'checksPassed' | 'checksFailed'>,
): PullRequestStatus => {
  const { checksRunning: running, checksPassed: passed, checksFailed: failed } = entry
  const state = entry.state ?? PULL_REQUEST_STATE_UNKNOWN
  if (running === undefined && passed === undefined && failed === undefined) {
    return { state, checks: [], checksLabel: undefined }
  }
  const complete = running !== undefined && passed !== undefined && failed !== undefined
  const checks: CheckCountPart[] = []
  if (running !== undefined) {
    checks.push({
      text: `${running} running`,
      tone: running > 0 ? ECheckCountTone.Running : ECheckCountTone.Muted,
    })
  }
  if (passed !== undefined) {
    checks.push({
      text: `${passed} passed`,
      tone: complete && passed > 0 ? ECheckCountTone.Passed : ECheckCountTone.Muted,
    })
  }
  if (failed !== undefined) {
    checks.push({
      text: `${failed} failed`,
      tone: failed > 0 ? ECheckCountTone.Failed : ECheckCountTone.Muted,
    })
  }
  if (!complete) checks.push({ text: CHECKS_INCOMPLETE, tone: ECheckCountTone.Muted })
  return {
    state,
    checks,
    checksLabel: `${countTextOf(running)} running, ${countTextOf(passed)} passed, ${countTextOf(failed)} failed`,
  }
}
