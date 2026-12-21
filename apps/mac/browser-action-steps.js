import { clickAt, clickHeadOf, clickSettingsOf, hoverAt } from './browser-action-click.js'
import { dragSourceOf, dragTo } from './browser-action-drag.js'
import { historyAction } from './browser-action-history.js'
import { clearText, insertText, pointOf, scrollBy, typeText } from './browser-action-input.js'
import { pressKey } from './browser-action-keys.js'
import { navigateTo } from './browser-action-navigate.js'
import { delay, hostOf } from './browser-action-page.js'
import {
  focusRef,
  refPointOf,
  refValueOf,
  scrollRefIntoView,
  selectRefOption,
} from './browser-action-refs.js'
import {
  messageAfterAction,
  navigationWatch,
  newDocumentOf,
  withObserved,
} from './browser-action-settle.js'
import { baselineOf } from './browser-snapshot.js'
import { uploadAction } from './browser-action-upload.js'
import { waitAction } from './browser-action-wait.js'

export const safeUrlOf = (webContents) => {
  try {
    return webContents.getURL?.() ?? ''
  } catch {
    return ''
  }
}

const refOf = (value) => {
  if (typeof value !== 'string' || value.trim() === '') return undefined
  return value.trim().replace(/^@/, '')
}

const targetRefOf = (input) => refOf(input?.ref)

const refPointFor = async ({ webContents, ref, signal }) =>
  ref === undefined ? undefined : await refPointOf({ webContents, ref, signal })

const targetInputOf = ({ input, point }) =>
  point === undefined ? input : { ...input, x: point.x, y: point.y, input: point.input }

const watched = async ({ webContents, run }) => {
  const watch = navigationWatch({ webContents })
  try {
    return await run(watch)
  } finally {
    watch.release()
  }
}

export const clickAction = ({ webContents, input, signal, onPointer, animate, observe }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const ref = targetRefOf(input)
      const point = await refPointFor({ webContents, ref, signal })
      const aim =
        ref === undefined
          ? undefined
          : () => refPointOf({ webContents, ref, signal, keepScroll: true })
      const outcome = await clickAt({
        webContents,
        input: targetInputOf({ input, point }),
        signal,
        onPointer,
        animate,
        aim,
      })
      const head = clickHeadOf({
        ref,
        describe: point?.describe,
        point: outcome.point,
        ...clickSettingsOf(input),
      })
      return {
        message: await messageAfterAction({ webContents, signal, head, before, watch, observe }),
      }
    },
  })

export const hoverAction = async ({ webContents, input, signal, onPointer, animate }) => {
  const ref = targetRefOf(input)
  const point = await refPointFor({ webContents, ref, signal })
  const outcome = await hoverAt({
    webContents,
    input: targetInputOf({ input, point }),
    signal,
    onPointer,
    animate,
  })
  const head =
    point === undefined
      ? `Moved to ${Math.round(outcome.point.x)}, ${Math.round(outcome.point.y)}.`
      : `Hovered ${ref} (${point.describe}).`
  return { message: head }
}

export const fillAction = ({ webContents, input, signal, observe }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const ref = targetRefOf(input)
      if (ref !== undefined) webContents.focus?.()
      const focus = await focusRef({ webContents, ref, signal, select: true })
      const text = typeof input?.text === 'string' ? input.text : ''
      if (text === '') await clearText({ webContents, input: focus.input })
      else await insertText({ webContents, text, input: focus.input })
      let field = await refValueOf({ webContents, ref, signal, limit: 40 })
      for (let attempt = 0; attempt < 10 && field.length !== text.length; attempt += 1) {
        await delay(20, signal)
        field = await refValueOf({ webContents, ref, signal, limit: 40 })
      }
      const head = field.password
        ? `Filled ${ref} (password, ${field.length} characters).`
        : `Filled ${ref}: value="${field.value}".`
      return {
        message: await messageAfterAction({ webContents, signal, head, before, watch, observe }),
      }
    },
  })

