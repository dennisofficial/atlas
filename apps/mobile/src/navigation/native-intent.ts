import { destinationOfUrl } from './destination'
import { openSessionWhenReady } from './open-session'

export const redirectSystemPath = ({
  path,
  initial,
}: {
  path: string
  initial: boolean
}): string => {
  const destination = initial ? undefined : destinationOfUrl(path)
  if (destination === undefined) return path
  openSessionWhenReady(destination.params.id)
  return ''
}
