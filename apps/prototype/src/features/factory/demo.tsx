'use client'

import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { Button } from '@dltech/atlas-ui/components/button'
import { usePrototype } from '@/proto/use-prototype'
import { days, EDay, examples, type Project, sample } from './fixtures/factories'

const variants = Object.values(EDay)

interface Demo {
  projects: Project[]
  current: Project | undefined
  change: (next: Project) => void
  href: (id?: string) => string
  controls: boolean
}

const DemoContext = createContext<Demo | null>(null)

export function useFactories() {
  const demo = useContext(DemoContext)
  if (!demo) throw new Error('Factory demo not mounted')
  return demo
}

function Switcher({ day }: { day: EDay }) {
  const router = useRouter()
  const handleChange = (step: number) => {
    const variant = variants[(variants.indexOf(day) + step + variants.length) % variants.length]
    router.replace(`/factory?variant=${variant}`)
  }
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input,textarea,select,[contenteditable],[role=dialog]')
      )
        return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === 'ArrowLeft') handleChange(-1)
      if (event.key === 'ArrowRight') handleChange(1)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  })
  const search = useSearchParams()
  return (
    <div className="relative mx-auto flex w-fit items-center gap-1 rounded-full border bg-popover p-1 text-xs shadow-xl max-md:[&_button]:size-11">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Previous example"
        onClick={() => handleChange(-1)}
      >
        <ChevronLeft />
      </Button>
      <span className="text-foreground/70">Demo</span> · {days[day]}
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Next example"
        onClick={() => handleChange(1)}
      >
        <ChevronRight />
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Hide demo controls"
        onClick={() => {
          const params = new URLSearchParams(search)
          params.set('clean', '1')
          router.replace(`/factory?${params}`)
        }}
      >
        <X />
      </Button>
    </div>
  )
}

function State({ children, day, clean }: { children: ReactNode; day: EDay; clean: boolean }) {
  const [projects, setProjects] = useState(() => examples(day))
  const [embedded, setEmbedded] = useState(false)
  useEffect(() => setEmbedded(window.self !== window.top), [])
  const routeProject = useParams<{ projectId?: string }>().projectId
  const projectId =
    useSearchParams().get('project') ?? routeProject ?? (day === EDay.Overview ? '' : sample)
  const current = projects.find((project) => project.id === projectId)
  const change = (next: Project) =>
    setProjects((all) => all.map((p) => (next.id === p.id ? next : p)))
  const href = (id?: string) => {
    const params = new URLSearchParams()
    if (day !== EDay.Overview) params.set('variant', day)
    if (id || day !== EDay.Overview) params.set('project', id ?? 'all')
    if (clean) params.set('clean', '1')
    return params.size ? `/factory?${params}` : '/factory'
  }
  const controls = !clean && !embedded && process.env.NODE_ENV !== 'production'
  return (
    <DemoContext.Provider value={{ projects, current, change, href, controls }}>
      {children}
      {controls && (
        <div className="absolute inset-x-0 bottom-3 md:bottom-28 md:end-auto md:w-72">
          <Switcher day={day} />
        </div>
      )}
    </DemoContext.Provider>
  )
}

export function FactoryProvider({ children }: { children: ReactNode }) {
  const { variant, clean } = usePrototype({
    variant: {
      type: 'select',
      options: variants,
      default: EDay.Overview,
      label: 'Factory example',
    },
    clean: { type: 'boolean', default: false, label: 'Hide demo controls' },
  })
  const day = variants.find((entry) => entry === variant) ?? EDay.Overview
  return (
    <State key={day} day={day} clean={clean}>
      {children}
    </State>
  )
}
