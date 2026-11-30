export type WorkedDividerFiles = { count: number; added: number; removed: number }

export const workedLabelOf = (duration: string): string =>
  duration.length === 0 ? 'Worked' : `Worked for ${duration}`

export const filesLabelOf = (count: number): string => `${count} ${count === 1 ? 'file' : 'files'}`

export const workedDividerLabelOf = (args: {
  duration: string
  files: WorkedDividerFiles | null
}): string => {
  const worked = workedLabelOf(args.duration)
  if (args.files === null) return worked
  return `${worked}, ${filesLabelOf(args.files.count)} changed`
}
