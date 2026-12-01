import { EDetailsDestination } from '../../../../../details/details-destination'
import { DetailsPushedScreen } from '../../../../../details/details-pushed-screen'

export default function DetailsServiceRoute() {
  return <DetailsPushedScreen kind={EDetailsDestination.Service} />
}
