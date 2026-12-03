import type { ArtifactStatus } from '@dltech/atlas-wire/web'

const STATUS_LABELS: Record<ArtifactStatus, string> = {
  ready: 'Live',
  building: 'Building',
  failed: 'Failed',
}

export const artifactStatusLabelOf = (status: ArtifactStatus): string => STATUS_LABELS[status]

export function artifactHostOf(url: string): string {
  const withoutScheme = url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
  return withoutScheme.split('/')[0] ?? withoutScheme
}
