export type PaneRect = { x: number; y: number; width: number; height: number }

export type PaneHistory = { entries: string[]; index: number }

export type PaneCommand =
  | { kind: 'show'; url: string; rect: PaneRect; radius?: number; history?: PaneHistory }
  | { kind: 'hide' }
  | { kind: 'setRect'; rect: PaneRect; radius?: number }
  | { kind: 'navigate'; url: string }
  | { kind: 'back' }
  | { kind: 'forward' }
  | { kind: 'reload' }
  | { kind: 'stop' }
  | { kind: 'focus' }
  | { kind: 'close' }
  | { kind: 'closeSession'; sessionId: string }
  | { kind: 'overlay'; open: boolean }
  | { kind: 'setObscured'; obscured: boolean }
