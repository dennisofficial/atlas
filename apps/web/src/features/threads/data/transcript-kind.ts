export { ENoticeTone } from '@dltech/atlas-client/transcript'

export enum ETranscriptKind {
  User = 'user',
  Agent = 'agent',
  Thought = 'thought',
  Tools = 'tools',
  Browser = 'browser',
  Spawn = 'spawn',
  Report = 'report',
  Notice = 'notice',
  SignIn = 'sign-in',
  Request = 'request',
  Rotation = 'rotation',
}

export enum ENoticeAction {
  ChangePodSize = 'change-pod-size',
}
