import { templates } from './templates'

export enum EDay {
  Overview = 'all',
  First = 'first',
  Normal = 'normal',
  Quiet = 'quiet',
  Decisions = 'decisions',
  Failed = 'failed',
}

export const days: Record<EDay, string> = {
  [EDay.Overview]: 'All projects',
  [EDay.First]: 'First visit',
  [EDay.Normal]: 'Normal day',
  [EDay.Quiet]: 'Quiet day',
  [EDay.Decisions]: 'Three decisions',
  [EDay.Failed]: 'Failed run',
}

export interface Question {
  job: string
  title: string
  context: string
  reason: string
  suggested: string
  alternative: string
  task: string
  answer?: string
}

export interface Task {
  title: string
  job: string
  detail: string
  evidence?: string
  session?: string
  pr?: number
  dropped?: string
  history?: string[]
}

export interface Metric {
  job: string
  name: string
  points: number[]
  unit?: string
}

export interface Job {
  name: string
  enabled: boolean
  frequency: string
  time: string
  instructions: string
  missing?: string
  custom?: boolean
}

export interface Settings {
  jobs: Job[]
  autoMerge: Record<string, boolean>
  limit: number
}

export interface Project {
  id: string
  name: string
  settings: Settings
  off?: boolean
  fresh?: boolean
  failed?: boolean
  retry?: boolean
  working?: string
  questions: Question[]
  tasks: Task[]
  shipped: { job: string; title: string; pr: number; detail: string; age: string }[]
  metrics: Metric[]
}

const questions: Question[] = [
  {
    job: 'Simplify',
    title: 'Two pages round prices differently. Which one is right?',
    context: 'For the same renewal, checkout shows $19.99 but the invoice shows $20.00.',
    reason: 'Use checkout. It matches the amount customers actually pay.',
    suggested: 'Use checkout · $19.99',
    alternative: 'Use invoice · $20.00',
    task: 'Make renewal prices consistent',
  },
  {
    job: 'Test health',
    title: 'Should we still test the old hosting panel?',
    context: 'The panel is read-only, but 16 customers still use it to download backups.',
    reason: 'Keep the download test until those customers move.',
    suggested: 'Keep the download test',
    alternative: 'Remove all tests',
    task: 'Retire old hosting panel tests',
  },
  {
    job: 'Dependencies',
    title: 'Can we stop supporting Node 18?',
    context: 'The billing SDK is the last dependency that requires a separate build for Node 18.',
    reason: 'Drop Node 18. Every production service already runs Node 22.',
    suggested: 'Drop Node 18',
    alternative: 'Keep both builds',
    task: 'Update the billing SDK',
  },
]

function settings(...repos: string[]): Settings {
  return {
    jobs: templates,
    autoMerge: Object.fromEntries(repos.map((repo) => [repo, true])),
    limit: 3,
  }
}

const tasks: Task[] = [
  {
    title: 'Remove duplicate renewal emails',
    job: 'Simplify',
    detail: 'The invoice webhook and the renewal worker both send the same confirmation email.',
    evidence: 'billing/renewal.ts:84 · webhooks/invoice.ts:41',
    session: 'Renewal cleanup',
    pr: 248,
  },
  {
    title: 'Fix the intermittent server restore test',
    job: 'Test health',
    detail:
      'The restore test reads the server status before the worker has finished. It failed on 4 of the last 20 PRs.',
    evidence: 'tests/servers/restore.spec.ts:92',
    session: 'Restore tests',
  },
  {
    title: 'Update the backup client to v4',
    job: 'Dependencies',
    detail: 'The old client pins a version of the HTTP library with three high-severity findings.',
    evidence: 'worker/package.json:28',
  },
  {
    title: 'Share coupon validation between cart and checkout',
    job: 'Simplify',
    detail: 'The two validators disagree about coupons that expire at midnight.',
    evidence: 'cart/coupon.ts:32 · checkout/apply.ts:57',
  },
  {
    title: 'Test expired password reset links',
    job: 'Test health',
    detail: 'The test suite only covers valid reset links.',
    evidence: 'tests/users/reset.spec.ts:16',
  },
]

