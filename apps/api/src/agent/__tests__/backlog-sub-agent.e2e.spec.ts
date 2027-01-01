import { afterAll, describe, expect, it } from 'bun:test'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { EBacklogActor, EBacklogState, EMessageOrigin, type ModelPort } from '@dltech/atlas-core'
import { createDb } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { CREW_AGENT_TYPES } from '@dltech/atlas-plugin-crew/core'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'

import { composedPluginsOf, controlEventSchema } from '../registered-plugins'
import { LocalSandboxProvider } from '../testing/local-sandbox-provider'
import { offlinePodControlOf } from '../testing/rig-pod-control'
import {
  CollectingLog,
  E2E_SECRET,
  makeHolder,
  makeInMemoryBus,
  makePresence,
  waitForSeq,
} from './e2e-support'

const testDb = useTestDatabase()

const USER = 'user-1'
const PROJECT = 'proj-1'
const SESSION = 'backlog-sub-agents'
const THREAD = `thread-${SESSION}`
const SCOPE = { userId: USER, projectId: PROJECT }
const ASKER = 'general-purpose'

const TYPES = CREW_AGENT_TYPES.map((type, index) => ({
  name: type.name,
  number: index + 1,
  marker: `BRIEF[${type.name}]`,
}))
const ASKED = TYPES.length + 1

const backlogCall = (args: { callId: string; input: unknown }) => ({ name: 'backlog', ...args })

const childStepsOf = (type: (typeof TYPES)[number]): ScriptedModelStep[] => [
  {
    calls: [
      backlogCall({
        callId: `add-${type.name}`,
        input: {
          action: 'add',
          title: `Found by ${type.name}`,
          problem: 'a sub-agent saw it',
        },
      }),
      backlogCall({
        callId: `claim-${type.name}`,
        input: { action: 'claim', item: type.number, area: [`src/${type.name}`] },
      }),
    ],
  },
  ...(type.name === ASKER
    ? [
        {
          calls: [
            backlogCall({
              callId: 'claim-asked',
              input: { action: 'claim', item: ASKED, area: ['src/asked'] },
            }),
          ],
        },
        {
          calls: [
            backlogCall({
              callId: 'ask',
              input: {
                action: 'ask',
                item: ASKED,
                question: 'Delete the old path?',
                options: ['Delete it', 'Keep it'],
                recommended: 'Delete it',
                why: 'nothing calls it',
              },
            }),
          ],
        },
      ]
    : []),
  { text: `${type.name} is done` },
]

const routedModel = () => {
  const parent = new ScriptedModel([
    {
      calls: TYPES.map((type) => ({
        callId: `spawn-${type.name}`,
        name: 'agent_spawn',
        input: { agentType: type.name, intent: 'use the backlog', brief: type.marker },
      })),
    },
    ...Array.from({ length: TYPES.length * 2 }, () => ({ text: 'noted' })),
  ])
  const children = new Map(
    TYPES.map((type) => [type.name, new ScriptedModel(childStepsOf(type))] as const),
  )
  const model: ModelPort = {
    identity: parent.identity,
    step: async (args) => {
      if (args.tools.some((tool) => tool.name === 'agent_spawn')) return parent.step(args)
      const assembled = JSON.stringify(args.assembled)
      const type = TYPES.find((candidate) => assembled.includes(candidate.marker))
      const child = type === undefined ? undefined : children.get(type.name)
      return (child ?? parent).step(args)
    },
  }
  return { model, parent, children }
}

describe('the backlog in a sub-agent of each built-in type', () => {
  const sandbox = new LocalSandboxProvider({ daemonSecret: E2E_SECRET })

  afterAll(async () => {
    await sandbox.stopAll()
  })

  it('offers the tool, and claims and adds for the session', async () => {
    const env = {
      jinaApiKey: undefined,
      databaseUrl: testDb().url,
      secretsEncryptionKey: 'k'.repeat(64),
    }
    const db = createDb(testDb().pool)
    const plugins = composedPluginsOf(env)
    const plane = new ControlPlane({
      store: new PostgresControlStore(db),
      eventSchema: controlEventSchema,
      pluginViews: plugins.views,
    })
    await db.orm.public.User.create({
      id: USER,
      name: USER,
      email: `${USER}@test.local`,
      active: true,
    })
    await db.orm.public.Project.create({
      id: PROJECT,
      name: 'Atlas',
      ownerUserId: USER,
      createdById: USER,
      repo: null,
    })
    await plane.createSession({
      sessionId: SESSION,
      userId: USER,
      projectId: PROJECT,
      mainThreadId: THREAD,
    })
    for (const title of [...TYPES.map((type) => `Item for ${type.name}`), 'Item to ask about']) {
      await plane.backlog.add({
        ...SCOPE,
        by: { kind: EBacklogActor.Operator },
        draft: { title, problem: 'it is wrong', evidence: '', routineId: null },
      })
    }
    await plane.post({
      sessionId: SESSION,
      kind: INBOX_KIND_MESSAGE,
      payload: JSON.stringify({ text: 'spawn them all', via: EMessageOrigin.Operator }),
    })

    const bus = makeInMemoryBus()
    const { model, children } = routedModel()
    const log = new CollectingLog()
    const holder = makeHolder({
      presence: makePresence({ url: testDb().url, label: 'backlog-sub-agents' }),
      plane,
      bus,
      sandbox,
      log,
      plugins,
      control: offlinePodControlOf({ db, plane }),
      modelFor: () => model,
      sweepMs: 500,
      scripts: {},
    })
    try {
      await holder.start()
      await bus.wake(SESSION)
      await waitForSeq({
        plane,
        threadId: THREAD,
        want: (all) => all.filter((row) => row.type === 'agent-ended').length === TYPES.length,
        timeoutMs: 45_000,
      })

      const { items } = await plane.backlog.list({ ...SCOPE, states: undefined })
      for (const type of TYPES) {
        const offered = children.get(type.name)?.requests[0]?.tools.map((tool) => tool.name)
        expect(offered).toContain('backlog')
        expect(offered).not.toContain('routine')
        expect(offered).not.toContain('routine_kpi')
        expect(items.find((item) => item.number === type.number)).toMatchObject({
          state: EBacklogState.InProgress,
          sessionId: SESSION,
          area: [`src/${type.name}`],
        })
        expect(items.find((item) => item.title === `Found by ${type.name}`)).toMatchObject({
          foundBySessionId: SESSION,
        })
      }
      expect(items.find((item) => item.number === ASKED)).toMatchObject({
        state: EBacklogState.NeedsDecision,
        sessionId: null,
      })
      expect(JSON.stringify(children.get(ASKER)?.requests.at(-1)?.assembled)).toContain(
        'the main thread of this session as a message, not to you',
      )
    } catch (error) {
      throw new Error(`${String(error)}\n${log.dump('host')}`)
    } finally {
      holder.discard()
    }
  }, 90_000)
})
