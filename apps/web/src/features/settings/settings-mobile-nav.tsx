'use client'

import type { TSettingsScopeRef } from '@dltech/atlas-client/settings'
import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeftIcon, MenuIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@dltech/atlas-ui/components/sheet'
import { Sidebar } from '@dltech/atlas-ui/components/sidebar'

import { SettingsNavBody } from './settings-nav-body'
import { useReturnPath } from '../shell/return-path'
import type { ShellNavGroup } from './shell/scope-nav'

export function SettingsMobileNav({
  scope,
  navGroups,
  page,
  label,
}: {
  scope: TSettingsScopeRef
  navGroups: ShellNavGroup[]
  page: string | null
  label: string
}) {
  const backHref = useReturnPath()
  const [openOnPage, setOpenOnPage] = useState<string | null | false>(false)
  const open = openOnPage === page
  const handleOpenChange = (next: boolean) => setOpenOnPage(next ? page : false)
  const handleClose = () => setOpenOnPage(false)

  return (
    <div className="flex h-11 shrink-0 items-center gap-1 border-b px-3 md:hidden">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Back to Atlas"
        nativeButton={false}
        render={<Link href={backHref} />}
      >
        <ArrowLeftIcon />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label="Settings menu"
        className="min-w-0 justify-start"
        onClick={() => setOpenOnPage(page)}
      >
        <MenuIcon data-icon="inline-start" />
        <span className="truncate">{label}</span>
      </Button>
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent
          side="left"
          initialFocus={(openType) => openType === 'keyboard'}
          className="gap-0 bg-sidebar p-0"
        >
          <SheetHeader className="px-4 pt-4 pb-2">
            <SheetTitle>Settings</SheetTitle>
          </SheetHeader>
          <Sidebar collapsible="none" className="min-h-0 w-full flex-1 border-r-0 bg-transparent">
            <SettingsNavBody
              scope={scope}
              navGroups={navGroups}
              page={page}
              onNavigate={handleClose}
            />
          </Sidebar>
        </SheetContent>
      </Sheet>
    </div>
  )
}
