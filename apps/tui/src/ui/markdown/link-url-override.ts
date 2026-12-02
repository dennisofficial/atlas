import React from 'react'

export enum ELinkUrlState {
  Ready = 'ready',
  Pending = 'pending',
  Failed = 'failed',
}

export type LinkUrlState =
  | { readonly kind: ELinkUrlState.Ready; readonly url: string }
  | { readonly kind: ELinkUrlState.Pending }
  | { readonly kind: ELinkUrlState.Failed }

export type LinkUrlOverrides = ReadonlyMap<string, LinkUrlState>

export enum ELinkTarget {
  Plain = 'plain',
  Ready = 'ready',
  Unavailable = 'unavailable',
}

export type LinkTarget =
  | { readonly kind: ELinkTarget.Plain }
  | { readonly kind: ELinkTarget.Ready; readonly url: string }
  | { readonly kind: ELinkTarget.Unavailable }

const LinkUrlContext = React.createContext<LinkUrlOverrides | undefined>(undefined)

export const LinkUrlProvider = LinkUrlContext.Provider

export const useLinkUrl = (href: string | null): LinkTarget => {
  const overrides = React.useContext(LinkUrlContext)
  if (href === null) return { kind: ELinkTarget.Plain }
  const state = overrides?.get(href)
  if (state === undefined) return { kind: ELinkTarget.Ready, url: href }
  return state.kind === ELinkUrlState.Ready
    ? { kind: ELinkTarget.Ready, url: state.url }
    : { kind: ELinkTarget.Unavailable }
}
