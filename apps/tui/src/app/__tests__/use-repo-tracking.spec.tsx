import { describe, expect, test } from 'bun:test'

import { ERepoTracking, type RepoTrackingWireEntry } from '@dltech/atlas-core'

import { mountProbe } from '../../ui/hooks/__tests__/mention-reader-fixture'
import type { SessionGithubApi } from '../session-github-api'
import { useRepoTracking, type RepoTrackingControl } from '../use-repo-tracking'

const INSTALL_URL = 'https://github.com/apps/atlas/installations/new'

type TTrackingApi = Pick<SessionGithubApi, 'repoTracking' | 'dismissAppInstallNotice'>

type TStub = {
  api: TTrackingApi
  asked: string[][]
  dismissed: string[]
  entries: readonly RepoTrackingWireEntry[]
  hold: boolean
  releases: (() => void)[]
  refuseDismiss: boolean
  dismissGate: (() => void)[]
  bySpan: Record<string, readonly RepoTrackingWireEntry[]>
}

const stub = (): TStub => {
  const state: TStub = {
    api: {
      repoTracking: async (repos) => {
        state.asked.push([...repos])
        const answer = state.bySpan[repos.join(',')] ?? state.entries
        if (state.hold) {
          await new Promise<void>((release) => state.releases.push(release))
        }
        return answer
      },
      dismissAppInstallNotice: async (repoFullName) => {
        if (!state.refuseDismiss) {
          state.dismissed.push(repoFullName)
          return
        }
        await new Promise<void>((release) => state.dismissGate.push(release))
        throw new Error('offline')
      },
    },
    asked: [],
    dismissed: [],
    entries: [],
    hold: false,
    releases: [],
    refuseDismiss: false,
    dismissGate: [],
    bySpan: {},
  }
  state.entries = [
    {
      repoFullName: 'hannibalai/lotus-maintainer',
      tracking: ERepoTracking.Polled,
      installUrl: INSTALL_URL,
    },
    {
      repoFullName: 'hannibalai/lotus-web',
      tracking: ERepoTracking.Polled,
      installUrl: INSTALL_URL,
    },
  ]
  return state
}

const REPOS = ['hannibalai/lotus-maintainer', 'hannibalai/lotus-web']

const probe: { control: RepoTrackingControl | null; problems: string[]; published: number } = {
  control: null,
  problems: [],
  published: 0,
}

const controlOf = (): RepoTrackingControl => {
  if (probe.control === null) throw new Error('the tracking hook is not rendered')
  return probe.control
}

const mounted = async (api: TTrackingApi) => {
  probe.control = null
  probe.problems = []
  probe.published = 0

  function Harness(props: { api: TTrackingApi }): React.ReactNode {
    probe.control = useRepoTracking({
      api: () => props.api,
      onCoverage: () => {
        probe.published += 1
      },
      onProblem: (reason) => probe.problems.push(reason),
    })
    return <text>{String(probe.published)}</text>
  }

  const harness = await mountProbe({
    render: (props: { api: TTrackingApi }) => <Harness api={props.api} />,
    props: { api },
  })
  const settle = async (): Promise<void> => {
    await harness.act(async () => {
      await Promise.resolve()
    })
  }
  return { harness, settle }
}

const release = async (
  harness: { act: (run: () => Promise<void>) => Promise<void> },
  waiting: (() => void)[],
  clear: () => void,
) => {
  await harness.act(async () => {
    clear()
    for (const resolve of waiting) resolve()
    await Promise.resolve()
  })
}

