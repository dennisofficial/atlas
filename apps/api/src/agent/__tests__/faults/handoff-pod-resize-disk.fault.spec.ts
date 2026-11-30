import { describePodResizeHandoff } from './pod-resize-scenario'

describePodResizeHandoff({
  name: 'a bash call interrupted by a disk resize that restarts the pod',
  interrupt: 'was interrupted because the pod is restarting for a disk resize to 100 GB',
  diskGb: 100,
})
