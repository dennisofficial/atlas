import type { FoldCase } from '../checkpoint/key/fold-case'
import { foldKeyOver, type FoldSubject, type IgnoredPath } from '../checkpoint/key/fold-key'
import type { Sha256Hex } from '../checkpoint/codec'
import type { PluginViewFold } from './plugin-view'
import { initialSessionViewState, stepSessionViewWith, type SessionViewState } from './session-view'

export const SESSION_VIEW_ADVANCED_BY_EVERY_EVENT: readonly IgnoredPath[] = [
  ['at'],
  ['facts', 'firstSeq'],
]

const subjectOf = (views: readonly PluginViewFold[]): FoldSubject<SessionViewState> => ({
  initial: initialSessionViewState,
  fold: ({ state, events }) =>
    events.reduce((folded, event) => stepSessionViewWith({ state: folded, views, event }), state),
  ignored: SESSION_VIEW_ADVANCED_BY_EVERY_EVENT,
})

export const sessionViewKeyOf = (args: {
  views: readonly PluginViewFold[]
  corpus?: readonly FoldCase[] | undefined
  sha256?: Sha256Hex | undefined
}): string => foldKeyOver({ ...args, subject: subjectOf(args.views) })
