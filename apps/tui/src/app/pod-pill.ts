import { ESandboxType } from '@dltech/atlas-core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

import { chipItem, EFooterItemReach, type FooterItem } from '../ui/footer-item'
import { theme } from '../ui/theme'

type PodState = SessionStatusOutput['pod']

const groundOf = (phase: string): string => {
  if (phase === 'failed') return theme.error
  if (phase === 'resizing' || phase === 'waiting') return theme.warn
  return theme.link
}

const vcpusOf = (pod: NonNullable<PodState>): number | undefined =>
  pod.actualVcpus ?? pod.desiredVcpus ?? pod.shape?.vcpus ?? pod.desiredShape?.vcpus

const sizeOf = (pod: NonNullable<PodState>): string => {
  const vcpus = vcpusOf(pod)
  return vcpus === undefined ? 'pod' : `${vcpus} vCPU`
}

const typeOf = (pod: NonNullable<PodState>): string =>
  pod.sandboxType === ESandboxType.Performance ? ' performance' : ''

export const podPillOf = (args: {
  pod: PodState
  sandbox: SessionStatusOutput['sandbox']
  now: number
}): FooterItem | null => {
  const pod = args.pod
  if (pod === undefined) return null

  const text = ` ${sizeOf(pod)}${typeOf(pod)} `
  return chipItem({
    id: 'pod',
    text,
    ground: groundOf(pod.phase),
    reach: EFooterItemReach.None,
  })
}