describe('repo coverage in the conversation list', () => {
  test('asks once for the repos it is shown', async () => {
    const state = stub()
    const { harness } = await mounted(state.api)
    try {
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
        controlOf().handleRepos(REPOS)
      })
      expect(state.asked).toHaveLength(1)
      expect(state.asked[0]).toEqual([...REPOS].sort())
    } finally {
      await harness.done()
    }
  })

  test('asks again when the drawer is opened again', async () => {
    const state = stub()
    const { harness, settle } = await mounted(state.api)
    try {
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
      })
      await settle()
      await harness.act(async () => {
        controlOf().refresh()
      })
      expect(state.asked).toHaveLength(2)
    } finally {
      await harness.done()
    }
  })

  test('asks once while an identical refresh is in flight', async () => {
    const state = stub()
    const { harness } = await mounted(state.api)
    try {
      state.hold = true
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
        controlOf().refresh()
        controlOf().refresh()
      })
      expect(state.asked).toHaveLength(1)
    } finally {
      state.hold = false
      await harness.done()
    }
  })

  test('drops the previous client coverage and asks it again for the next client', async () => {
    const first = stub()
    const second = stub()
    const { harness, settle } = await mounted(first.api)
    try {
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
      })
      await settle()
      expect(
        controlOf()
          .lookup()
          .isPolled(REPOS[0] ?? ''),
      ).toBe(true)

      await harness.rerender({ api: second.api })
      expect(
        controlOf()
          .lookup()
          .isPolled(REPOS[0] ?? ''),
      ).toBe(false)
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
      })
      await settle()
      expect(second.asked).toHaveLength(1)
      expect(
        controlOf()
          .lookup()
          .isPolled(REPOS[0] ?? ''),
      ).toBe(true)
    } finally {
      await harness.done()
    }
  })

  test('brings back only the repo whose dismissal failed', async () => {
    const state = stub()
    const { harness, settle } = await mounted(state.api)
    try {
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
      })
      await settle()

      state.refuseDismiss = true
      await harness.act(async () => {
        controlOf().dismiss('hannibalai/lotus-maintainer')
      })
      expect(controlOf().lookup().installUrlOf('hannibalai/lotus-maintainer')).toBeUndefined()

      state.entries = [
        {
          repoFullName: 'hannibalai/lotus-maintainer',
          tracking: ERepoTracking.Polled,
          installUrl: INSTALL_URL,
        },
        { repoFullName: 'hannibalai/lotus-web', tracking: ERepoTracking.App },
      ]
      await harness.act(async () => {
        controlOf().refresh()
      })
      await settle()
      expect(controlOf().lookup().isPolled('hannibalai/lotus-web')).toBe(false)

      await release(harness, state.dismissGate, () => {
        state.dismissGate = []
      })
      await settle()

      expect(controlOf().lookup().installUrlOf('hannibalai/lotus-maintainer')).toBe(INSTALL_URL)
      expect(controlOf().lookup().isPolled('hannibalai/lotus-web')).toBe(false)
      expect(probe.problems).toEqual(['could not dismiss the polling notice'])
    } finally {
      await harness.done()
    }
  })

  test('keeps the coverage of the current span when an older span answers later', async () => {
    const state = stub()
    state.bySpan = {
      'hannibalai/lotus-maintainer': [
        {
          repoFullName: 'hannibalai/lotus-maintainer',
          tracking: ERepoTracking.Polled,
          installUrl: INSTALL_URL,
        },
      ],
    }
    const { harness, settle } = await mounted(state.api)
    try {
      state.hold = true
      await harness.act(async () => {
        controlOf().handleRepos([REPOS[0] ?? ''])
      })
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
      })

      await harness.act(async () => {
        state.releases.pop()?.()
        await Promise.resolve()
      })
      await settle()
      expect(controlOf().lookup().isPolled('hannibalai/lotus-web')).toBe(true)

      await release(harness, state.releases, () => {
        state.releases = []
      })
      await settle()
      expect(controlOf().lookup().isPolled('hannibalai/lotus-web')).toBe(true)
    } finally {
      state.hold = false
      await harness.done()
    }
  })

  test('keeps a dismissed notice hidden when a refresh in flight answers after it', async () => {
    const state = stub()
    const { harness, settle } = await mounted(state.api)
    try {
      state.hold = true
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
      })

      await harness.act(async () => {
        controlOf().dismiss('hannibalai/lotus-maintainer')
      })
      await settle()
      expect(controlOf().lookup().installUrlOf('hannibalai/lotus-maintainer')).toBeUndefined()

      await release(harness, state.releases, () => {
        state.releases = []
      })
      await settle()

      expect(controlOf().lookup().installUrlOf('hannibalai/lotus-maintainer')).toBeUndefined()
      expect(state.asked).toHaveLength(2)
      expect(controlOf().lookup().installUrlOf('hannibalai/lotus-web')).toBe(INSTALL_URL)
    } finally {
      state.hold = false
      await harness.done()
    }
  })

  test('asks again for the current span once a dismissal lands', async () => {
    const state = stub()
    const { harness, settle } = await mounted(state.api)
    try {
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
      })
      await settle()
      expect(state.asked).toHaveLength(1)

      await harness.act(async () => {
        controlOf().dismiss('hannibalai/lotus-maintainer')
      })
      await settle()

      expect(state.asked).toHaveLength(2)
      expect(state.asked[1]).toEqual([...REPOS].sort())
    } finally {
      await harness.done()
    }
  })

  test('shows the notice again on the next client after a dismissal', async () => {
    const first = stub()
    const second = stub()
    const { harness, settle } = await mounted(first.api)
    try {
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
      })
      await settle()
      await harness.act(async () => {
        controlOf().dismiss(REPOS[0] ?? '')
      })
      await settle()
      expect(
        controlOf()
          .lookup()
          .installUrlOf(REPOS[0] ?? ''),
      ).toBeUndefined()

      await harness.rerender({ api: second.api })
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
      })
      await settle()

      expect(
        controlOf()
          .lookup()
          .installUrlOf(REPOS[0] ?? ''),
      ).toBe(INSTALL_URL)
    } finally {
      await harness.done()
    }
  })

  test('does not write the rollback of a dismissal into the next client', async () => {
    const first = stub()
    const second = stub()
    const { harness, settle } = await mounted(first.api)
    try {
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
      })
      await settle()

      first.refuseDismiss = true
      await harness.act(async () => {
        controlOf().dismiss(REPOS[0] ?? '')
      })

      second.entries = [
        { repoFullName: REPOS[0] ?? '', tracking: ERepoTracking.App },
        { repoFullName: REPOS[1] ?? '', tracking: ERepoTracking.App },
      ]
      await harness.rerender({ api: second.api })
      await harness.act(async () => {
        controlOf().handleRepos(REPOS)
      })
      await settle()
      expect(
        controlOf()
          .lookup()
          .isPolled(REPOS[0] ?? ''),
      ).toBe(false)

      await release(harness, first.dismissGate, () => {
        first.dismissGate = []
      })
      await settle()

      expect(
        controlOf()
          .lookup()
          .isPolled(REPOS[0] ?? ''),
      ).toBe(false)
      expect(
        controlOf()
          .lookup()
          .installUrlOf(REPOS[0] ?? ''),
      ).toBeUndefined()
      expect(probe.problems).toEqual([])
    } finally {
      await harness.done()
    }
  })
})
