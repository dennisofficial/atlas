import { unwrappedBodyOf } from './atlas-b64-body'

export { unwrappedBodyOf }

export const trpcBodyOf = (text: string): unknown =>
  text === '' ? undefined : unwrappedBodyOf(JSON.parse(text))
