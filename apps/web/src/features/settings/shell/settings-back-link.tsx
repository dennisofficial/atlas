'use client'

import Link from 'next/link'
import { ArrowLeftIcon } from 'lucide-react'

import { SidebarMenuButton } from '@dltech/atlas-ui/components/sidebar'

import { useReturnPath } from '../../shell/return-path'

export function SettingsBackLink() {
  const backHref = useReturnPath()
  return (
    <SidebarMenuButton size="sm" render={<Link href={backHref} />}>
      <ArrowLeftIcon />
      <span>Back to Atlas</span>
    </SidebarMenuButton>
  )
}
