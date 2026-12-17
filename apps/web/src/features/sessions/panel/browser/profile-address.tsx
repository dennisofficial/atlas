'use client'

import { type Ref, useState } from 'react'
import { DownloadIcon, LoaderCircleIcon, SlidersHorizontalIcon } from 'lucide-react'
import type { PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'
import { Button } from '@dltech/atlas-ui/components/button'
import { InputGroupButton } from '@dltech/atlas-ui/components/input-group'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@dltech/atlas-ui/components/popover'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@dltech/atlas-ui/components/tabs'

import { BookmarkList, DownloadList, HistoryList, PermissionList } from './library/lists'
import { BrowserAddress } from './omnibox/browser-address'
import { EDownloadState, type ProfileControls } from './profile-types'

type LibraryProps = {
  controls: ProfileControls
  address: string
  onNavigate: (url: string) => void
}

const sections = [
  { title: 'Downloads', List: DownloadList },
  { title: 'Bookmarks', List: BookmarkList },
  { title: 'History', List: HistoryList },
]

function BrowserLibrary(props: LibraryProps) {
  const [open, setOpen] = useState(false)
  const active = props.controls.downloads.some((item) => item.state === EDownloadState.Progressing)
  const handleNavigate = (url: string) => {
    setOpen(false)
    props.onNavigate(url)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Downloads, bookmarks and history"
            title="Downloads, bookmarks and history"
          />
        }
      >
        {active ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-full">
        <PopoverTitle className="sr-only">Browser library</PopoverTitle>
        <Tabs defaultValue="Downloads">
          <TabsList className="w-full">
            {sections.map(({ title }) => (
              <TabsTrigger key={title} value={title}>
                {title}
              </TabsTrigger>
            ))}
          </TabsList>
          {sections.map(({ title, List }) => (
            <TabsContent key={title} value={title}>
              <List {...props} onNavigate={handleNavigate} />
            </TabsContent>
          ))}
        </Tabs>
      </PopoverContent>
    </Popover>
  )
}

function SiteControl(props: LibraryProps) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <InputGroupButton size="icon-xs" aria-label="Site permissions" title="Site permissions" />
        }
      >
        <SlidersHorizontalIcon />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-96 max-w-full"
        onClick={(event) => event.stopPropagation()}
      >
        <PopoverTitle>Site permissions</PopoverTitle>
        <PermissionList {...props} />
      </PopoverContent>
    </Popover>
  )
}

export function ProfileAddress(
  props: LibraryProps & { title: string; inputRef: Ref<HTMLInputElement>; ports: PreviewPort[] },
) {
  return (
    <>
      <BrowserAddress {...props} siteControl={<SiteControl {...props} />} />
      <BrowserLibrary {...props} />
    </>
  )
}
