'use client'

import { ESettingsScopeKind, type TSettingsScopeRef } from '@dltech/atlas-client/settings'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

import { Sidebar, SidebarProvider } from '@dltech/atlas-ui/components/sidebar'

import { SettingsMobileNav } from './settings-mobile-nav'
import { SettingsNavBody } from './settings-nav-body'
import { SettingsBreadcrumb } from './shell/settings-breadcrumb'
import { activePageOf, navGroupsOf } from './shell/scope-nav'
import { pageStatusOf } from './shell/scope-status'
import { PageStatusScope, PageStatusSlot } from './status/page-status-scope'

const FULL_BLEED_PATH = /\/settings\/skills\/[^/]+$/

function SettingsContent({
  scope,
  page,
  title,
  bare,
  children,
}: {
  scope: TSettingsScopeRef
  page: string | null
  title: string
  bare: boolean
  children: ReactNode
}) {
  const status = page === null ? undefined : pageStatusOf({ scope, page })
  if (bare || page === null || status === undefined) return <>{children}</>
  return (
    <PageStatusScope pageKey={`${scope.kind}:${page}`} {...status}>
      {scope.kind === ESettingsScopeKind.Personal ? null : (
        <>
          <h1 className="text-lg font-semibold">{title}</h1>
          <PageStatusSlot />
        </>
      )}
      {children}
    </PageStatusScope>
  )
}

export function SettingsShell({
  scope,
  bare = false,
  children,
}: {
  scope: TSettingsScopeRef
  bare?: boolean
  children: ReactNode
}) {
  const pathname = usePathname()
  const navGroups = navGroupsOf(scope)
  const active = activePageOf({ groups: navGroups, pathname })
  const fullBleed = FULL_BLEED_PATH.test(pathname)
  const stacked = scope.kind !== ESettingsScopeKind.Personal
  return (
    <SidebarProvider className="h-svh min-h-0">
      <Sidebar collapsible="none" className="hidden w-60 md:flex">
        <SettingsNavBody scope={scope} navGroups={navGroups} page={active?.page ?? null} />
      </Sidebar>
      <div className="flex min-w-0 flex-1 flex-col">
        <SettingsMobileNav
          scope={scope}
          navGroups={navGroups}
          page={active?.page ?? null}
          label={active?.label ?? 'Settings'}
        />
        <main
          className={
            fullBleed
              ? 'flex min-w-0 flex-1 flex-col overflow-hidden'
              : 'min-w-0 flex-1 overflow-y-auto'
          }
        >
          <div
            className={
              fullBleed
                ? 'w-full px-4 pt-4 md:px-8 md:pt-6'
                : 'mx-auto w-full max-w-3xl px-4 pt-6 md:px-8 md:pt-10'
            }
          >
            <SettingsBreadcrumb scope={scope} />
          </div>
          {fullBleed ? (
            children
          ) : (
            <div
              className={
                stacked
                  ? 'mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 pt-4 pb-16 md:px-8'
                  : 'mx-auto w-full max-w-3xl px-4 pt-4 pb-6 md:px-8 md:pb-10'
              }
            >
              <SettingsContent
                scope={scope}
                page={active?.page ?? null}
                title={active?.label ?? ''}
                bare={bare}
              >
                {children}
              </SettingsContent>
            </div>
          )}
        </main>
      </div>
    </SidebarProvider>
  )
}
