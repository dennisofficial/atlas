type Guide = { slug: string; label?: string }
export type Section<T = Guide> = {
  title: string
  resources?: boolean
  groups: { topic?: string; pages: T[] }[]
}

const cloud: Section[] = [
  {
    title: 'Get started',
    groups: [{ pages: [{ slug: 'index', label: 'Overview' }, { slug: 'projects' }] }],
  },
  {
    title: 'Use Atlas',
    groups: [
      {
        topic: 'Work in Atlas',
        pages: [
          { slug: 'sessions' },
          { slug: 'models' },
          { slug: 'sandboxes', label: 'Sandboxes and previews' },
        ],
      },
      {
        topic: 'Customization',
        pages: [{ slug: 'configuration' }, { slug: 'skills' }, { slug: 'mcp' }],
      },
      { topic: 'Automation', pages: [{ slug: 'routines' }] },
    ],
  },
  { title: 'Manage', groups: [{ pages: [{ slug: 'teams' }, { slug: 'clients' }] }] },
  { title: 'Resources', resources: true, groups: [{ pages: [{ slug: 'troubleshooting' }] }] },
]

const sdk: Section[] = [
  {
    title: 'Get started',
    groups: [
      {
        pages: [
          { slug: 'index', label: 'Overview' },
          { slug: 'getting-started', label: 'Quickstart' },
        ],
      },
    ],
  },
  {
    title: 'Build agents',
    groups: [
      {
        topic: 'Core components',
        pages: [
          { slug: 'models' },
          { slug: 'tools' },
          { slug: 'conversations' },
          { slug: 'events' },
        ],
      },
      {
        topic: 'Memory and state',
        pages: [{ slug: 'storage' }, { slug: 'durable', label: 'Durable agents' }],
      },
      {
        topic: 'Advanced usage',
        pages: [
          { slug: 'plugins' },
          { slug: 'sub-agents' },
          { slug: 'advanced', label: 'Advanced settings' },
        ],
      },
    ],
  },
  {
    title: 'Learn',
    groups: [
      {
        topic: 'Cookbooks',
        pages: [
          { slug: 'streaming-chat', label: 'Stream a conversation' },
          { slug: 'web-chat', label: 'Build a web chatbot' },
          { slug: 'ticket-triage', label: 'Triage support tickets' },
          { slug: 'order-lookup', label: 'Look up an order' },
          { slug: 'approve-refund', label: 'Approve a refund' },
          { slug: 'background-job', label: 'Run a background job' },
          { slug: 'delegate-review', label: 'Delegate a review' },
          { slug: 'ci-investigator', label: 'Investigate a CI failure' },
        ],
      },
      { pages: [{ slug: 'reference', label: 'API reference' }] },
    ],
  },
  {
    title: 'Resources',
    resources: true,
    groups: [{ pages: [{ slug: 'analytics' }, { slug: 'limits' }] }],
  },
]

export const navigation = { cloud, sdk }

export function pagesOf<T>(sections: Section<T>[]) {
  return sections.flatMap((section) => section.groups.flatMap((group) => group.pages))
}
