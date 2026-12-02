import {
  EPullRequestChecksStateWire,
  EPullRequestStateWire,
  type GithubPrState,
  type PrStateWire,
} from '@dltech/atlas-wire/web'

const KNOWN_STATES: ReadonlySet<string> = new Set(Object.values(EPullRequestStateWire))
const KNOWN_CHECKS_STATES: ReadonlySet<string> = new Set(Object.values(EPullRequestChecksStateWire))

export function prStateWireOfApi(state: GithubPrState): PrStateWire | undefined {
  if (!KNOWN_STATES.has(state.state)) return undefined
  return {
    repo: state.repoFullName,
    number: state.prNumber,
    url: state.url,
    branch: state.headBranch,
    state: state.state as EPullRequestStateWire,
    title: state.title,
    checksRunning: state.checksRunning,
    checksPassed: state.checksPassed,
    checksFailed: state.checksFailed,
    checksExpected: state.checksExpected,
    checksState: KNOWN_CHECKS_STATES.has(state.checksState ?? '')
      ? (state.checksState as EPullRequestChecksStateWire)
      : undefined,
    mergeable: state.mergeable,
    ...(state.mergeQueued === undefined ? {} : { mergeQueued: state.mergeQueued }),
    ...(state.autoMerge === undefined ? {} : { autoMerge: state.autoMerge }),
    ...(state.polled === undefined ? {} : { polled: state.polled }),
  }
}
