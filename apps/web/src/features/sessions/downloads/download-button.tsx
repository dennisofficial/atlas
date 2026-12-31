'use client'

import { DownloadIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import { Spinner } from '@dltech/atlas-ui/components/spinner'

import { useDownload } from './use-download'

export function DownloadButton(props: {
  label: string
  title?: string
  run: () => Promise<void>
  disabled?: boolean
  variant?: 'ghost' | 'secondary'
  className?: string
}) {
  const { downloading, start } = useDownload(props.run)
  return (
    <Button
      variant={props.variant ?? 'ghost'}
      size="icon-sm"
      aria-label={props.label}
      title={props.title ?? props.label}
      aria-busy={downloading}
      disabled={props.disabled === true || downloading}
      onClick={start}
      className={props.className}
    >
      {downloading ? <Spinner /> : <DownloadIcon />}
    </Button>
  )
}
