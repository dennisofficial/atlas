import {
  ChevronRight,
  CircleCheck,
  Factory,
  FolderGit2,
  History,
  MessageCircleQuestion,
  Search,
  Settings2,
  X,
} from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'
import { SidebarTrigger, useSidebar } from '@dltech/atlas-ui/components/sidebar'
import { cn } from '@dltech/atlas-ui/lib/utils'
import { useFactories } from './demo'
import type { Project } from './fixtures/factories'

export const soft = 'text-foreground/70'
export const clickable =
  'rounded-md outline-hidden hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring'
export const row = `${clickable} flex w-full items-center gap-3 text-start`

export function FactorySidebar() {
  const { projects, current, href } = useFactories()
  const { setOpenMobile } = useSidebar()
  const [filter, setFilter] = useState('')
  const filtered = projects.filter((p) =>
    p.name.toLowerCase().includes(filter.trim().toLowerCase()),
  )
  const handleClick = () => setOpenMobile(false)
  return (
    <div className="flex flex-col gap-3 p-2 text-sm">
      <InputGroup className="h-7 max-md:h-11">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          value={filter}
          placeholder="Search projects"
          aria-label="Search projects"
          onChange={(event) => setFilter(event.currentTarget.value)}
        />
        {filter && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton aria-label="Clear search" onClick={() => setFilter('')}>
              <X />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      <Link
        onClick={handleClick}
        className={cn(
          row,
          'min-h-8 px-2 font-medium max-md:min-h-11',
          !current && 'bg-sidebar-accent',
        )}
        href={href()}
        aria-current={!current ? 'page' : undefined}
      >
        <Factory className="size-4" />
        All factories
      </Link>
      <section className="flex flex-col gap-0.5">
        <h2 className="px-2 py-1 text-xs text-muted-foreground">Projects</h2>
        {filtered.map((p) => {
          const count = p.questions.filter((q) => !q.answer).length
          return (
            <Link
              key={p.id}
              onClick={handleClick}
              href={href(p.id)}
              className={cn(
                row,
                'min-h-8 px-2 max-md:min-h-11',
                p.id === current?.id && 'bg-sidebar-accent',
              )}
              aria-current={p.id === current?.id ? 'page' : undefined}
            >
              <FolderGit2 className="size-4 text-muted-foreground" />
              <span className="flex-1">{p.name}</span>
              {count > 0 && (
                <span className="flex items-center gap-1.5 text-xs text-warning">
                  <MessageCircleQuestion className="size-3.5" />
                  <span className="sr-only">Waiting for you:</span>
                  {count}
                </span>
              )}
              {p.off && <span className="text-xs text-foreground/60">Off</span>}
              {p.failed && <span className="text-xs text-warning">Failed</span>}
            </Link>
          )
        })}
        {!filtered.length && (
          <div className="flex flex-col items-start gap-1 p-2">
            <Search className="size-4" />
            <p className="wrap-anywhere">No projects match “{filter}”.</p>
            <Button size="sm" variant="outline" onClick={() => setFilter('')}>
              Clear search
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}

export function Header({
  onRuns,
  onSettings,
  nested,
  editing,
}: {
  onRuns: () => void
  onSettings: () => void
  nested: boolean
  editing: boolean
}) {
  const { current, href } = useFactories()
  return (
    <header className="flex min-h-12 shrink-0 items-center justify-between gap-1 border-b px-4 max-md:px-2">
      <div className="flex items-center gap-1 text-sm sm:gap-2">
        <SidebarTrigger className="size-11 md:hidden" />
        {current ? (
          <>
            <Link
              href={href()}
              className={cn(
                clickable,
                'flex min-h-11 items-center text-foreground/70 hover:text-foreground',
              )}
            >
              Factory
            </Link>
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
            {nested ? (
              <Link href={href(current.id)} className="flex min-h-11 items-center hover:underline">
                {current.name}
              </Link>
            ) : (
              <h1 className="font-medium">{current.name}</h1>
            )}
            {nested && (
              <>
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                <span>{editing ? 'Settings' : 'Job'}</span>
              </>
            )}
          </>
        ) : (
          <h1 className="font-medium">Factory</h1>
        )}
      </div>
      {current && !current.off && !nested && (
        <div className="flex items-center gap-1 sm:gap-2">
          <Button
            size="sm"
            variant="ghost"
            aria-label="Run history"
            className="max-md:size-11"
            onClick={onRuns}
          >
            <History data-icon="inline-start" />
            <span className="hidden md:inline">Runs</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            aria-label="Factory settings"
            className="max-md:size-11"
            onClick={onSettings}
          >
            <Settings2 data-icon="inline-start" />
            <span className="hidden md:inline">Settings</span>
          </Button>
        </div>
      )}
    </header>
  )
}

export function nextRun({ settings }: Project) {
  const scheduled = settings.jobs.filter((job) => job.enabled)
  const first = scheduled.sort(
    (a, b) =>
      Number(b.frequency === 'Every day') - Number(a.frequency === 'Every day') ||
      a.time.localeCompare(b.time),
  )[0]
  if (!first) return 'Paused'
  return first.frequency === 'Every day' ? `Tomorrow at ${first.time}` : `Monday at ${first.time}`
}

function summary(project: Project) {
  if (project.off) return 'Choose jobs and a schedule'
  if (project.working) return `${project.working} is running`
  if (project.failed) return 'Last run failed'
  const shipped = project.shipped.length
  const open = project.tasks.filter((task) => task.pr && !task.dropped).length
  if (shipped || open)
    return [shipped && `${shipped} shipped`, open && `${open} in review`]
      .filter(Boolean)
      .join(' · ')
  if (project.fresh) return 'First run scheduled'
  return 'No changes needed'
}

export function Overview() {
  const { href, projects } = useFactories()
  const waiting = projects.flatMap((project) =>
    project.questions.filter((q) => !q.answer).map((question) => ({ project, question })),
  )
  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-lg font-medium tracking-tight">
          {waiting.length > 0 ? (
            <>
              <MessageCircleQuestion className="size-5 text-warning" />
              Waiting for you · {waiting.length}
            </>
          ) : (
            <>
              <CircleCheck className="size-5 text-success" />
              No decisions waiting
            </>
          )}
        </h2>
        {!!waiting.length && (
          <ul className="divide-y overflow-hidden rounded-xl border">
            {waiting.map(({ project, question }) => (
              <li key={question.title}>
                <Link
                  href={`${href(project.id)}&question=${project.questions.indexOf(question)}`}
                  className={cn(row, 'px-4 py-3.5')}
                >
                  <span className="flex flex-1 flex-col gap-1">
                    <span className="text-xs text-foreground/70">
                      {project.name} · {question.job}
                    </span>
                    <span className="font-medium">{question.title}</span>
                  </span>
                  <ChevronRight className="size-4 text-foreground/70" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-medium tracking-tight">All projects</h2>
        <ul className="divide-y divide-border/80">
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={href(p.id)} className={cn(row, 'min-h-16 py-3')}>
                <FolderGit2 className="size-4 shrink-0 text-foreground/70" />
                <span className="flex flex-1 flex-col gap-0.5">
                  <span className="font-medium">{p.name}</span>
                  <span className="text-[13px] text-foreground/70">{summary(p)}</span>
                </span>
                <span className={cn('text-end text-[13px]', !p.off && soft)}>
                  {p.off ? (
                    'Set up'
                  ) : (
                    <>
                      <span className="hidden sm:inline">Next run · </span>
                      {nextRun(p)}
                    </>
                  )}
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
