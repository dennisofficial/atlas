export const CARD_EDGE_GAP = 16

export type TCardInsets = { top: number; right: number; bottom: number; left: number }

export const updateCardFrameOf = ({
  insets,
  below,
}: {
  insets: TCardInsets
  below: number
}): { top: number; left: number; right: number } => ({
  top: insets.top + below,
  left: insets.left + CARD_EDGE_GAP,
  right: insets.right + CARD_EDGE_GAP,
})

export enum EUpdateCardKind {
  Downloading = 'downloading',
  Downloadable = 'downloadable',
  Ready = 'ready',
  Store = 'store',
}

export enum EUpdateCardAction {
  Download = 'download',
  Restart = 'restart',
  OpenTestflight = 'open-testflight',
}

export type UpdateCardModel = {
  kind: EUpdateCardKind
  title: string
  detail: string
  action: EUpdateCardAction | null
  actionLabel: string | null
  dismissible: boolean
}

const READY: UpdateCardModel = {
  kind: EUpdateCardKind.Ready,
  title: 'Update ready',
  detail: 'Restart Atlas to use the newest version.',
  action: EUpdateCardAction.Restart,
  actionLabel: 'Restart',
  dismissible: true,
}

const DOWNLOADING: UpdateCardModel = {
  kind: EUpdateCardKind.Downloading,
  title: 'Downloading update…',
  detail: 'The newest version will be ready in a moment.',
  action: null,
  actionLabel: null,
  dismissible: false,
}

const DOWNLOADABLE: UpdateCardModel = {
  kind: EUpdateCardKind.Downloadable,
  title: 'Update available',
  detail: 'Download the newest version of Atlas.',
  action: EUpdateCardAction.Download,
  actionLabel: 'Download',
  dismissible: true,
}

const STORE: UpdateCardModel = {
  kind: EUpdateCardKind.Store,
  title: 'New version in TestFlight',
  detail: 'Update Atlas in TestFlight to get the newest features and fixes.',
  action: EUpdateCardAction.OpenTestflight,
  actionLabel: 'Update in TestFlight',
  dismissible: true,
}

export type UpdateOffer = { kind: EUpdateCardKind; updateId: string | undefined }

const liveCardOf = (args: {
  isUpdateAvailable: boolean
  isUpdatePending: boolean
  isDownloading: boolean
  nativeUpdate: boolean
}): UpdateCardModel | null => {
  if (args.isUpdatePending) return READY
  if (args.isDownloading) return DOWNLOADING
  if (args.nativeUpdate) return STORE
  if (args.isUpdateAvailable) return DOWNLOADABLE
  return null
}

export const updateCardOf = (args: {
  enabled: boolean
  dismissed: UpdateOffer | null
  updateId: string | undefined
  isUpdateAvailable: boolean
  isUpdatePending: boolean
  isDownloading: boolean
  nativeUpdate: boolean
}): UpdateCardModel | null => {
  if (!args.enabled) return null
  const model = liveCardOf(args)
  if (model === null) return null
  const dismissedThisOffer =
    args.dismissed?.kind === model.kind && args.dismissed.updateId === args.updateId
  return dismissedThisOffer ? null : model
}

export const isReturnToForeground = ({
  previous,
  next,
}: {
  previous: string | null | undefined
  next: string
}): boolean => previous === 'background' && next === 'active'

export const canCheckInBackground = ({
  isChecking,
  isDownloading,
}: {
  isChecking: boolean
  isDownloading: boolean
}): boolean => !isChecking && !isDownloading
