import { Directory, File, Paths } from 'expo-file-system'

import { dataUriBytesOf } from '../photos/photo-store'
import { savedFileNameOf } from './save-file-model'

export type TSaveSource = { url: string; name: string }

let directoriesMade = 0

export const cacheFileOf = (name: string): File => {
  directoriesMade += 1
  const directory = new Directory(Paths.cache, `save-${Date.now()}-${directoriesMade}`)
  directory.create({ intermediates: true, idempotent: true })
  return new File(directory, savedFileNameOf(name))
}

export const localFileOf = async ({ url, name }: TSaveSource): Promise<File> => {
  const target = cacheFileOf(name)
  const bytes = dataUriBytesOf(url)
  if (bytes === undefined) return File.downloadFileAsync(url, target, { idempotent: true })
  target.write(bytes)
  return target
}
