'use client'

import { ECommandPhase, type CommandView } from '@dltech/atlas-client/transcript'
import { useToolCall } from '@dltech/atlas-tool-view/react'
import { CommandScreen } from '@dltech/atlas-ui/ai/command-screen'

import { useCommandOutput } from '../data/use-command-output'
import { useToolPictureSession } from './tool-picture-session'

const noteOf = (args: { command: CommandView; output: string }): string | undefined => {
  const { phase, shellId } = args.command
  if (phase === ECommandPhase.Waiting) return 'Waiting to run'
  if (shellId !== undefined) return `Continues in the background as ${shellId}`
  if (args.output !== '') return undefined
  return phase === ECommandPhase.Running ? 'No output yet' : 'No output'
}

function OpenedCommand({ callId, command }: { callId: string; command: CommandView }) {
  const sessionId = useToolPictureSession()
  const running = command.phase === ECommandPhase.Running
  const live = useCommandOutput({ sessionId, callId, enabled: running })
  const output = running ? live : command.output
  return (
    <CommandScreen
      command={command.command}
      output={output}
      running={running}
      note={noteOf({ command, output })}
      exitCode={command.exitCode ?? undefined}
    />
  )
}

export function TranscriptCommand(props: { callId: string; command: CommandView }) {
  const { open } = useToolCall()
  return open ? <OpenedCommand {...props} /> : null
}
