'use client'

import type { TSettingsScopeRef } from '@dltech/atlas-client/settings'
import Link from 'next/link'
import { useState } from 'react'
import { SearchIcon } from 'lucide-react'

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'
import { Kbd } from '@dltech/atlas-ui/components/kbd'
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@dltech/atlas-ui/components/sidebar'

import { SettingsBackLink } from './shell/settings-back-link'
import { ScopeSwitcher } from './shell/scope-switcher'
import type { ShellNavGroup } from './shell/scope-nav'
import { filterNav } from './settings-nav'

export function SettingsNavBody({
  scope,
  navGroups,
  page,
  onNavigate,
}: {
  scope: TSettingsScopeRef
  navGroups: ShellNavGroup[]
  page: string | null
  onNavigate?: () => void
}) {
  const [query, setQuery] = useState('')
  const groups = filterNav({ groups: navGroups, query })
  return (
    <>
      <SidebarHeader>
        <div data-desktop-wordmark="" aria-hidden="true" />
        <ScopeSwitcher scope={scope} onNavigate={onNavigate} />
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search settings"
            placeholder="Search settings…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <InputGroupAddon align="inline-end">
            <Kbd className="hidden md:inline-flex">/</Kbd>
          </InputGroupAddon>
        </InputGroup>
      </SidebarHeader>
      <SidebarContent>
        {groups.map((group, index) => (
          <SidebarGroup key={group.label ?? `group-${index}`}>
            {group.label ? <SidebarGroupLabel>{group.label}</SidebarGroupLabel> : null}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.page}>
                    <SidebarMenuButton
                      size="sm"
                      isActive={item.page === page}
                      onClick={onNavigate}
                      render={<Link href={item.href} />}
                    >
                      <item.icon />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
        {groups.length === 0 ? (
          <p className="px-4 py-2 text-xs text-muted-foreground">No settings match “{query}”.</p>
        ) : null}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SettingsBackLink />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </>
  )
}
