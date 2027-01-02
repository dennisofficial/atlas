import { createHash } from 'node:crypto'
import { open } from 'node:fs/promises'

export const streamToFile = async (args: {
  response: Response
  to: string
  mode: number
}): Promise<string> => {
  const hash = createHash('md5')
  const file = await open(args.to, 'wx', args.mode)
  try {
    for await (const chunk of args.response.body ?? []) {
      hash.update(chunk)
      await file.writeFile(chunk)
    }
    await file.chmod(args.mode)
  } finally {
    await file.close()
  }
  return hash.digest('hex')
}
