export type TRenamePrompt = {
  title: string
  defaultValue: string
  saveLabel: string
  cancelLabel: string
}

export type TAskRenameName = (args: {
  prompt: TRenamePrompt
  answered: (name: string | null) => void
}) => void

export const RENAME_PROMPT_TITLE = 'Rename session'

export const renamePromptOf = ({ rawName }: { rawName: string | null }): TRenamePrompt => ({
  title: RENAME_PROMPT_TITLE,
  defaultValue: rawName ?? '',
  saveLabel: 'Save',
  cancelLabel: 'Cancel',
})

export const askRename = ({
  rawName,
  ask,
  onSave,
}: {
  rawName: string | null
  ask: TAskRenameName
  onSave: (name: string) => void
}): void => {
  ask({
    prompt: renamePromptOf({ rawName }),
    answered: (name) => {
      if (name === null) return
      onSave(name)
    },
  })
}
