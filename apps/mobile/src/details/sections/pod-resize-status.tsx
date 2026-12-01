import { podShapeLabel } from '@dltech/atlas-core'
import type { PodShape } from '@dltech/atlas-session-details'
import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { podFailureMessageOf } from './pod-failure'
import { resizeFailureTextOf } from './pod-model'
import { PodTextAction } from './pod-text-action'

enum EResizeWaitAction {
  Resize = 'resize',
  Cancel = 'cancel',
}

const RESIZE_FAILED = 'The resize request could not be sent.'

const ResizeWait = ({
  pendingShape,
  onResizeNow,
  onCancelResize,
}: {
  pendingShape: PodShape
  onResizeNow: () => Promise<void>
  onCancelResize: () => Promise<void>
}) => {
  const [running, setRunning] = useState<EResizeWaitAction | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  const runAction = async (args: { action: EResizeWaitAction; call: () => Promise<void> }) => {
    if (running !== undefined) return
    setRunning(args.action)
    setError(undefined)
    try {
      await args.call()
    } catch (failure) {
      setError(podFailureMessageOf(failure) ?? RESIZE_FAILED)
    } finally {
      setRunning(undefined)
    }
  }
  const handleResizeNow = () => runAction({ action: EResizeWaitAction.Resize, call: onResizeNow })
  const handleCancel = () => runAction({ action: EResizeWaitAction.Cancel, call: onCancelResize })

  return (
    <View style={styles.block}>
      <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
        {`Resizes to ${podShapeLabel(pendingShape)} when the pod is idle.`}
      </Text>
      <View style={styles.actions}>
        <PodTextAction
          label={running === EResizeWaitAction.Resize ? 'Resizing now' : 'Resize now'}
          disabled={running !== undefined}
          onPress={handleResizeNow}
        />
        <PodTextAction
          label={running === EResizeWaitAction.Cancel ? 'Cancelling' : 'Cancel'}
          disabled={running !== undefined}
          onPress={handleCancel}
        />
      </View>
      {error === undefined ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
          {error}
        </Text>
      )}
    </View>
  )
}

export const PodResizeStatus = ({
  resizeError,
  resizeWaiting,
  pendingShape,
  retryShape,
  growingDiskGb,
  onRetry,
  onDismiss,
  onResizeNow,
  onCancelResize,
}: {
  resizeError: string | undefined
  resizeWaiting: boolean
  pendingShape: PodShape | undefined
  retryShape: PodShape | undefined
  growingDiskGb: number | undefined
  onRetry: (shape: PodShape) => void
  onDismiss: (() => void) | undefined
  onResizeNow: () => Promise<void>
  onCancelResize: () => Promise<void>
}) => {
  if (resizeError !== undefined) {
    const retry = retryShape ?? pendingShape
    return (
      <View style={styles.block}>
        <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
          {resizeFailureTextOf(resizeError)}
        </Text>
        <View style={styles.actions}>
          {retry === undefined ? null : (
            <PodTextAction label="Retry" onPress={() => onRetry(retry)} />
          )}
          {onDismiss === undefined ? null : <PodTextAction label="Dismiss" onPress={onDismiss} />}
        </View>
      </View>
    )
  }
  if (resizeWaiting && pendingShape !== undefined) {
    return (
      <ResizeWait
        pendingShape={pendingShape}
        onResizeNow={onResizeNow}
        onCancelResize={onCancelResize}
      />
    )
  }
  if (growingDiskGb === undefined) return null
  return (
    <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
      {`Growing the disk to ${growingDiskGb} GB.`}
    </Text>
  )
}

const styles = StyleSheet.create({
  block: {
    gap: space(1),
  },
  actions: {
    flexDirection: 'row',
    gap: space(3),
  },
})
