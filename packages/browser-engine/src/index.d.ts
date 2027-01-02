export interface BrowserPageMessage {
  method: string
  params?: Record<string, unknown> | undefined
  sessionId?: string | undefined
}

export interface BrowserPageCommand {
  method: string
  params?: Record<string, unknown> | undefined
  sessionId?: string | undefined
}

export type BrowserPageMouseButton = 'left' | 'right' | 'middle'

export interface BrowserPageMouseEvent {
  type: 'mouseMove' | 'mouseDown' | 'mouseUp' | 'mouseWheel'
  x: number
  y: number
  button?: BrowserPageMouseButton
  buttons?: number
  clickCount?: number
  deltaX?: number
  deltaY?: number
}

export interface BrowserPageCapture {
  keepHidden: boolean
  width: number
  height: number
  quality: number
}

export interface BrowserPageNavigation {
  url: string
  isMainFrame: boolean
  isSameDocument: boolean
}

export interface BrowserPageDownload {
  id: string
  name: string
  state: 'progressing' | 'paused' | 'completed' | 'cancelled' | 'interrupted'
  received: number
  total: number
}

export type Unsubscribe = () => void

export interface BrowserPage {
  url(): string
  isDestroyed(): boolean
  onDestroyed(handler: () => void): void
  attach(): void
  send(command: BrowserPageCommand): Promise<unknown>
  onMessage(handler: (message: BrowserPageMessage) => void): Unsubscribe
  onDetach(handler: () => void): Unsubscribe
  evaluate(code: string): Promise<unknown>
  sendMouse(event: BrowserPageMouseEvent): void | Promise<void>
  deleteSelection(): void | Promise<void>
  capture(options: BrowserPageCapture): Promise<Buffer | undefined>
  load(url: string): Promise<void>
  stop(): void
  reload(): void
  goBack(): boolean | Promise<boolean>
  goForward(): boolean | Promise<boolean>
  isLoading(): boolean
  onNavigationStart(handler: (navigation: BrowserPageNavigation) => void): Unsubscribe
  onLoadStop(handler: () => void): Unsubscribe
  downloads(): readonly BrowserPageDownload[]
  uploadDir?(): Promise<string>
  firstRef?: number | undefined
  onRefIssued?(nextRef: number): void
}

export declare function attachPage(args: { page: BrowserPage }): Promise<void>

export declare const EBrowserAction: Readonly<{
  Tabs: 'tabs'
  Open: 'open'
  Snapshot: 'snapshot'
  Inspect: 'inspect'
  Read: 'read'
  Screenshot: 'screenshot'
  Navigate: 'navigate'
  Click: 'click'
  Hover: 'hover'
  Fill: 'fill'
  Type: 'type'
  Select: 'select'
  Press: 'press'
  Scroll: 'scroll'
  Back: 'back'
  Forward: 'forward'
  Reload: 'reload'
  Close: 'close'
  Wait: 'wait'
  Eval: 'eval'
  Console: 'console'
  Network: 'network'
  Dialog: 'dialog'
  Upload: 'upload'
  Drag: 'drag'
  Batch: 'batch'
}>

export interface BrowserActionInput {
  action: string
  [field: string]: unknown
}

export interface BrowserUploadFile {
  name?: string
  mimeType?: string
  base64: string
}

export interface BrowserActionResult {
  ok: boolean
  message: string
  host?: string
  jpeg?: string
  observeLines?: string[]
}

export interface BrowserPointerEvent {
  phase: string
  x: number
  y: number
}

export interface PageActionRequest {
  page: BrowserPage | undefined
  input: BrowserActionInput
  signal?: AbortSignal | undefined
  onPointer?: ((event: BrowserPointerEvent) => void) | undefined
  animate?: boolean | undefined
  files?: readonly BrowserUploadFile[] | undefined
  closeTab?: (() => void | Promise<void>) | undefined
  budgetMs?: number | undefined
}

export declare function runPageAction(request: PageActionRequest): Promise<BrowserActionResult>

export interface BrowserCall {
  signal: AbortSignal
  controller?: AbortController | undefined
  reason?: string | undefined
}

export declare const BATCH_BUDGET_MS: number

export interface BrowserBatchStepResult extends BrowserActionResult {
  tabId?: string | undefined
}

export interface BrowserBatchStep<Request, Call> {
  request: Request & { input: BrowserActionInput }
  input: Record<string, unknown>
  call: Call
  budgetMs: number
}

export declare function createBatchRun<Request extends object, Call extends BrowserCall>(options: {
  runStep: (step: BrowserBatchStep<Request, Call>) => Promise<BrowserBatchStepResult>
  budgetMs?: number
  now?: () => number
}): (batch: {
  request: Request
  input: BrowserActionInput
  call: Call
}) => Promise<BrowserBatchStepResult>

export declare function createAnsweredCalls(): {
  has(callId: string): boolean
  remember(callId: string): void
}

export declare function outboundOf<Answer extends object>(
  answer: Answer,
): Omit<Answer, 'observeLines'>

export declare function resultOf(
  call: BrowserCall & { popups: readonly string[] },
  outcome: BrowserActionResult | undefined,
  target: { tabId: string; host: string },
): BrowserBatchStepResult

export interface BrowserTab {
  id: string
  tabId?: string | undefined
  host: string
  presented: boolean
}

export declare const NO_TABS_MESSAGE: string

export declare function tabsMessageOf(list: {
  tabs: readonly BrowserTab[]
  humanId?: string | undefined
  activeId?: string | undefined
}): BrowserBatchStepResult

export declare function withPopupNote<Result extends BrowserActionResult>(
  result: Result,
  tabIds: readonly string[],
): Result

export declare const SIGN_IN_ACTIONS: ReadonlySet<string>

export declare function httpUrlOf(value: unknown): URL | undefined

export declare function inputProblemOf(input: unknown): string | undefined
