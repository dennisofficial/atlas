'use client'

import type { PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'

export type PreviewsState = {
  ports: PreviewPort[]
  loaded: boolean
  openUrl: (url: string) => void
}

export const EMPTY_PREVIEWS: PreviewsState = {
  ports: [],
  loaded: false,
  openUrl: () => undefined,
}