const metrics: Metric[] = [
  {
    job: 'Dependencies',
    name: 'High-severity dependency findings',
    points: [48, 45, 45, 42, 40, 41, 37, 35, 35, 29],
  },
  {
    job: 'Test health',
    name: 'CI time on a PR',
    unit: 'min',
    points: [9.2, 8.1, 8.5, 7.5, 7.8, 7.6, 7.2, 7.5, 7.1, 6.7],
  },
  {
    job: 'Simplify',
    name: 'Duplicate code blocks',
    points: [23, 19, 18, 18, 17, 13, 13, 10, 9, 8],
  },
  {
    job: 'Dependencies',
    name: 'Outdated direct dependencies',
    points: [40, 39, 34, 32, 32, 28, 22, 21, 21, 19],
  },
  { job: 'Test health', name: 'Intermittent tests', points: [12, 10, 9, 7, 6, 7, 5, 4, 4, 4] },
]

const shipped = [
  {
    job: 'Dependencies',
    title: 'Updated the payment SDK to clear 6 dependency findings',
    pr: 247,
    detail: 'Updated the SDK and verified checkout and refund flows.',
    age: '2h ago',
  },
  {
    job: 'Test health',
    title: 'Cached browser downloads in CI',
    pr: 246,
    detail: 'Playwright now reuses its browser binaries across builds of the same version.',
    age: '3h ago',
  },
]

export const sample = 'harbor'

export function examples(day: string): Project[] {
  const off = day === EDay.First
  const quiet = day === EDay.Quiet
  const failed = day === EDay.Failed
  const count = off || quiet || failed ? 0 : day === EDay.Decisions ? 3 : 1
  const config = settings('acme/harbor')
  return [
    {
      id: sample,
      name: 'Harbor Hosting',
      off,
      failed,
      settings: off ? { ...config, autoMerge: { 'acme/harbor': false } } : config,
      questions: questions.slice(0, count),
      tasks:
        off || quiet
          ? []
          : failed
            ? tasks.slice(1).map((item) => ({ ...item, session: undefined }))
            : tasks,
      shipped: off || quiet || failed ? [] : shipped,
      metrics: off ? [] : metrics,
    },
    {
      id: 'atlas',
      name: 'Atlas',
      settings: settings('dennisofficial/atlas'),
      questions: [
        {
          job: 'Simplify',
          title: 'Should the CLI keep its old sign-in command?',
          context:
            'The docs use “atlas login”, but “atlas auth” still works in older setup scripts.',
          reason: 'Keep the alias for one release so scripts have time to migrate.',
          suggested: 'Keep for one release',
          alternative: 'Remove now',
          task: 'Consolidate CLI sign-in commands',
        },
      ],
      tasks: [
        {
          title: 'Simplify session resume handling',
          job: 'Simplify',
          detail: 'Two paths rebuild the same session state.',
          session: 'Session cleanup',
          pr: 4138,
        },
      ],
      shipped: [
        {
          job: 'Test health',
          title: 'Fixed a flaky sidebar test',
          detail: 'Switched to deterministic timestamps.',
          age: '5h ago',
          pr: 4131,
        },
      ],
      metrics: [{ job: 'Test health', name: 'Intermittent tests', points: [7, 5, 5, 4, 4, 3] }],
    },
    {
      id: 'meridian',
      name: 'Meridian Labs',
      settings: {
        ...settings('meridian/instruments'),
        jobs: templates.map((job) => ({
          ...job,
          enabled: job.name === 'Dependencies',
          frequency: 'Weekdays',
        })),
      },
      questions: [],
      tasks: [],
      shipped: [],
      metrics: [
        {
          job: 'Dependencies',
          name: 'High-severity dependency findings',
          points: [10, 9, 6, 6, 6, 6],
        },
      ],
    },
    {
      id: 'northwind',
      name: 'Northwind',
      off: true,
      settings: {
        ...settings(),
        autoMerge: { 'northwind/app': false, 'northwind/api': false },
      },
      questions: [],
      tasks: [],
      shipped: [],
      metrics: [],
    },
  ]
}
