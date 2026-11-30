let markedAt: number | undefined

export const markDiskFull = (at: number): void => {
  markedAt = at
}

export const lastDiskFullAt = (): number | undefined => markedAt

export const resetDiskFullMark = (): void => {
  markedAt = undefined
}
