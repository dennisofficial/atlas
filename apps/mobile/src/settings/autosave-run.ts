export enum ESaveState {
  Idle = 'idle',
  Saving = 'saving',
  Saved = 'saved',
  Failed = 'failed',
}

export type IAutosaveStatus = { state: ESaveState; message: string | null }

export const IDLE_STATUS: IAutosaveStatus = { state: ESaveState.Idle, message: null }

export const SAVED_VISIBLE_MS = 2000

const FAILURE_MESSAGE = 'Could not save. Try again.'

export const runAutosave = async ({
  work,
  setStatus,
  scheduleIdle,
}: {
  work: () => Promise<unknown>
  setStatus: (status: IAutosaveStatus) => void
  scheduleIdle: (callback: () => void) => void
}): Promise<boolean> => {
  setStatus({ state: ESaveState.Saving, message: null })
  try {
    await work()
  } catch (error) {
    setStatus({
      state: ESaveState.Failed,
      message: error instanceof Error && error.message !== '' ? error.message : FAILURE_MESSAGE,
    })
    return false
  }
  setStatus({ state: ESaveState.Saved, message: null })
  scheduleIdle(() => setStatus(IDLE_STATUS))
  return true
}
