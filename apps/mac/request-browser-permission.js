export async function requestBrowserPermission({ dialog, win, origin, permission }) {
  const options = {
    type: 'question',
    buttons: ['Block', 'Allow'],
    defaultId: 0,
    cancelId: 0,
    message:
      permission === 'media'
        ? `Allow ${origin} to use the camera and microphone?`
        : `Allow ${permission} access for ${origin}?`,
    detail:
      'Atlas remembers your choice for this site in this browser profile. You can change it in Site permissions.',
  }
  const answer =
    win === undefined
      ? await dialog.showMessageBox(options)
      : await dialog.showMessageBox(win, options)
  return answer.response === 1
}
