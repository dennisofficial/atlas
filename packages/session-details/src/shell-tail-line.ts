export const lastShellLineOf = (text: string | undefined): string | undefined => {
  if (text === undefined) return undefined
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .at(-1)
}
