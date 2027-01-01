import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { EStreamSubscribeKind } from '@dltech/atlas-protocol'

import type { ProjectsChangedWatch } from '../follow-types'
import type { SubscriptionSession } from '../subscription-port'
import { FollowRig, OWNER } from './follow-rig'

class ProjectsWatch implements ProjectsChangedWatch {
  private readonly listeners = new Set<(userId: string) => void>()

  onProjectsChanged(listener: (userId: string) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  onBacklogChanged(): () => void {
    return () => undefined
  }

  onRoutinesChanged(): () => void {
    return () => undefined
  }

  announce(userId: string): void {
    for (const listener of [...this.listeners]) listener(userId)
  }
}

describe('sessions projects changed', () => {
  let rig: FollowRig
  let projects: ProjectsWatch
  let session: SubscriptionSession

  const listen = async (): Promise<void> => {
    await session.handle({
      type: 'subscribe',
      id: 'list',
      kind: EStreamSubscribeKind.Sessions,
    })
  }

  beforeEach(async () => {
    projects = new ProjectsWatch()
    rig = new FollowRig({ projects })
    await rig.seed({ events: 0 })
    session = rig.open()
  })

  afterEach(() => {
    rig.dispose()
  })

  it('pushes a projects change to the subscriptions of that user', async () => {
    await listen()
    await rig.settled()

    projects.announce(OWNER)

    expect(rig.frames('projects-changed')).toEqual([{ type: 'projects-changed', id: 'list' }])
  })

  it('pushes no projects change to another user', async () => {
    await listen()
    await rig.settled()

    projects.announce('user-b')

    expect(rig.frames('projects-changed')).toEqual([])
  })
})
