import type { EDesktopUpdateKind } from './use-desktop-update'

export type UpdateOffer = { kind: EDesktopUpdateKind; id: string | undefined }

export const isOfferDismissed = ({
  dismissed,
  offer,
}: {
  dismissed: UpdateOffer | null
  offer: UpdateOffer
}): boolean => dismissed?.kind === offer.kind && dismissed.id === offer.id
