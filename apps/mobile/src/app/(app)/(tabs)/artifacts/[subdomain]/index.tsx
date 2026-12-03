import { useLocalSearchParams } from 'expo-router'
import { ArtifactDetailScreen } from '../../../../../artifacts/artifact-detail-screen'

export default function ArtifactDetailRoute() {
  const { subdomain } = useLocalSearchParams<{ subdomain: string }>()
  return <ArtifactDetailScreen subdomain={subdomain} />
}
