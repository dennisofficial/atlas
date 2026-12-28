import {
  answerMcpTaskLink,
  EMcpTaskLinkStep,
  mcpTaskLinkViewOf,
  type McpTaskLinkApi,
  type McpTaskLinkCard,
} from '@dltech/atlas-client/session'
import { EMcpTaskLinkAction } from '@dltech/atlas-core'
import { useRef, useState } from 'react'
import { Linking } from 'react-native'

export const useMcpTaskLink = (args: {
  api: McpTaskLinkApi
  sessionId: string
  card: McpTaskLinkCard
}) => {
  const [step, setStep] = useState(EMcpTaskLinkStep.Idle)
  const locked = useRef(false)
  const latest = useRef(0)
  const view = mcpTaskLinkViewOf({ card: args.card, step })

  const handleAnswer = async (action: EMcpTaskLinkAction) => {
    if (locked.current || view.busy) return
    locked.current = true
    const request = ++latest.current
    if (action === EMcpTaskLinkAction.Accept) {
      setStep(EMcpTaskLinkStep.Idle)
      try {
        await Linking.openURL(args.card.url)
      } catch {
        setStep(EMcpTaskLinkStep.BrowserFailed)
        return
      } finally {
        locked.current = false
      }
    } else {
      setStep(EMcpTaskLinkStep.Declining)
    }
    const next = await answerMcpTaskLink({ ...args, action })
    if (request !== latest.current) return
    locked.current = false
    setStep(next)
  }

  return {
    ...view,
    handleOpen: () => void handleAnswer(EMcpTaskLinkAction.Accept),
    handleDecline: () => void handleAnswer(EMcpTaskLinkAction.Decline),
  }
}
