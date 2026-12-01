import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import type { PreviewItem } from '@dltech/atlas-plugin-services/client'
import type { ServiceRow } from '@dltech/atlas-plugin-services/core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'
import { podAsleepOf } from '@dltech/atlas-session-details'

import { EDetailsDestination } from '../details-destination'
import { useOpenDetails } from '../use-open-details'
import { DetailsRow } from '../primitives/details-row'
import { DetailsSection } from '../primitives/details-section'
import { FoldedRows } from '../primitives/folded-rows'
import { ServiceDot } from './service-dot'
import { ServiceVerbs } from './service-verbs'
import { serviceRowViewOf } from './services-model'
import { useServiceActions } from './use-service-actions'
import { usePublishLiveServices } from './use-live-services'

export const ServicesSection = ({
  sessionId,
  rows,
  previews,
  status,
}: {
  sessionId: string
  rows: readonly ServiceRow[]
  previews: readonly PreviewItem[]
  status: SessionStatusOutput | undefined
}) => {
  const openDetails = useOpenDetails()
  const actions = useServiceActions(sessionId)
  const asleep = podAsleepOf(status)
  usePublishLiveServices({ sessionId, rows, asleep, previews })
  if (rows.length === 0) return null
  return (
    <DetailsSection
      title="Services"
      trailing={
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {rows.length}
        </Text>
      }
    >
      <FoldedRows
        rows={rows}
        rowKey={(row) => row.serviceId}
        render={(row) => {
          const view = serviceRowViewOf({ row, asleep, previews })
          return (
            <DetailsRow
              leading={<ServiceDot dot={view.dot} />}
              title={view.name}
              meta={view.port}
              drillIn
              trailing={
                <>
                  {view.paused ? (
                    <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
                      paused
                    </Text>
                  ) : null}
                  <ServiceVerbs
                    view={view}
                    labelled={false}
                    onStop={() => void actions.stop(view.serviceId)}
                    onRestart={() => void actions.restart(view.serviceId)}
                  />
                </>
              }
              onPress={() =>
                openDetails({
                  kind: EDetailsDestination.Service,
                  sessionId,
                  serviceId: view.serviceId,
                  title: view.name,
                })
              }
            />
          )
        }}
      />
      {actions.failure === undefined ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
          {actions.failure}
        </Text>
      )}
    </DetailsSection>
  )
}
