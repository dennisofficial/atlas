const APP_NAME = 'Atlas'

const TAB_COUNT = 9

export function createMenuTemplate({ dispatch, quit }) {
  const send =
    ({ action, extra = {} }) =>
    () =>
      dispatch({ action, ...extra })
  const selectTab = (index) => ({
    label: index === TAB_COUNT - 1 ? 'Last Tab' : `Tab ${index + 1}`,
    accelerator: `CmdOrCtrl+${index + 1}`,
    click: send({ action: 'select-tab', extra: { index } }),
  })
  return [
    {
      label: APP_NAME,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { label: `Quit ${APP_NAME}`, accelerator: 'CmdOrCtrl+Q', click: quit },
      ],
    },
    {
      label: 'File',
      submenu: [
        { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: send({ action: 'new-tab' }) },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: send({ action: 'close-tab' }) },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: send({ action: 'reload' }) },
        {
          label: 'Reload Ignoring Cache',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: send({ action: 'reload-ignore-cache' }),
        },
        {
          label: 'Focus Address',
          accelerator: 'CmdOrCtrl+L',
          click: send({ action: 'focus-address' }),
        },
        { type: 'separator' },
        { label: 'Back', accelerator: 'CmdOrCtrl+[', click: send({ action: 'back' }) },
        { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: send({ action: 'forward' }) },
        {
          label: 'Next Tab',
          accelerator: 'CmdOrCtrl+Shift+]',
          click: send({ action: 'next-tab' }),
        },
        {
          label: 'Previous Tab',
          accelerator: 'CmdOrCtrl+Shift+[',
          click: send({ action: 'previous-tab' }),
        },
        { type: 'separator' },
        ...Array.from({ length: TAB_COUNT }, (_, index) => selectTab(index)),
        { type: 'separator' },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', click: send({ action: 'zoom-in' }) },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: send({ action: 'zoom-out' }) },
        {
          label: 'Actual Size',
          accelerator: 'CmdOrCtrl+0',
          click: send({ action: 'zoom-reset' }),
        },
        { type: 'separator' },
        { label: 'Find', accelerator: 'CmdOrCtrl+F', click: send({ action: 'find' }) },
        { label: 'Find Next', accelerator: 'CmdOrCtrl+G', click: send({ action: 'find-next' }) },
        {
          label: 'Find Previous',
          accelerator: 'CmdOrCtrl+Shift+G',
          click: send({ action: 'find-previous' }),
        },
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
  ]
}

