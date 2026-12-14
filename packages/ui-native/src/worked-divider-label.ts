export type WorkedDividerFiles = { count: number; added: number; removed: number }

export const filesLabelOf = (count: number): string => `${count} ${count === 1 ? 'file' : 'files'}`

export const workedDividerLabelOf = (args: {
  label: string
  files: WorkedDividerFiles | null
}): string => {
  if (args.files === null) return args.label
  return `${args.label}, ${filesLabelOf(args.files.count)} changed`
}
