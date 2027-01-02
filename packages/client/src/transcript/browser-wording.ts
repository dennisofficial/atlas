import { EBrowserAction } from '@dltech/atlas-protocol/mac-link'

import { records, str, strings } from '@dltech/atlas-tool-view'

export type Wording = { done: string; under: string; failed: string }

export const WAITING = 'Waiting for the browser'

export const WAITING_IN_SANDBOX = 'Waiting for the sandbox'

export const OPENED_WHILE_MAC_AWAY = 'Opened a tab, Mac away'

export const STOPPED = 'Did not finish'

export const BROWSER_TITLE = 'Browser'

export const SANDBOX_TITLE = 'Sandbox'

export const SANDBOX_BROWSER_TITLE = 'Sandbox browser'

const WORDING: Record<EBrowserAction, Wording> = {
  [EBrowserAction.Tabs]: {
    done: 'Listed the open tabs',
    under: 'Listing the open tabs',
    failed: 'Could not list the tabs',
  },
  [EBrowserAction.Open]: {
    done: 'Opened a tab',
    under: 'Opening a tab',
    failed: 'Could not open a tab',
  },
  [EBrowserAction.Snapshot]: {
    done: 'Read the page',
    under: 'Reading the page',
    failed: 'Could not read the page',
  },
  [EBrowserAction.Inspect]: {
    done: 'Read the page',
    under: 'Reading the page',
    failed: 'Could not read the page',
  },
  [EBrowserAction.Read]: {
    done: 'Read the text',
    under: 'Reading the text',
    failed: 'Could not read the text',
  },
  [EBrowserAction.Screenshot]: {
    done: 'Took a screenshot',
    under: 'Taking a screenshot',
    failed: 'Could not take a screenshot',
  },
  [EBrowserAction.Navigate]: {
    done: 'Opened the page',
    under: 'Opening the page',
    failed: 'Could not open the page',
  },
  [EBrowserAction.Click]: { done: 'Clicked', under: 'Clicking', failed: 'Could not click' },
  [EBrowserAction.Hover]: { done: 'Hovered', under: 'Hovering', failed: 'Could not hover' },
  [EBrowserAction.Fill]: {
    done: 'Filled a field',
    under: 'Filling a field',
    failed: 'Could not fill the field',
  },
  [EBrowserAction.Type]: { done: 'Typed', under: 'Typing', failed: 'Could not type' },
  [EBrowserAction.Select]: {
    done: 'Chose an option',
    under: 'Choosing an option',
    failed: 'Could not choose the option',
  },
  [EBrowserAction.Press]: {
    done: 'Pressed a key',
    under: 'Pressing a key',
    failed: 'Could not press the key',
  },
  [EBrowserAction.Scroll]: { done: 'Scrolled', under: 'Scrolling', failed: 'Could not scroll' },
  [EBrowserAction.Back]: { done: 'Went back', under: 'Going back', failed: 'Could not go back' },
  [EBrowserAction.Forward]: {
    done: 'Went forward',
    under: 'Going forward',
    failed: 'Could not go forward',
  },
  [EBrowserAction.Reload]: {
    done: 'Reloaded the page',
    under: 'Reloading the page',
    failed: 'Could not reload the page',
  },
  [EBrowserAction.Close]: {
    done: 'Closed the tab',
    under: 'Closing the tab',
    failed: 'Could not close the tab',
  },
  [EBrowserAction.Wait]: { done: 'Waited', under: 'Waiting', failed: 'The wait timed out' },
  [EBrowserAction.Eval]: {
    done: 'Ran a script',
    under: 'Running a script',
    failed: 'Could not run the script',
  },
  [EBrowserAction.Console]: {
    done: 'Read the console',
    under: 'Reading the console',
    failed: 'Could not read the console',
  },
  [EBrowserAction.Network]: {
    done: 'Read the network requests',
    under: 'Reading the network requests',
    failed: 'Could not read the network requests',
  },
  [EBrowserAction.Dialog]: {
    done: 'Answered a dialog',
    under: 'Answering a dialog',
    failed: 'Could not answer the dialog',
  },
  [EBrowserAction.Upload]: {
    done: 'Uploaded a file',
    under: 'Uploading a file',
    failed: 'Could not upload the file',
  },
  [EBrowserAction.Drag]: { done: 'Dragged', under: 'Dragging', failed: 'Could not drag' },
  [EBrowserAction.Batch]: {
    done: 'Ran the steps',
    under: 'Running the steps',
    failed: 'The steps failed',
  },
  [EBrowserAction.CopySignIns]: {
    done: 'Copied sign-ins',
    under: 'Copying sign-ins',
    failed: 'Could not copy sign-ins',
  },
  [EBrowserAction.ApplySignIns]: {
    done: 'Applied sign-ins',
    under: 'Applying sign-ins',
    failed: 'Could not apply sign-ins',
  },
}

const UNKNOWN: Wording = {
  done: 'Used the browser',
  under: 'Using the browser',
  failed: 'The browser call failed',
}

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

const namesOf = ({
  input,
  key,
  fallback,
}: {
  input: Record<string, unknown>
  key: string
  fallback: string
}): string => {
  const names = strings(input[key]).map(nameOf)
  if (names.length === 0) return fallback
  if (names.length <= 2) return names.join(', ')
  return `${names[0]} and ${names.length - 1} more`
}

const waitWording = (input: Record<string, unknown>): Wording => {
  const target =
    input.networkIdle === true
      ? ' for the network'
      : str(input.text) !== undefined
        ? ' for text'
        : str(input.ref) !== undefined ||
            str(input.role) !== undefined ||
            str(input.name) !== undefined
          ? ' for an element to leave'
          : str(input.urlIncludes) !== undefined
            ? ' for the URL'
            : ''
  return {
    done: `Waited${target}`,
    under: `Waiting${target}`,
    failed: `The wait${target} failed`,
  }
}

const uploadWording = (input: Record<string, unknown>): Wording => {
  const what = namesOf({ input, key: 'paths', fallback: 'a file' })
  return {
    done: `Uploaded ${what}`,
    under: `Uploading ${what}`,
    failed: `Could not upload ${what}`,
  }
}

const batchWording = (input: Record<string, unknown>): Wording => {
  const count = records(input.steps).length
  const steps = `${count} ${count === 1 ? 'step' : 'steps'}`
  return {
    done: `Ran ${steps}`,
    under: `Running ${steps}`,
    failed: `Stopped partway through ${steps}`,
  }
}

export const wordingOf = (input: Record<string, unknown>): Wording => {
  const action = str(input.action) ?? ''
  if (action === EBrowserAction.Wait) return waitWording(input)
  if (action === EBrowserAction.Upload) return uploadWording(input)
  if (action === EBrowserAction.Batch) return batchWording(input)
  return (WORDING as Record<string, Wording>)[action] ?? UNKNOWN
}
