'use client'

import type { ReactNode, Ref } from 'react'

import { PreviewDeviceMenu } from './internal/preview-device-menu'
import type { PreviewBrowserTab } from './internal/preview-browser-types'
import { PreviewStage, useStageSize } from './internal/preview-stage'
import { PreviewTabStrip } from './internal/preview-tab-strip'
import { PreviewToolbar } from './internal/preview-toolbar'
import { availableSpace, fitViewport, type Viewport } from './internal/viewport'

export type { PreviewBrowserTab } from './internal/preview-browser-types'
export { EPreviewStatus, PREVIEW_STATUS_LABEL, type PreviewPort } from './preview-ports'
export {
  EViewportKind,
  FULL_VIEWPORT,
  VIEWPORT_PRESETS,
  availableSpace,
  clampDimension,
  fitViewport,
  formatViewportParam,
  formatZoom,
  parseViewportParam,
  rotateViewport,
  type Size,
  type Viewport,
  type ViewportFit,
  type ViewportPreset,
} from './internal/viewport'

export interface PreviewBrowserProps {
  tabs: PreviewBrowserTab[]
  activeId?: string
  onActivate: (id: string) => void
  onClose: (id: string) => void
  onOpen: () => void
  address: string
  loading?: boolean
  canGoBack: boolean
  canGoForward: boolean
  canReload: boolean
  onBack: () => void
  onForward: () => void
  onReload: () => void
  onStop?: () => void
  onRetry?: () => void
  error?: string | null
  onAddress: (input: string) => void
  viewport: Viewport
  onViewportChange: (viewport: Viewport) => void
  addressInputRef?: Ref<HTMLInputElement>
  addressBar?: ReactNode
  tabAction?: ReactNode
  toolbarExtra?: ReactNode
  children: ReactNode
}

export function PreviewBrowser({
  tabs,
  activeId,
  onActivate,
  onClose,
  onOpen,
  address,
  loading = false,
  canGoBack,
  canGoForward,
  canReload,
  onBack,
  onForward,
  onReload,
  onStop,
  onRetry,
  error = null,
  onAddress,
  viewport,
  onViewportChange,
  addressInputRef,
  addressBar,
  tabAction,
  toolbarExtra,
  children,
}: PreviewBrowserProps) {
  const stage = useStageSize()
  const fit = fitViewport({
    viewport,
    available: availableSpace({ viewport, container: stage.size }),
  })
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center border-b bg-muted/40 px-1.5">
        <PreviewTabStrip
          tabs={tabs}
          activeId={activeId}
          onActivate={onActivate}
          onClose={onClose}
          onOpen={onOpen}
        />
        {tabAction}
      </div>
      <PreviewToolbar
        activeId={activeId}
        address={address}
        loading={loading}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        canReload={canReload}
        onBack={onBack}
        onForward={onForward}
        onReload={onReload}
        onStop={onStop}
        onRetry={onRetry}
        error={error}
        onAddress={onAddress}
        addressInputRef={addressInputRef}
        addressBar={addressBar}
        deviceMenu={<PreviewDeviceMenu viewport={viewport} fit={fit} onChange={onViewportChange} />}
      />
      {toolbarExtra}
      <PreviewStage stageRef={stage.ref} viewport={viewport} fit={fit}>
        {children}
      </PreviewStage>
    </div>
  )
}
