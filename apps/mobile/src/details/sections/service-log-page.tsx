import { EFontFamily, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { DetailsAction } from '../primitives/details-action'
import { DetailsEmpty } from '../primitives/details-empty'
import { DetailsLoading } from '../primitives/details-loading'
import { ServiceVerbs } from './service-verbs'
import { serviceLogFailureTextOf, serviceLogTextOf } from './services-model'
import { useLiveService } from './use-live-services'
import { useServiceActions } from './use-service-actions'
import { useServiceLog } from './use-service-log'

const LOG_LIMIT_NOTE = 'Showing the last 64 KiB.'
const SERVICE_GONE_NOTE = 'This service is no longer declared.'
const PAUSED_NOTE = 'Paused while the pod is asleep. It continues when the pod starts.'

export const ServiceLogPage = ({
  sessionId,
  serviceId,
}: {
  sessionId: string
  serviceId: string
}) => {
  const live = useLiveService({ sessionId, serviceId })
  const { log, failure, loading, refresh } = useServiceLog({ sessionId, serviceId })
  const actions = useServiceActions(sessionId)
  if (live === undefined) return <DetailsEmpty text={SERVICE_GONE_NOTE} />
  const { view, command } = live
  const handleStop = () => void actions.stop(serviceId)
  const handleRestart = () =>
    void actions.restart(serviceId).then((done) => {
      if (done) refresh()
    })
  return (
    <View style={styles.page}>
      <Text
        size={ETextRole.Xs}
        family={EFontFamily.Mono}
        tone={ETextTone.Muted}
        selectable
        style={styles.command}
      >
        {command}
      </Text>
      <View style={styles.actions}>
        <ServiceVerbs view={view} labelled onStop={handleStop} onRestart={handleRestart} />
        <DetailsAction label="Refresh" disabled={loading} onPress={refresh} />
      </View>
      {view.paused ? <DetailsEmpty text={PAUSED_NOTE} /> : null}
      {actions.failure === undefined ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
          {actions.failure}
        </Text>
      )}
      {loading && log === undefined ? <DetailsLoading text="Reading the log" /> : null}
      {failure === undefined || log !== undefined ? null : (
        <DetailsEmpty text={serviceLogFailureTextOf(failure)} />
      )}
      {log?.truncated === true ? <DetailsEmpty text={LOG_LIMIT_NOTE} /> : null}
      {log === undefined ? null : (
        <Text size={ETextRole.Xs} family={EFontFamily.Mono} selectable>
          {serviceLogTextOf(log.text)}
        </Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  page: {
    gap: space(3),
  },
  command: {
    flexShrink: 1,
  },
  actions: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(1),
  },
})
