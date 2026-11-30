import { describePodResizeHandoff } from './pod-resize-scenario'

describePodResizeHandoff({
  name: 'a bash call interrupted by a pod resize that restarts the pod',
  interrupt: 'was interrupted because the pod is being resized to 8 vCPU / 32 GB',
})
