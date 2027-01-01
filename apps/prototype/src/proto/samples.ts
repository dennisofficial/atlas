export interface ProtoSample {
  label: string
  path: string
}

export const PROTO_SAMPLES: Record<string, ProtoSample[]> = {
  '/artifacts/[subdomain]': [
    { label: 'Ready', path: '/artifacts/atlas-landing' },
    { label: 'Building', path: '/artifacts/launch-deck' },
    { label: 'Failed', path: '/artifacts/pricing-table' },
  ],
  '/threads/[threadId]': [
    { label: 'Session', path: '/threads/thr-ui-rebase' },
    { label: 'Other thread', path: '/threads/thr-snapshots' },
    { label: 'Teammate', path: '/threads/tm-gutter-tokens' },
  ],
  '/sessions/[sessionId]': [{ label: 'v2 session', path: '/sessions/thr-ui-rebase' }],
  '/routines/[routineId]': [
    { label: 'Running', path: '/routines/rte-dead-code' },
    { label: 'Skipped', path: '/routines/rte-dep-audit' },
    { label: 'Paused', path: '/routines/rte-inbox-triage' },
  ],
  '/factory/[projectId]': [
    { label: 'Harbor Hosting', path: '/factory/harbor' },
    { label: 'Decisions', path: '/factory/harbor?variant=decisions' },
  ],
  '/factory/[projectId]/settings': [{ label: 'Harbor Hosting', path: '/factory/harbor/settings' }],
  '/factory/[projectId]/jobs/[routineId]': [
    { label: 'Dependencies', path: '/factory/harbor/jobs/Dependencies' },
  ],
  '/projects/[projectId]/archived': [{ label: 'atlas', path: '/projects/atlas/archived' }],
  '/projects/[projectId]/backlog': [{ label: 'atlas', path: '/projects/atlas/backlog' }],
  '/projects/[projectId]/settings/overview': [
    { label: 'atlas', path: '/projects/atlas/settings/overview' },
    { label: 'rs-crm', path: '/projects/rs-crm/settings/overview' },
  ],
  '/projects/[projectId]/settings/instructions': [
    { label: 'atlas', path: '/projects/atlas/settings/instructions' },
  ],
  '/projects/[projectId]/settings/sandbox': [
    { label: 'atlas', path: '/projects/atlas/settings/sandbox' },
    { label: 'rs-crm', path: '/projects/rs-crm/settings/sandbox' },
  ],
  '/projects/[projectId]/settings/secrets': [
    { label: 'atlas', path: '/projects/atlas/settings/secrets' },
    { label: 'rs-crm', path: '/projects/rs-crm/settings/secrets' },
  ],
  '/projects/[projectId]/settings/files': [
    { label: 'atlas', path: '/projects/atlas/settings/files' },
    { label: 'rs-crm', path: '/projects/rs-crm/settings/files' },
  ],
  '/projects/[projectId]/settings/access': [
    { label: 'atlas', path: '/projects/atlas/settings/access' },
    { label: 'rs-crm', path: '/projects/rs-crm/settings/access' },
  ],
  '/projects/[projectId]/settings/mcp': [
    { label: 'atlas', path: '/projects/atlas/settings/mcp' },
    { label: 'rs-crm', path: '/projects/rs-crm/settings/mcp' },
  ],
  '/projects/[projectId]/settings/pull-requests': [
    { label: 'atlas', path: '/projects/atlas/settings/pull-requests' },
    { label: 'rs-crm', path: '/projects/rs-crm/settings/pull-requests' },
  ],
  '/groups/[groupId]/settings': [
    { label: 'Comp AI', path: '/groups/comp-ai/settings' },
    { label: 'Client work', path: '/groups/client-work/settings' },
  ],
  '/groups/[groupId]/settings/overview': [
    { label: 'Comp AI', path: '/groups/comp-ai/settings/overview' },
    { label: 'Client work', path: '/groups/client-work/settings/overview' },
  ],
  '/groups/[groupId]/settings/sandbox': [
    { label: 'Comp AI', path: '/groups/comp-ai/settings/sandbox' },
  ],
  '/groups/[groupId]/settings/access': [
    { label: 'Comp AI', path: '/groups/comp-ai/settings/access' },
  ],
  '/groups/[groupId]/settings/skills': [
    { label: 'Comp AI', path: '/groups/comp-ai/settings/skills' },
  ],
  '/groups/[groupId]/settings/skills/[skillId]': [
    { label: 'Comp AI', path: '/groups/comp-ai/settings/skills/code-review' },
  ],
  '/groups/[groupId]/settings/mcp': [{ label: 'Comp AI', path: '/groups/comp-ai/settings/mcp' }],
  '/groups/[groupId]/settings/instructions': [
    { label: 'Comp AI', path: '/groups/comp-ai/settings/instructions' },
  ],
  '/settings/skills/[skillId]': [
    { label: 'code-review', path: '/settings/skills/code-review' },
    { label: 'commit', path: '/settings/skills/commit' },
  ],
  '/projects/[projectId]/settings/skills': [
    { label: 'atlas', path: '/projects/atlas/settings/skills' },
    { label: 'rs-crm', path: '/projects/rs-crm/settings/skills' },
  ],
  '/projects/[projectId]/settings/skills/[skillId]': [
    { label: 'atlas', path: '/projects/atlas/settings/skills/code-review' },
    { label: 'rs-crm', path: '/projects/rs-crm/settings/skills/commit' },
  ],
}
