import { filesLabelOf, type WorkedDividerFiles } from './worked-divider-label'

export const filesChangedTextOf = (
  files: WorkedDividerFiles,
): { files: string; added: string; removed: string } => ({
  files: filesLabelOf(files.count),
  added: `+${files.added}`,
  removed: `\u2212${files.removed}`,
})
