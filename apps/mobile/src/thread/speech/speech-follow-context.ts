import { createContext, useContext } from 'react'

export interface IMeasurableNode {
  measureInWindow(callback: (x: number, y: number, width: number, height: number) => void): void
}

export interface ISpeechFollowRequest {
  node: IMeasurableNode | null
  messageId: string
  focusFraction: number
}

export type SpeechFollowRequest = (request: ISpeechFollowRequest) => void

export const SpeechFollowContext = createContext<SpeechFollowRequest | undefined>(undefined)

export const useSpeechFollowRequest = (): SpeechFollowRequest | undefined =>
  useContext(SpeechFollowContext)
