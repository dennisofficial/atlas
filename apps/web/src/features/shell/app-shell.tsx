'use client'

import { usePathname } from 'next/navigation'
import { Suspense, type CSSProperties, type ReactNode } from 'react'

import { SidebarInset, SidebarProvider } from '@dltech/atlas-ui/components/sidebar'
import { TooltipProvider } from '@dltech/atlas-ui/components/tooltip'

import { usePresenceReport } from '@/features/sessions/data/use-presence-report'

import {
  activeFactoryProjectIdOf,
  activeNavOf,
  activeRoutineIdOf,
  activeSessionIdOf,
  activeThreadIdOf,
} from './active-route'
import { AppSidebar } from './app-sidebar'
import { AtlasMark } from './atlas-mark'
import { CloseSidebarOnNavigate } from './close-sidebar-on-navigate'
import { RememberReturnPath } from './remember-return-path'
import { EShellBar, shellBarOf } from './shell-bar'
import { ShellMobileBar } from './shell-mobile-bar'

const SIDEBAR_STYLE = { '--sidebar-width': '18rem' } as CSSProperties

export function EmptyHome() {
  return (
    <div className="flex flex-1 items-center justify-center">
      <AtlasMark data-desktop-drag="" className="size-64 text-foreground opacity-5" />
    </div>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  usePresenceReport({ sessionId: activeSessionIdOf(pathname) })
  return (
    <TooltipProvider>
      <SidebarProvider className="h-svh min-h-0" style={SIDEBAR_STYLE}>
        <CloseSidebarOnNavigate />
        <Suspense fallback={null}>
          <RememberReturnPath />
        </Suspense>
        <AppSidebar
          activeThreadId={activeThreadIdOf(pathname)}
          activeSessionId={activeSessionIdOf(pathname)}
          activeRoutineId={activeRoutineIdOf(pathname)}
          activeFactoryProjectId={activeFactoryProjectIdOf(pathname)}
          activeNav={activeNavOf(pathname)}
        />
        <SidebarInset className="h-full min-h-0 overflow-hidden md:h-auto">
          {shellBarOf(pathname) === EShellBar.Global ? <ShellMobileBar /> : null}
          {children}
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}
