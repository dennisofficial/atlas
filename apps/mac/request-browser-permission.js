export async function requestBrowserPermission({ dialog, win, origin, permission }) {
  const options = {
    type: 'question',
    buttons: ['Block', 'Allow'],
    defaultId: 0,
    cancelId: 0,
    message: `Allow ${permission} access for ${origin}?`,
    detail: 'This website runs in the browser panel. Blocking leaves the page usable without it.',
  }
  const answer =
    win === undefined
      ? await dialog.showMessageBox(options)
      : await dialog.showMessageBox(win, options)
  return answer.response === 1
}
