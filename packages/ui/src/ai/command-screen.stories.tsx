import type { Meta, StoryObj } from '@storybook/react'
import { useEffect, useState } from 'react'

import { CommandScreen } from './command-screen'

import { BUN_TEST_OUTPUT, TYPECHECK_OUTPUT } from '../fixtures/agent'

const meta = {
  title: 'AI/Command screen',
  component: CommandScreen,
  args: { command: 'bun test', output: BUN_TEST_OUTPUT },
  decorators: [
    (Story) => (
      <div className="w-[34rem] max-w-full p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CommandScreen>

export default meta

type Story = StoryObj<typeof meta>

export const Ended: Story = {}

export const Failed: Story = {
  args: { command: 'bun run typecheck', output: TYPECHECK_OUTPUT, exitCode: 1 },
}

export const NoOutputYet: Story = {
  args: { output: '', running: true, note: 'No output yet' },
}

export const LongCommand: Story = {
  args: {
    command:
      'date -u +%FT%TZ; timeout 25 ssh -i ~/.ssh/cubix_node root@node-1.example.com \\\n  "docker ps --format \'{{.Names}} {{.Status}}\' && df -h /"',
    output: '2027-01-01T05:27:14Z\nweb Up 3 days\npostgres Up 3 days',
  },
}

function StreamingScreen() {
  const [count, setCount] = useState(1)
  useEffect(() => {
    const timer = setInterval(() => setCount((current) => current + 1), 300)
    return () => clearInterval(timer)
  }, [])
  const output = Array.from({ length: count }, (_, index) => `compiling module ${index + 1}`)
  return <CommandScreen command="bun run build" output={output.join('\n')} running />
}

export const Streaming: Story = { render: () => <StreamingScreen /> }