export const typeAction = ({ webContents, input, signal, observe }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const head = await typeText({ webContents, input, signal })
      return {
        message: await messageAfterAction({
          webContents,
          signal,
          head: `${head}.`,
          before,
          watch,
          observe,
        }),
      }
    },
  })

export const selectAction = ({ webContents, input, signal, observe }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const text = typeof input?.text === 'string' ? input.text : ''
      const ref = targetRefOf(input)
      const chosen = await selectRefOption({ webContents, ref, text, signal })
      const head = `Selected "${chosen.label}" in ${ref}.`
      return {
        message: await messageAfterAction({ webContents, signal, head, before, watch, observe }),
      }
    },
  })

export const pressAction = ({ webContents, input, signal, observe }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const head = await pressKey({ webContents, input, signal })
      return {
        message: await messageAfterAction({
          webContents,
          signal,
          head: `${head}.`,
          before,
          watch,
          observe,
        }),
      }
    },
  })

const pointNameOf = ({ ref, point }) =>
  ref === undefined
    ? `${Math.round(point.x)}, ${Math.round(point.y)}`
    : `${ref} (${point.describe ?? 'element'})`

export const dragAction = ({ webContents, input, signal, onPointer, animate, observe }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const fromRef = targetRefOf(input)
      const toRef = refOf(input?.toRef)
      const from =
        fromRef === undefined
          ? { ...(await pointOf({ webContents, x: input?.x, y: input?.y, signal })) }
          : await refPointOf({ webContents, ref: fromRef, signal })
      const to =
        toRef === undefined
          ? { ...(await pointOf({ webContents, x: input?.toX, y: input?.toY, signal })) }
          : await refPointOf({ webContents, ref: toRef, signal })
      await dragTo({
        webContents,
        from,
        to,
        signal,
        onPointer,
        animate,
        draggable: await dragSourceOf({ webContents, ref: fromRef, point: from, signal }),
      })
      const head = `Dragged ${pointNameOf({ ref: fromRef, point: from })} to ${pointNameOf({ ref: toRef, point: to })}.`
      return {
        message: await messageAfterAction({ webContents, signal, head, before, watch, observe }),
      }
    },
  })

export const scrollAction = async ({ webContents, input, signal, onPointer, animate }) => {
  const ref = targetRefOf(input)
  if (ref !== undefined) {
    const at = await scrollRefIntoView({ webContents, ref, signal })
    return { message: `Scrolled to ${at.y}.` }
  }
  const outcome = await scrollBy({ webContents, input, signal, onPointer, animate })
  return { message: outcome.message }
}

export const navigateAction = async ({ webContents, input, signal, observe }) => {
  await navigateTo({ webContents, input, signal })
  const message = await newDocumentOf({ webContents, signal })
  return { message: withObserved({ webContents, observe, message }) }
}

export const historyStep = async ({ webContents, input, signal, observe }) => {
  const outcome = await historyAction({ webContents, input, signal })
  return { message: withObserved({ webContents, observe, message: outcome.message }) }
}

export const closeAction = async ({ webContents, closeTab }) => {
  const host = hostOf(safeUrlOf(webContents))
  await closeTab()
  return { message: host === '' ? 'Closed the tab.' : `Closed the tab (${host}).` }
}

export const waitStep = ({ webContents, input, signal, observe }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const outcome = await waitAction({ webContents, input, signal })
      return {
        message: await messageAfterAction({
          webContents,
          signal,
          head: outcome.message,
          before,
          watch,
          observe,
        }),
      }
    },
  })

export const uploadStep = ({ webContents, input, signal, onPointer, animate, observe, files }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const outcome = await uploadAction({ webContents, input, files, signal, onPointer, animate })
      return {
        message: await messageAfterAction({
          webContents,
          signal,
          head: outcome.message,
          before,
          watch,
          observe,
        }),
      }
    },
  })
