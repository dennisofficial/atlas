import { RewindDialog } from './rewind-dialog'

const meta = {
  title: 'Threads/Rewind dialog',
  parameters: { layout: 'fullscreen' },
}

export default meta

const noop = () => {}

export const NothingRunning = {
  render: () => (
    <RewindDialog
      pick={{ toSeq: 12, kills: [] }}
      applying={false}
      onCancel={noop}
      onConfirm={noop}
    />
  ),
}

export const WithRunningWork = {
  render: () => (
    <RewindDialog
      pick={{
        toSeq: 12,
        kills: [
          { kind: 'shell', label: 'bun test --filter rewind' },
          { kind: 'service', label: 'web dev server' },
        ],
      }}
      applying={false}
      onCancel={noop}
      onConfirm={noop}
    />
  ),
}
