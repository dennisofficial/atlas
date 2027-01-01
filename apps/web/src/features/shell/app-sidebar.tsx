import { useCallback, useState } from 'react'

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarMenu,
  SidebarMenuItem,
  SidebarRail,
} from '@dltech/atlas-ui/components/sidebar'

import { UpdateCard } from '@/features/desktop/update-card'
import { FactorySidebarList } from '@/features/factory/factory-sidebar-list'
import { RoutineSidebarList } from '@/features/routines/routine-sidebar-list'
import { initialsOf } from '@/features/settings/session/initials'
import { useSessionUser } from '@/features/settings/session/use-session-identity'
import { EQueryState } from '@/lib/use-cloud-query'

import { AccountMenu } from './account-menu'
import { SearchPalette } from './search-palette'
import { ShellBottomNav } from './shell-bottom-nav'
import { ShellSidebarContent } from './shell-sidebar-content'
import { DesktopWordmark, ShellTopBar } from './shell-top-bar'
import { SidebarVersion } from './sidebar-version'
import { EAppNav } from './shell-types'
import { useOpenSearchRequests } from './search-events'
import { useSearchHotkey } from './use-search-hotkey'
import { useShellEntries } from './use-shell-entries'

export interface AppSidebarProps {
  activeThreadId: string | null
  activeSessionId?: string | null
  activeRoutineId?: string | null
  activeFactoryProjectId?: string | null
  activeNav: EAppNav
}

export function AppSidebar({
  activeThreadId,
  activeSessionId = null,
  activeRoutineId = null,
  activeFactoryProjectId = null,
  activeNav,
}: AppSidebarProps) {
  const query = useShellEntries()
  const { user } = useSessionUser()
  const [searchOpen, setSearchOpen] = useState(false)
  const initials = user === null ? '?' : initialsOf(user.name)

  const handleToggleSearch = useCallback(() => setSearchOpen((open) => !open), [])
  const handleOpenSearch = useCallback(() => setSearchOpen(true), [])
  useSearchHotkey(handleToggleSearch)
  useOpenSearchRequests(handleOpenSearch)

  return (
    <>
      <Sidebar collapsible="icon" variant="inset">
        {activeNav === EAppNav.Factory ? (
          <DesktopWordmark />
        ) : (
          <ShellTopBar nav={activeNav} onSearch={handleOpenSearch} />
        )}
        <SidebarContent className="overflow-x-hidden group-data-[collapsible=icon]:hidden">
          {activeNav === EAppNav.Factory ? (
            <FactorySidebarList activeProjectId={activeFactoryProjectId} />
          ) : activeNav === EAppNav.Routines ? (
            <RoutineSidebarList activeRoutineId={activeRoutineId} />
          ) : (
            <ShellSidebarContent query={query} activeThreadId={activeThreadId ?? activeSessionId} />
          )}
        </SidebarContent>
        <SidebarFooter variant="bordered" className="group-data-[collapsible=icon]:mt-auto">
          <div className="group-data-[collapsible=icon]:hidden empty:hidden">
            <UpdateCard />
          </div>
          <ShellBottomNav activeNav={activeNav} />
          <SidebarMenu>
            <SidebarMenuItem>
              <AccountMenu user={user} initials={initials} />
            </SidebarMenuItem>
          </SidebarMenu>
          <SidebarVersion />
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SearchPalette
        open={searchOpen}
        onOpenChange={setSearchOpen}
        entries={query.state === EQueryState.Ready ? query.data.entries : []}
      />
    </>
  )
}
