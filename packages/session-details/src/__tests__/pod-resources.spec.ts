import { describe, expect, it, mock } from 'bun:test'

import { cancelPodResize, replacePod, resizePod } from '../pod-resources'

describe('resizePod', () => {
  it('posts the shape and the wait choice', async () => {
    const command = mock(() => Promise.resolve({}))
    await resizePod({
      api: { command },
      sessionId: 'ses-1',
      vcpus: 8,
      memoryGb: 64,
      whenIdle: true,
    })
    expect(command).toHaveBeenCalledWith({
      sessionId: 'ses-1',
      name: 'resize',
      args: { vcpus: 8, memoryGb: 64, whenIdle: true },
    })
  })

  it('posts the bigger disk beside the shape the pod already runs at', async () => {
    const command = mock(() => Promise.resolve({}))
    await resizePod({
      api: { command },
      sessionId: 'ses-1',
      vcpus: 4,
      memoryGb: 16,
      diskGb: 30,
      whenIdle: false,
    })
    expect(command).toHaveBeenCalledWith({
      sessionId: 'ses-1',
      name: 'resize',
      args: { vcpus: 4, memoryGb: 16, diskGb: 30, whenIdle: false },
    })
  })
})

describe('cancelPodResize', () => {
  it('cancels the resize that waits for the pod to go idle', async () => {
    const command = mock(() => Promise.resolve({}))
    await cancelPodResize({ api: { command }, sessionId: 'ses-1' })
    expect(command).toHaveBeenCalledWith({ sessionId: 'ses-1', name: 'cancel-resize', args: {} })
  })
})

describe('replacePod', () => {
  it('sends the replace-pod command for the session', async () => {
    const command = mock(() => Promise.resolve({}))
    await replacePod({ api: { command }, sessionId: 'ses-1' })
    expect(command).toHaveBeenCalledWith({
      sessionId: 'ses-1',
      name: 'replace-pod',
      args: { confirmed: true },
    })
  })
})
