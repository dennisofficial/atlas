export enum EMdLinkTarget {
  External = 'external',
  Local = 'local',
  Inert = 'inert',
}

export type MdLinkPress = (href: string) => boolean

const EXTERNAL_SCHEME = /^(?:https?:|mailto:|tel:)/i
const ANY_SCHEME = /^[a-z][a-z0-9+.-]*:/i

export const mdLinkTargetOf = (href: string): EMdLinkTarget => {
  if (EXTERNAL_SCHEME.test(href)) return EMdLinkTarget.External
  if (href === '' || href.startsWith('#') || href.startsWith('//') || ANY_SCHEME.test(href))
    return EMdLinkTarget.Inert
  return EMdLinkTarget.Local
}

export const isMdLinkHref = (href: string): boolean => mdLinkTargetOf(href) !== EMdLinkTarget.Inert

export const pressMdLink = ({
  href,
  onLinkPress,
  openExternal,
}: {
  href: string
  onLinkPress?: MdLinkPress | undefined
  openExternal: (href: string) => void
}): boolean => {
  const target = mdLinkTargetOf(href)
  if (target === EMdLinkTarget.Inert) return false
  if (onLinkPress?.(href) === true) return true
  if (target !== EMdLinkTarget.External) return false
  openExternal(href)
  return true
}
