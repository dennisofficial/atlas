import { constants } from 'node:fs'
import { open } from 'node:fs/promises'

const refusal = (args: { code: string; reason: string }): Error =>
  Object.assign(new Error(args.reason), { code: args.code })

export const readRegularFile = async (args: { path: string }): Promise<Buffer> => {
  const { path } = args
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const info = await handle.stat()
    if (info.isDirectory()) throw refusal({ code: 'EISDIR', reason: `${path} is a directory` })
    if (!info.isFile()) {
      throw refusal({ code: 'EINVAL', reason: `${path} is not a regular file` })
    }
    return await handle.readFile()
  } finally {
    await handle.close()
  }
}
