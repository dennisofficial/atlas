export enum EBrowserFault {
  NoAnswer = 'no-answer',
  Unreadable = 'unreadable',
  Offline = 'offline',
  Interrupted = 'interrupted',
  NoTab = 'no-tab',
  NoMatch = 'no-match',
  Ambiguous = 'ambiguous',
  NotClickable = 'not-clickable',
  Timeout = 'timeout',
  Dialog = 'dialog',
  Script = 'script',
  Load = 'load',
  InvalidRequest = 'invalid-request',
  Other = 'other',
}

const PATTERNS: readonly (readonly [EBrowserFault, RegExp])[] = [
  [EBrowserFault.NoAnswer, /^The Mac (did not answer|could not run)|did not answer the action/],
  [EBrowserFault.Unreadable, /^The Mac sent a browser result|sent a browser reply that/],
  [EBrowserFault.Offline, /^the Atlas Mac app (is not connected|could not open)/],
  [
    EBrowserFault.Interrupted,
    /^the browser action was interrupted|^the Browser pane closed|^Cancelled|cancelled$|taken over/,
  ],
  [EBrowserFault.NoTab, /^(That|The) browser tab /],
  [EBrowserFault.NoMatch, /^Nothing on the page matches/],
  [EBrowserFault.Ambiguous, /^Several controls match/],
  [EBrowserFault.NotClickable, /^Ref e\d+ (is covered|has no visible area)/],
  [EBrowserFault.NotClickable, /^That option is in a native select/],
  [EBrowserFault.Timeout, /^Timed out after|not run: the batch ran out of time|answer in time$/],
  [EBrowserFault.Dialog, /^An? \w+ dialog is open/],
  [EBrowserFault.Script, /^Eval threw|could not run the script$/],
  [EBrowserFault.Load, /^The page (did not finish loading|could not be loaded)/],
  [EBrowserFault.InvalidRequest, /^Invalid browser request/],
]

const FAILED_STEP = /^Step \d+ failed: /

const lastStepOf = (message: string): string => {
  const step = message.split('\n').findLast((line) => /^Step \d+ (failed|not run): /.test(line))
  return (step ?? message).replace(FAILED_STEP, '')
}

export const browserFaultOf = (message: string): EBrowserFault => {
  const reason = lastStepOf(message)
  return PATTERNS.find(([, pattern]) => pattern.test(reason))?.[0] ?? EBrowserFault.Other
}
