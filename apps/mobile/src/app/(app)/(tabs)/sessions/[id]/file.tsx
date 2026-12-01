import { EDetailsDestination } from '../../../../../details/details-destination'
import { DetailsPushedScreen } from '../../../../../details/details-pushed-screen'

export default function DetailsFileRoute() {
  return <DetailsPushedScreen kind={EDetailsDestination.File} />
}
