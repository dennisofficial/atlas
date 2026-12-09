const WRAPPED_KEY = 'atlasB64'
const BASE64_CHUNK_BYTES = 0x8000

const base64OfUtf8 = (text: string): string => {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let index = 0; index < bytes.length; index += BASE64_CHUNK_BYTES) {
    binary += String.fromCharCode(...bytes.subarray(index, index + BASE64_CHUNK_BYTES))
  }
  return btoa(binary)
}

const utf8OfBase64 = (encoded: string): string =>
  new TextDecoder().decode(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)))

export const wrappedBodyOf = (json: string): string =>
  JSON.stringify({ [WRAPPED_KEY]: base64OfUtf8(json) })

export const unwrappedBodyOf = (parsed: unknown): unknown => {
  if (typeof parsed !== 'object' || parsed === null) return parsed
  const keys = Object.keys(parsed)
  if (keys.length !== 1 || keys[0] !== WRAPPED_KEY) return parsed
  const encoded: unknown = Reflect.get(parsed, WRAPPED_KEY)
  if (typeof encoded !== 'string') return parsed
  return JSON.parse(utf8OfBase64(encoded))
}
