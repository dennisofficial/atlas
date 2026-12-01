import { EPodPowerPhase, podShapeLabel } from '@dltech/atlas-core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'
import {
  declaredPodStateOf,
  EPodState,
  type PodShape,
  type SessionViewModel,
  podBusyOfView,
  podCanResize,
  podDiskBasisGbOf,
  podDiskGrowingGbOf,
  podDiskGrowOptionsOf,
  podSectionViewOf,
  podUsageOf,
} from '@dltech/atlas-session-details'
import { Button, EButtonVariant, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { EDetailsNavigation } from '../details-mode'
import { useDetailsNavigation } from '../details-navigation'
import { useDetailsNavigationMode } from '../use-details-mode'
import { DetailsSection } from '../primitives/details-section'
import { PodHeader } from './pod-header'
import { POD_STOP_BODY, POD_STOP_TITLE, powerFailureTextOf } from './pod-model'
import { PodResizeStatus } from './pod-resize-status'
import { PodSizeMenu } from './pod-size-menu'
import { EPodSizeTrigger } from './pod-size-menu-props'
import { podSizeMenuOf } from './pod-size-menu-model'
import { podSizeOptionsOf } from './pod-size-options'
import { PodSizePage } from './pod-size-page'
import { PodUsageView } from './pod-usage'
import { usePodMetrics } from './use-pod-metrics'
import { usePodPower } from './use-pod-power'
import { usePodResize } from './use-pod-resize'

export type TPodSectionProps = {
  sessionId: string
  view: Pick<SessionViewModel, 'shells' | 'previews'>
  status: SessionStatusOutput | undefined
}

export const PodSection = ({ sessionId, view, status }: TPodSectionProps) => {
  const { api } = useAuth()
  const navigation = useDetailsNavigation()
  const base = podSectionViewOf({
    pod: status?.pod,
    live: status?.lease.live ?? false,
    sandbox: status?.sandbox,
  })
  const power = usePodPower({
    api,
    sessionId,
    declared: declaredPodStateOf(base.state),
    power: base.powerPhase,
  })
  const running = base.state === EPodState.Running
  const metrics = usePodMetrics({ api, sessionId, enabled: running })
  const resize = usePodResize({ api, sessionId, busy: podBusyOfView({ view, status }), view: base })
  const section = resize.section

  const latest = metrics.series.at(-1)
  const diskBasisGb = podDiskBasisGbOf({
    diskGb: section.diskGb,
    sampleLimitGb: latest?.diskLimitGb,
    failed: section.resizeError !== undefined,
  })
  const usage = podUsageOf({
    series: metrics.series,
    state: section.state,
    shape: section.shape,
    diskGb: section.diskGb,
    unavailable: metrics.unavailable,
  })
  const stopping =
    power.state.phase === 'sleeping' || section.powerPhase === EPodPowerPhase.Stopping
  const starting = power.state.phase === 'waking' || section.powerPhase === EPodPowerPhase.Starting
  const flags = {
    state: section.state,
    starting,
    stopping,
    resizing: section.pendingShape !== undefined && section.resizeError === undefined,
    waiting: section.resizeWaiting === true,
  }
  const resizeDisabled =
    !podCanResize(section.state) || stopping || section.pendingShape !== undefined
  const { diskLimitGb } = usage
  const diskSizeGb =
    section.pendingShape === undefined ? (section.diskGb ?? diskLimitGb) : diskLimitGb
  const growingDiskGb =
    section.resizeError === undefined
      ? podDiskGrowingGbOf({ limitGb: diskLimitGb, pendingGb: section.pendingDiskGb })
      : undefined
  const growOptions =
    diskSizeGb === undefined || growingDiskGb !== undefined
      ? []
      : podDiskGrowOptionsOf({ limitGb: diskSizeGb })
  const diskPressable = !resizeDisabled && growOptions.length > 0

  const sizeOptions = podSizeOptionsOf({ section, diskBasisGb, diskSizeGb, growOptions })
  const handleOpenSize = () => {
    if (resizeDisabled) return
    navigation.push({
      title: 'Pod size',
      render: () => (
        <PodSizePage
          shapes={sizeOptions.shapes}
          currentShapeKey={sizeOptions.currentShapeKey}
          disks={sizeOptions.disks}
          onShape={resize.handleShape}
          onGrow={resize.handleGrow}
        />
      ),
    })
  }
  const native = useDetailsNavigationMode() === EDetailsNavigation.Native
  const sizeMenu = (trigger: EPodSizeTrigger) => (
    <PodSizeMenu
      menu={podSizeMenuOf(sizeOptions)}
      trigger={trigger}
      label={podShapeLabel(section.shape)}
      disabled={resizeDisabled}
      onShape={resize.handleShape}
      onGrow={resize.handleGrow}
    />
  )
  const handleRetry = (shape: PodShape) => {
    resize.handleShape(shape)
  }

  return (
    <DetailsSection title="Pod">
      <View style={styles.body}>
        <PodHeader
          flags={flags}
          running={running}
          shape={section.shape}
          sizeDisabled={resizeDisabled}
          onStart={power.wake}
          onStop={power.sleep}
          sizeMenu={native ? sizeMenu(EPodSizeTrigger.Chip) : undefined}
          onOpenSize={handleOpenSize}
        />
        {section.powerError === undefined ? null : (
          <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
            {powerFailureTextOf(section.powerError)}
          </Text>
        )}
        {power.message === undefined ? null : (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
            {power.message}
          </Text>
        )}
        {power.state.phase === 'confirm' ? (
          <View style={styles.confirm}>
            <Text size={ETextRole.Sm}>{POD_STOP_TITLE}</Text>
            <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
              {POD_STOP_BODY}
            </Text>
            <View style={styles.confirmActions}>
              <Button
                label="Keep working"
                variant={EButtonVariant.Outline}
                onPress={power.cancel}
              />
              <Button
                label="Stop"
                variant={EButtonVariant.Destructive}
                onPress={power.forceSleep}
              />
            </View>
          </View>
        ) : null}
        <PodUsageView
          usage={usage}
          onPressDisk={diskPressable && !native ? handleOpenSize : undefined}
          diskMenu={diskPressable && native ? sizeMenu(EPodSizeTrigger.Disk) : undefined}
        />
        <PodResizeStatus
          resizeError={section.resizeError}
          resizeWaiting={section.resizeWaiting === true}
          pendingShape={section.pendingShape}
          retryShape={section.retryShape}
          growingDiskGb={growingDiskGb}
          onRetry={handleRetry}
          onDismiss={resize.failed ? resize.handleDismiss : undefined}
          onResizeNow={resize.handleResizeNow}
          onCancelResize={resize.handleCancelResize}
        />
      </View>
    </DetailsSection>
  )
}

const styles = StyleSheet.create({
  body: {
    gap: space(2),
  },
  confirm: {
    gap: space(1.5),
  },
  confirmActions: {
    flexDirection: 'row',
    gap: space(2),
  },
})
