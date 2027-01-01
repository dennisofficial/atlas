export enum EBrowserZoomDirection {
  In = 'in',
  Out = 'out',
  Reset = 'reset',
}

export type PaneRect = { x: number; y: number; width: number; height: number }

export type PaneViewport = { width: number; height: number }

export type PaneHistory = { entries: string[]; index: number }

export type PaneCommand = PaneAction & { byOperator?: boolean }

type PaneAction =
  | {
      kind: 'show'
      url: string
      rect: PaneRect
      radius?: number
      viewport?: PaneViewport
      history?: PaneHistory
      profileId?: string
    }
  | { kind: 'hide' }
  | { kind: 'setRect'; rect: PaneRect; radius?: number; viewport?: PaneViewport }
  | { kind: 'navigate'; url: string }
  | { kind: 'back' }
  | { kind: 'forward' }
  | { kind: 'reload' }
  | { kind: 'reloadIgnoringCache' }
  | { kind: 'zoom'; direction: EBrowserZoomDirection }
  | { kind: 'find'; text: string; forward: boolean; next: boolean }
  | { kind: 'stopFind' }
  | { kind: 'stop' }
  | { kind: 'focus' }
  | { kind: 'close' }
  | { kind: 'closeSession'; sessionId: string }
  | { kind: 'overlay'; open: boolean; regions?: PaneRect[] }
  | { kind: 'setObscured'; obscured: boolean }
