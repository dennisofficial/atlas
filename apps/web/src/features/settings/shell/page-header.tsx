'use client'

import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { createPortal } from 'react-dom'

import { PageStatusSlot } from '../status/page-status-scope'

type ActionsHost = {
  node: HTMLElement | null
  setNode: Dispatch<SetStateAction<HTMLElement | null>>
}

const ActionsHostContext = createContext<ActionsHost | null>(null)

export function PageHeaderProvider({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<HTMLElement | null>(null)
  return (
    <ActionsHostContext.Provider value={{ node, setNode }}>{children}</ActionsHostContext.Provider>
  )
}

export function PageHeaderActions({ children }: { children: ReactNode }) {
  const host = useContext(ActionsHostContext)
  if (host?.node == null) return null
  return createPortal(children, host.node)
}

export function SettingsPageHeader({
  title,
  description,
}: {
  title: string
  description: string | null
}) {
  const host = useContext(ActionsHostContext)
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description === null ? null : (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        <div ref={host?.setNode} className="flex shrink-0 flex-wrap items-center gap-2" />
      </div>
      <PageStatusSlot />
    </header>
  )
}
