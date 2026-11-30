import { lostShellsOf, type Event } from '@dltech/atlas-core'
import { foldedViewOf, listedByContext, viewLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { describe, expect, it } from 'bun:test'

import { lostShellsIn, OPEN_SHELLS_VIEW, openShellsView, type OpenShellsState } from '../open-view'

const SHELLS = ['sh_1', 'sh_2', 'sh_3']
const BOOTS = [undefined, 'boot-a', 'boot-b']

const started = (shellId: string, bootId: string | undefined) => ({
  type: 'background-shell-started',
  shellId,
  command: `run ${shellId}`,
  ...(bootId === undefined ? {} : { bootId }),
})

const ended = (shellId: string, bootId: string | undefined, stage: string | undefined) => ({
  type: 'background-shell-ended',
  shellId,
  command: `run ${shellId}`,
  ...(bootId === undefined ? {} : { bootId }),
  ...(stage === undefined ? {} : { notice: { id: `n-${shellId}`, stage } }),
})

const pool = SHELLS.flatMap((shellId) =>
  BOOTS.flatMap((bootId) => [
    started(shellId, bootId),
    ended(shellId, bootId, undefined),
    ended(shellId, bootId, 'delivered'),
    ended(shellId, bootId, 'arrived'),
  ]),
)

const identityOf = (shells: readonly { shellId: string; bootId?: string | undefined }[]) =>
  shells.map((shell) => `${shell.bootId ?? ''}${shell.shellId}`)

describe('the open shells view', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    it(`lists the lost shells the plugin context log lists, seed ${seed}`, () => {
      const log = viewLogOf({ seed, length: 120, pool, edits: seed > 4 })
      const state = foldedViewOf<OpenShellsState>({
        views: [openShellsView],
        log,
        name: OPEN_SHELLS_VIEW,
      })
      const oracle = lostShellsOf(listedByContext(log) as readonly Event[])
      expect(identityOf(lostShellsIn(state))).toEqual(identityOf(oracle))
      expect(lostShellsIn(state).map((shell) => shell.started.id)).toEqual(
        oracle.map((shell) => shell.started.id),
      )
    })
  }
})
