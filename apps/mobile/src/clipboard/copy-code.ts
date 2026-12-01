import * as Clipboard from 'expo-clipboard'

export const copyCode = async (value: string): Promise<void> => {
  await Clipboard.setStringAsync(value)
}
