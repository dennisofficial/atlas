import { problemOf } from './app-next-support'
import type { ChatScreenHostProps } from './chat-screen-host-props'
import type { useCommandRunner } from './use-command-runner'
import type { useSessionChrome } from './use-session-chrome'
import { useSessionPanes } from './use-session-panes'
import type { useSessionTranscript } from './use-session-transcript'

export const useChatPanes = (args: {
  props: ChatScreenHostProps
  transcript: ReturnType<typeof useSessionTranscript>
  chrome: ReturnType<typeof useSessionChrome>
  actions: ReturnType<typeof useCommandRunner>
}) =>
  useSessionPanes({
    transcript: args.transcript,
    api: args.props.client.api,
    sessionId: args.props.sessionId,
    teammates: args.props.teammates,
    sections: args.chrome.sections,
    onOpenSession: args.props.onOpenSession,
    onStopAgent: args.actions.stopAgent,
    onKillShell: args.actions.killShell,
    onStopService: args.actions.stopService,
    onRestartService: args.actions.restartService,
    onProblem: problemOf,
  })
