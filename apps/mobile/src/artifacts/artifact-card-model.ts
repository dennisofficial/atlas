import { artifactPreviewUrlOf, artifactStatusLabelOf } from '@dltech/atlas-client/artifacts'
import type { ArtifactSummary } from '@dltech/atlas-wire/web'

export function artifactCardModelOf({
  artifact,
  failed,
}: {
  artifact: ArtifactSummary
  failed?: ArtifactSummary | undefined
}) {
  const status = artifactStatusLabelOf(artifact.status)
  return {
    label: `Open ${artifact.name}`,
    status,
    showStatus: artifact.status !== 'ready',
    preview: failed === artifact ? undefined : artifactPreviewUrlOf(artifact),
  }
}
