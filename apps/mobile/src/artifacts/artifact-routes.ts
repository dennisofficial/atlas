import type { Href } from 'expo-router'

export const ARTIFACTS_HREF = '/artifacts'

export const artifactDetailRouteOf = ({ subdomain }: { subdomain: string }): Href => ({
  pathname: '/artifacts/[subdomain]',
  params: { subdomain },
})

export const artifactDataRouteOf = ({
  subdomain,
  key = '',
}: {
  subdomain: string
  key?: string
}): Href => ({
  pathname: '/artifacts/[subdomain]/data',
  params: { subdomain, key },
})
