export const COPY_CODE_LABEL = 'Copy code'
export const COPIED_CODE_LABEL = 'Copied code'
export const COPY_FEEDBACK_MS = 2000

export const copyLabelOf = ({ copied }: { copied: boolean }): string =>
  copied ? COPIED_CODE_LABEL : COPY_CODE_LABEL

export interface ICopyTimers {
  setTimer: (callback: () => void, ms: number) => unknown
  clearTimer: (handle: unknown) => void
}

export interface ICopyFeedbackOptions {
  onChange: (copied: boolean) => void
  timers?: ICopyTimers
}

export interface ICopyRequest {
  value: string
  write: (value: string) => void | Promise<void>
}

export interface ICopyFeedback {
  setSource: (value: string) => void
  copy: (request: ICopyRequest) => void
  activate: () => void
  dispose: () => void
}

const systemTimers: ICopyTimers = {
  setTimer: (callback, ms) => setTimeout(callback, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

export const createCopyFeedback = ({
  onChange,
  timers = systemTimers,
}: ICopyFeedbackOptions): ICopyFeedback => {
  let source: string | null = null
  let copied = false
  let requestId = 0
  let timer: unknown = null
  let disposed = false

  const clearTimer = () => {
    if (timer !== null) {
      timers.clearTimer(timer)
      timer = null
    }
  }

  const publish = (next: boolean) => {
    if (disposed || copied === next) return
    copied = next
    onChange(next)
  }

  const expire = () => {
    timer = null
    publish(false)
  }

  const restartTimer = () => {
    clearTimer()
    if (disposed) return
    timer = timers.setTimer(expire, COPY_FEEDBACK_MS)
  }

  const setSource = (value: string) => {
    if (value === source) return
    source = value
    requestId += 1
    clearTimer()
    publish(false)
  }

  const copy = ({ value, write }: ICopyRequest) => {
    if (disposed) return
    requestId += 1
    const id = requestId
    const settle = () => {
      if (disposed || id !== requestId || value !== source) return
      publish(true)
      restartTimer()
    }
    try {
      void Promise.resolve(write(value)).then(settle, () => undefined)
    } catch {
      return
    }
  }

  const activate = () => {
    disposed = false
  }

  const dispose = () => {
    disposed = true
    clearTimer()
  }

  return { setSource, copy, activate, dispose }
}
