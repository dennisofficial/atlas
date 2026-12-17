export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export const refOf = (message, pattern) => {
  const match = new RegExp(pattern).exec(message)
  if (match === null) throw new Error(`snapshot did not list ${pattern}`)
  return match[1]
}

export const valueOf = (webContents, script) => webContents.executeJavaScript(script, true)

export const waitUntil = async ({ webContents, script, accept, attempts = 50 }) => {
  let value = await valueOf(webContents, script)
  for (let attempt = 1; attempt < attempts && !accept(value); attempt += 1) {
    await sleep(40)
    value = await valueOf(webContents, script)
  }
  return value
}
