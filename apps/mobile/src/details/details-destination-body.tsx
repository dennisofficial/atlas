import { ContextFilePage } from './sections/context-file-page'
import { ServiceLogPage } from './sections/service-log-page'
import { ShellOutputPage } from './sections/shell-output-page'
import { EDetailsDestination, type TDetailsDestination } from './details-destination'

export const DetailsDestinationBody = ({ destination }: { destination: TDetailsDestination }) => {
  if (destination.kind === EDetailsDestination.File) {
    return (
      <ContextFilePage
        sessionId={destination.sessionId}
        path={destination.path}
        checkoutId={destination.checkoutId}
      />
    )
  }
  if (destination.kind === EDetailsDestination.Service) {
    return <ServiceLogPage sessionId={destination.sessionId} serviceId={destination.serviceId} />
  }
  return <ShellOutputPage sessionId={destination.sessionId} shellId={destination.shellId} />
}
