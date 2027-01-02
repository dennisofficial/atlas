import { describe, expect, it, mock } from 'bun:test'

import { expoRouterMock, reactNativeMock } from '../../thread/__tests__/react-native-mock'
import type { TWorldStart } from './router-world'

mock.module('react-native', reactNativeMock)

const { ETab, routerWorldOf } = await import('./router-world')

let world = routerWorldOf({ tab: ETab.Sessions, sessions: [{ name: 'index' }] })

mock.module('expo-router', () => ({
  ...expoRouterMock(),
  router: {
    ...expoRouterMock().router,
    replace: (href: unknown) => world.router.replace(href),
    dismissTo: (href: unknown) => world.router.dismissTo(href),
    dismissAll: () => world.router.dismissAll(),
  },
}))

const { applyNavigation } = await import('../apply-navigation')
const { sessionArrivalOf } = await import('../root-navigation')

const open = ({ id, selected }: { id: string; selected: string | null }) => {
  for (const step of sessionArrivalOf({ pathname: world.pathname(), id, selected }))
    applyNavigation(step)
}

const start = (args: TWorldStart) => {
  world = routerWorldOf(args)
}

const DETAILS = ['[id]/file', '[id]/service', '[id]/shell']
const STACKS = [
  { title: 'the transcript', sessions: [{ name: '[id]', id: 'A' }] },
  ...DETAILS.map((name) => ({
    title: name,
    sessions: [
      { name: '[id]', id: 'A' },
      { name, id: 'A' },
    ],
  })),
]
const TARGETS = ['A', 'B']

const expectArrival = (target: string) => {
  expect(world.screens()).toEqual(['(tabs)'])
  expect(world.tab()).toBe('sessions')
  expect(world.sessions()).toEqual([`[id] ${target}`])
  expect(world.unhandled).toEqual([])
}

describe('the navigation state after a session opens', () => {
  for (const tab of Object.values(ETab)) {
    for (const stack of STACKS) {
      for (const target of TARGETS) {
        it(`holds only ${target}, from ${tab} with ${stack.title} on the sessions stack`, () => {
          start({ tab, sessions: stack.sessions })

          open({ id: target, selected: 'A' })

          expectArrival(target)
        })
      }
    }
  }

  const ABOVE = [
    { title: 'a backlog item', above: [{ name: 'backlog/[projectId]/[number]' }] },
    { title: 'the session info sheet', above: [{ name: 'session-info/[id]' }] },
    { title: 'the new session modal', above: [{ name: 'new' }] },
    {
      title: 'a second step of a modal flow',
      above: [{ name: 'new-project', nested: ['index', 'repository'] }],
    },
  ]

  for (const { title, above } of ABOVE) {
    for (const tab of [ETab.Sessions, ETab.Projects]) {
      for (const stack of STACKS) {
        for (const target of TARGETS) {
          it(`holds only ${target}, from ${title} over ${tab} with ${stack.title}`, () => {
            start({ tab, sessions: stack.sessions, above })

            open({ id: target, selected: 'A' })

            expectArrival(target)
          })
        }
      }
    }
  }

  it('keeps the transcript that is there when it is the session asked for', () => {
    start({ tab: ETab.Factory, sessions: STACKS[1]?.sessions ?? [] })
    const [transcript] = world.sessionKeys()

    open({ id: 'A', selected: 'A' })

    expect(world.sessionKeys()).toEqual([transcript ?? ''])
  })

  it('mounts a new transcript for another session', () => {
    start({ tab: ETab.Sessions, sessions: STACKS[0]?.sessions ?? [] })
    const [transcript] = world.sessionKeys()

    open({ id: 'B', selected: 'A' })

    expect(world.sessionKeys()).not.toContain(transcript)
  })

  for (const tab of [ETab.Sessions, ETab.Factory]) {
    it(`holds only B when no session is selected, from ${tab}`, () => {
      start({ tab, sessions: [{ name: 'index' }] })

      open({ id: 'B', selected: null })

      expectArrival('B')
    })
  }
})
