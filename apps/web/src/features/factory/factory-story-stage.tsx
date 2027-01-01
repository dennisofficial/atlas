import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, useEffect, useState } from 'react'

import '@/app/desktop.css'
import { AppShell } from '@/features/shell/app-shell'

import { FACTORY_VISIT_KEY } from './data/factory-since'
import { storyAgo } from './factory-story-jobs'

export type StoryReplies = Partial<Record<string, (input: StoryInput) => unknown>>

export type StoryInput = { routineId?: string; projectId?: string; states?: string[] }

const DEFAULTS: StoryReplies = {
  'factory.list': () => ({ projects: [], decisions: [], decisionsTotal: 0 }),
  'sessions.list': () => ({ sessions: [] }),
  'settings.list': () => ({ settings: [] }),
  'backlog.list': () => ({ items: [], total: 0 }),
  'routines.list': () => ({ routines: [] }),
  'routines.runs': () => ({ runs: [] }),
  'projects.list': () => [],
  'models.list': () => ({ providers: [] }),
  'accounts.list': () => [],
  'account.me': () => ({ active: true, userId: 'story-user' }),
}

const never = (): Promise<Response> => new Promise<Response>(() => {})

const inputOf = (url: URL): StoryInput => {
  const raw = url.searchParams.get('input')
  return raw === null ? {} : (JSON.parse(raw) as StoryInput)
}

const fakeFetchOf = (args: { replies: StoryReplies; live: typeof fetch }): typeof fetch => {
  const answer = async (
    input: Parameters<typeof fetch>[0],
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input, window.location.origin)
    if (url.pathname.endsWith('/api/auth/get-session')) {
      return Response.json({ user: { name: 'Jordan Reyes', email: 'jordan@example.com' } })
    }
    const procedure = /trpc\/([\w.]+)/.exec(url.pathname)?.[1]
    if (procedure === undefined) {
      return /\/(v1|api)\//.test(url.pathname) ? never() : args.live(input, init)
    }
    const reply = args.replies[procedure] ?? DEFAULTS[procedure]
    const data = await (reply === undefined ? {} : reply(inputOf(url)))
    return data instanceof Response ? data : Response.json({ result: { data } })
  }
  return Object.assign(answer, { preconnect: args.live.preconnect })
}

export function FactoryStage({
  replies,
  children,
}: {
  replies: StoryReplies
  children: ReactNode
}) {
  const [stage] = useState(() => {
    const live = window.fetch.bind(window)
    window.fetch = fakeFetchOf({ replies, live })
    window.localStorage.setItem(
      FACTORY_VISIT_KEY,
      JSON.stringify({ since: storyAgo(24 * 60 * 60 * 1000), seenAt: storyAgo(0) }),
    )
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return { live, client }
  })
  useEffect(
    () => () => {
      window.fetch = stage.live
    },
    [stage],
  )
  return (
    <QueryClientProvider client={stage.client}>
      <AppShell>{children}</AppShell>
    </QueryClientProvider>
  )
}
