'use client'

import {
  breadcrumbOf,
  settingsHrefAtScope,
  settingsLocationOfPath,
  type TSettingsScopeRef,
} from '@dltech/atlas-client/settings'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Fragment } from 'react'

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@dltech/atlas-ui/components/breadcrumb'

import { useScopeDirectory } from './use-scope-directory'

export function SettingsBreadcrumb({ scope }: { scope: TSettingsScopeRef }) {
  const location = settingsLocationOfPath(usePathname())
  const { directory, projects } = useScopeDirectory()
  const crumbs = breadcrumbOf({ directory, scope, projects })
  const lastIndex = crumbs.length - 1
  return (
    <Breadcrumb>
      <BreadcrumbList>
        {crumbs.map((crumb, index) => (
          <Fragment key={`${String(index)}:${crumb.label}`}>
            {index === 0 ? null : <BreadcrumbSeparator />}
            <BreadcrumbItem>
              {index === lastIndex ? (
                <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
              ) : (
                <BreadcrumbLink
                  render={<Link href={settingsHrefAtScope({ from: location, to: crumb.scope })} />}
                >
                  {crumb.label}
                </BreadcrumbLink>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
