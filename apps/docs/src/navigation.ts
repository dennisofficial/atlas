type Guide = { slug: string; label?: string }
export type Section<T = Guide> = {
  title: string
  resources?: boolean
  groups: { topic?: string; pages: T[] }[]
}

const cloud: Section[] = [
  {
    title: 'Get started',
    groups: [
      {
        pages: [
          { slug: 'index', label: 'Overview' },
          { slug: 'quickstart', label: 'Quickstart' },
          { slug: 'first-pr', label: 'Your first pull request' },
        ],
      },
    ],
  },
  {
    title: 'Use Atlas',
    groups: [
      {
        topic: 'Projects and repositories',
        pages: [{ slug: 'projects' }, { slug: 'repositories' }, { slug: 'teams' }],
      },
      {
        topic: 'Sessions',
        pages: [
          { slug: 'sessions' },
          { slug: 'messages' },
          { slug: 'files' },
          { slug: 'terminal' },
          { slug: 'changes' },
          { slug: 'rewind' },
          { slug: 'commands' },
        ],
      },
      {
        topic: 'Sandboxes and previews',
        pages: [
          { slug: 'sandboxes' },
          { slug: 'setup-scripts' },
          { slug: 'services' },
          { slug: 'previews' },
          { slug: 'artifacts' },
        ],
      },
      {
        topic: 'Parallel work',
        pages: [
          { slug: 'sub-agents' },
          { slug: 'teammates' },
          { slug: 'custom-agents' },
          { slug: 'worktrees' },
        ],
      },
      {
        topic: 'GitHub and automation',
        pages: [
          { slug: 'github' },
          { slug: 'pull-requests' },
          { slug: 'subscriptions' },
          { slug: 'routines' },
          { slug: 'factory' },
          { slug: 'backlog' },
          { slug: 'notifications' },
        ],
      },
    ],
  },
  {
    title: 'Configure',
    groups: [
      {
        topic: 'Models and providers',
        pages: [{ slug: 'providers' }, { slug: 'models' }, { slug: 'images' }, { slug: 'voice' }],
      },
      {
        topic: 'Access and secrets',
        pages: [
          { slug: 'grants' },
          { slug: 'environment-variables' },
          { slug: 'mounted-files' },
          { slug: 'private-input' },
        ],
      },
      {
        topic: 'Customization',
        pages: [
          { slug: 'configuration' },
          { slug: 'instructions' },
          { slug: 'memory' },
          { slug: 'skills' },
          { slug: 'mcp' },
        ],
      },
      {
        topic: 'Apps and devices',
        pages: [
          { slug: 'clients' },
          { slug: 'web' },
          { slug: 'mac' },
          { slug: 'iphone' },
          { slug: 'terminal-client' },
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
          { slug: 'cookbook', label: 'All recipes' },
          { slug: 'nextjs', label: 'Preview a Next.js app' },
          { slug: 'monorepo', label: 'Run a monorepo' },
          { slug: 'database-access', label: 'Connect a database' },
          { slug: 'connect-tools', label: 'Connect project tools' },
          { slug: 'writing-skills', label: 'Write a skill' },
          { slug: 'parallel-review', label: 'Review in parallel' },
          { slug: 'review-pr', label: 'Review a pull request' },
          { slug: 'daily-check', label: 'Check dependencies' },
          { slug: 'switch-devices', label: 'Continue on iPhone' },
          { slug: 'publish-artifact', label: 'Publish an app' },
        ],
      },
    ],
  },
  {
    title: 'Resources',
    resources: true,
    groups: [
      { pages: [{ slug: 'troubleshooting' }, { slug: 'faq', label: 'FAQ' }, { slug: 'glossary' }] },
    ],
  },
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
          { slug: 'controls' },
          { slug: 'ai-sdk' },
          { slug: 'sandbox' },
        ],
      },
      {
        topic: 'Memory and state',
        pages: [
          { slug: 'storage' },
          { slug: 'durable', label: 'Durable agents' },
          { slug: 'compaction' },
        ],
      },
      {
        topic: 'Transport and secrets',
        pages: [
          { slug: 'ui-stream', label: 'Draw a live run' },
          { slug: 'tool-parts', label: 'Draw tool calls' },
          { slug: 'remote', label: 'Run across processes' },
          { slug: 'redaction', label: 'Redact secrets' },
        ],
      },
      {
        topic: 'Headless components',
        pages: [
          { slug: 'headless', label: 'Overview' },
          { slug: 'tool-view', label: 'The view model' },
          { slug: 'headless-react', label: 'React parts' },
          { slug: 'headless-react-native', label: 'React Native parts' },
          { slug: 'styled-cards', label: 'Styled cards' },
        ],
      },
      {
        pages: [{ slug: 'advanced', label: 'Advanced settings' }, { slug: 'telemetry' }],
      },
    ],
  },
  {
    title: 'Plugins',
    groups: [
      { pages: [{ slug: 'plugins', label: 'Overview' }] },
      {
        topic: 'Built-in plugins',
        pages: [
          { slug: 'coding-agent' },
          { slug: 'instructions' },
          { slug: 'skills' },
          { slug: 'sub-agents' },
          { slug: 'mcp' },
          { slug: 'web' },
          { slug: 'subscriptions' },
        ],
      },
      {
        topic: 'Adapter tutorials',
        pages: [
          { slug: 'subscription-adapter', label: 'Connect an event source' },
          { slug: 'workspace-files', label: 'Read a virtual workspace' },
        ],
      },
    ],
  },
  {
    title: 'Workflow and chat',
    groups: [
      {
        pages: [
          { slug: 'workflow', label: 'Workflow SDK' },
          { slug: 'chat', label: 'Chat SDK' },
          { slug: 'agent-folder', label: 'Agent folder' },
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
      {
        topic: 'Testing',
        pages: [{ slug: 'testing', label: 'Test your agent' }],
      },
      {
        topic: 'API reference',
        pages: [
          { slug: 'reference', label: 'Core' },
          { slug: 'reference-plugins', label: 'Plugins, adapters and UI' },
          { slug: 'reference-tools', label: 'Tools' },
          { slug: 'reference-sandbox', label: 'Sandbox' },
          { slug: 'reference-sandbox-vercel', label: 'Vercel sandbox' },
          { slug: 'reference-sandbox-eve', label: 'eve sandbox' },
          { slug: 'reference-workflow', label: 'Workflow' },
          { slug: 'reference-remote', label: 'Remote' },
          { slug: 'reference-store', label: 'Event store' },
          { slug: 'reference-store-sqlite', label: 'SQLite event store' },
          { slug: 'reference-store-postgres', label: 'Postgres event store' },
          { slug: 'reference-folder', label: 'Agent folder' },
          { slug: 'reference-chat', label: 'Chat' },
          { slug: 'reference-testing', label: 'Testing' },
        ],
      },
    ],
  },
  {
    title: 'Resources',
    resources: true,
    groups: [{ pages: [{ slug: 'troubleshooting' }, { slug: 'analytics' }, { slug: 'limits' }] }],
  },
]

export const navigation = { cloud, sdk }

export function pagesOf<T>(sections: Section<T>[]) {
  return sections.flatMap((section) => section.groups.flatMap((group) => group.pages))
}
