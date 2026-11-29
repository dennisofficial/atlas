'use client'

import { settingsPageDescriptionOf, type TSettingsScopeRef } from '@dltech/atlas-client/settings'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

import { Sidebar, SidebarProvider } from '@dltech/atlas-ui/components/sidebar'

import { SettingsMobileNav } from './settings-mobile-nav'
import { SettingsNavBody } from './settings-nav-body'
import { SettingsBreadcrumb } from './shell/settings-breadcrumb'
import { activePageOf, navGroupsOf } from './shell/scope-nav'
import { pageStatusOf } from './shell/scope-status'
import { PageHeaderProvider, SettingsPageHeader } from './shell/page-header'
import { PageStatusScope } from './status/page-status-scope'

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
  if (bare || page === null) return <>{children}</>
  const status = pageStatusOf({ scope, page })
  const body = (
    <>
      <SettingsPageHeader
        title={title}
        description={settingsPageDescriptionOf({ kind: scope.kind, page })}
      />
      {children}
    </>
  )
  if (status === undefined) return body
  return (
    <PageStatusScope pageKey={`${scope.kind}:${page}`} {...status}>
      {body}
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
  return (
    <PageHeaderProvider>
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
              <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pt-4 pb-16 md:px-8">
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
    </PageHeaderProvider>
  )
}
