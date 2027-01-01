import type { Job } from './factories'

export const templates: Job[] = [
  {
    name: 'Test health',
    instructions: 'Fix flaky tests and slow CI checks.',
    enabled: true,
    frequency: 'Every day',
    time: '07:00',
  },
  {
    name: 'Dependencies',
    instructions: 'Update outdated and vulnerable packages.',
    enabled: true,
    frequency: 'Every day',
    time: '08:00',
  },
  {
    name: 'Simplify',
    instructions: 'Remove dead code and repeated logic.',
    enabled: true,
    frequency: 'Weekdays',
    time: '09:00',
  },
  {
    name: 'Docs',
    instructions: 'Keep guides and examples up to date.',
    enabled: false,
    frequency: 'Mondays',
    time: '09:00',
  },
  {
    name: 'Production errors',
    instructions: 'Investigate new errors in production.',
    enabled: false,
    frequency: 'Every day',
    time: '10:00',
    missing: 'PostHog',
  },
  {
    name: 'Database',
    instructions: 'Find slow queries and missing indexes.',
    enabled: false,
    frequency: 'Every day',
    time: '06:00',
    missing: 'PlanetScale',
  },
  {
    name: 'Speed',
    instructions: 'Find and fix performance regressions.',
    enabled: false,
    frequency: 'Weekdays',
    time: '10:00',
  },
]
