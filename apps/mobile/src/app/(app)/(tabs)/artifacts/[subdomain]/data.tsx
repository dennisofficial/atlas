import { useLocalSearchParams } from 'expo-router'
import { ArtifactDataScreen } from '../../../../../artifacts/artifact-data-screen'

export default function ArtifactDataRoute() {
  const { subdomain, key } = useLocalSearchParams<{ subdomain: string; key?: string }>()
  return <ArtifactDataScreen subdomain={subdomain} dataKey={key ?? ''} />
}
