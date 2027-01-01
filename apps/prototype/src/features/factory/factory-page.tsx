'use client'

import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { cn } from '@dltech/atlas-ui/lib/utils'
import { Backlog } from './backlog'
import { Decisions } from './decisions'
import { useFactories } from './demo'
import type { Project } from './fixtures/factories'
import { JobDetail } from './job-detail'
import { Header, Overview } from './navigation'
import { Panel } from './panel'
import { Jobs, Shipped } from './results'
import { Runs, Status } from './runs'
import { Setup } from './setup'

export const pageClass =
  'mx-auto flex w-full max-w-[800px] flex-col gap-7 px-4 py-6 text-sm sm:gap-8 sm:px-6 sm:py-9 max-md:[&_button]:min-h-11 max-md:[&_select]:min-h-11 max-md:[&_input]:min-h-11 motion-reduce:[&_*]:transition-none motion-reduce:[&_button]:active:translate-y-0'

function Daily({ project, history }: { project: Project; history: () => void }) {
  const { href, change } = useFactories()
  const question = useSearchParams().get('question')
  const showStatus =
    project.failed ||
    project.fresh ||
    project.working ||
    (!project.questions.length && !project.shipped.length)
  return (
    <>
      <Decisions
        project={project}
        change={change}
        questions={project.questions}
        initial={project.questions[Number(question)]}
      />
      {showStatus && <Status project={project} change={change} onRuns={history} />}
      <Shipped items={project.shipped} />
      <Jobs project={project} href={href(project.id)} />
      <Backlog project={project} change={change} />
    </>
  )
}

function View() {
  const { current, href, change, controls } = useFactories()
  const router = useRouter()
  const search = useSearchParams()
  const routeJob = useParams<{ routineId?: string }>().routineId
  const jobName =
    search.get('job') ?? (routeJob === undefined ? null : decodeURIComponent(routeJob))
  const job = current?.settings.jobs.find((item) => item.name === jobName)
  const [runs, setRuns] = useState(false)
  const pathname = usePathname()
  const [edit, setEdit] = useState(() => pathname?.endsWith('/settings') === true)
  const handleHistory = () => setRuns(true)
  const handleCancel = () => (current?.off ? router.push(href()) : setEdit(false))
  return (
    <>
      <Header
        nested={!!job || edit}
        editing={edit}
        onRuns={handleHistory}
        onSettings={() => setEdit(true)}
      />
      <div key={String(edit)} className="min-h-0 flex-1 overflow-y-auto">
        <div className={cn(pageClass, controls && 'pb-24 sm:pb-20')}>
          {!current ? (
            <Overview />
          ) : current.off || edit ? (
            <Setup
              project={current}
              cancel={handleCancel}
              save={(settings) => {
                change({ ...current, settings, off: false, fresh: current.fresh || current.off })
                setEdit(false)
              }}
            />
          ) : job ? (
            <JobDetail project={current} job={job} change={change} />
          ) : (
            <Daily project={current} history={handleHistory} />
          )}
        </div>
      </div>
      {current && runs && (
        <Panel title="Run history" close={() => setRuns(false)}>
          <Runs project={current} />
        </Panel>
      )}
    </>
  )
}

export function FactoryPage() {
  const pathname = usePathname()
  return <View key={`${pathname}?${useSearchParams().toString()}`} />
}
