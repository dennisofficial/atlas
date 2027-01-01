import { useState } from 'react'
import { SidebarTrigger } from '@dltech/atlas-ui/components/sidebar'
import type { AppRoutine } from '@/features/routines/routines.fixtures'
import { pageClass } from './factory-page'
import type { Project } from './fixtures/factories'
import { JobDetail } from './job-detail'

function audit(routine: AppRoutine): Project {
  const job = routine.name
  return {
    id: routine.projectId,
    name: 'Atlas',
    questions: [],
    settings: {
      jobs: [
        {
          name: job,
          enabled: true,
          frequency: 'Every day',
          time: '09:00',
          instructions: routine.prompt,
        },
      ],
      limit: 3,
      autoMerge: {},
    },
    shipped: [
      {
        job,
        pr: 4135,
        title: 'Removed two unused CLI dependencies',
        detail: 'Typecheck and build passed without either package.',
        age: '2h ago',
      },
    ],
    tasks: [
      {
        job,
        title: 'Remove the old Markdown parser',
        detail: 'The SDK now uses the shared parser.',
        evidence: 'packages/sdk/package.json:83',
        session: 'Parser cleanup',
        pr: 4137,
      },
      {
        job,
        title: 'Check for unused test helpers',
        detail: 'The web app moved to Bun test fixtures.',
        evidence: 'apps/web/package.json:111',
      },
    ],
    metrics: [
      { job, name: 'Unused direct dependencies', points: [14, 13, 12, 12, 9, 7, 7, 6, 6, 4] },
      { job, name: 'Duplicate packages', points: [20, 18, 18, 16, 15, 15, 15, 13, 13, 12] },
    ],
  }
}

export function RoutinePreview({ routine }: { routine: AppRoutine }) {
  const [project, setProject] = useState(() => audit(routine))
  const job = project.settings.jobs[0]
  return (
    <>
      <header className="flex min-h-12 items-center gap-2 border-b px-4 text-sm">
        <SidebarTrigger className="size-11 md:hidden" />
        Routines · Atlas
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className={pageClass}>
          {job && <JobDetail project={project} job={job} change={setProject} zone="London" />}
        </div>
      </div>
    </>
  )
}
