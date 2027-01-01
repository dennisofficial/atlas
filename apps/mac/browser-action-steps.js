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

export const safeUrlOf = (page) => {
  try {
    return page.url() ?? ''
  } catch {
    return ''
  }
}

const refOf = (value) => {
  if (typeof value !== 'string' || value.trim() === '') return undefined
  return value.trim().replace(/^@/, '')
}

const targetRefOf = (input) => refOf(input?.ref)

const refPointFor = async ({ page, ref, signal }) =>
  ref === undefined ? undefined : await refPointOf({ page, ref, signal })

const targetInputOf = ({ input, point }) =>
  point === undefined ? input : { ...input, x: point.x, y: point.y, input: point.input }

const watched = async ({ page, run }) => {
  const watch = navigationWatch({ page })
  try {
    return await run(watch)
  } finally {
    watch.release()
  }
}

export const clickAction = ({ page, input, signal, onPointer, animate, observe }) =>
  watched({
    page,
    run: async (watch) => {
      const before = await baselineOf({ page, signal })
      const ref = targetRefOf(input)
      const point = await refPointFor({ page, ref, signal })
      const aim =
        ref === undefined ? undefined : () => refPointOf({ page, ref, signal, keepScroll: true })
      const outcome = await clickAt({
        page,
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
        message: await messageAfterAction({ page, signal, head, before, watch, observe }),
      }
    },
  })

export const hoverAction = async ({ page, input, signal, onPointer, animate }) => {
  const ref = targetRefOf(input)
  const point = await refPointFor({ page, ref, signal })
  const outcome = await hoverAt({
    page,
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

export const fillAction = ({ page, input, signal, observe }) =>
  watched({
    page,
    run: async (watch) => {
      const before = await baselineOf({ page, signal })
      const ref = targetRefOf(input)
      const focus = await focusRef({ page, ref, signal, select: true })
      const text = typeof input?.text === 'string' ? input.text : ''
      if (text === '') await clearText({ page, input: focus.input })
      else await insertText({ page, text, input: focus.input })
      let field = await refValueOf({ page, ref, signal, limit: 40 })
      for (let attempt = 0; attempt < 10 && field.length !== text.length; attempt += 1) {
        await delay(20, signal)
        field = await refValueOf({ page, ref, signal, limit: 40 })
      }
      const head = field.password
        ? `Filled ${ref} (password, ${field.length} characters).`
        : `Filled ${ref}: value="${field.value}".`
      return {
        message: await messageAfterAction({ page, signal, head, before, watch, observe }),
      }
    },
  })

export const typeAction = ({ page, input, signal, observe }) =>
  watched({
    page,
    run: async (watch) => {
      const before = await baselineOf({ page, signal })
      const head = await typeText({ page, input, signal })
      return {
        message: await messageAfterAction({
          page,
          signal,
          head: `${head}.`,
          before,
          watch,
          observe,
        }),
      }
    },
  })

export const selectAction = ({ page, input, signal, observe }) =>
  watched({
    page,
    run: async (watch) => {
      const before = await baselineOf({ page, signal })
      const text = typeof input?.text === 'string' ? input.text : ''
      const ref = targetRefOf(input)
      const chosen = await selectRefOption({ page, ref, text, signal })
      const head = `Selected "${chosen.label}" in ${ref}.`
      return {
        message: await messageAfterAction({ page, signal, head, before, watch, observe }),
      }
    },
  })

export const pressAction = ({ page, input, signal, observe }) =>
  watched({
    page,
    run: async (watch) => {
      const before = await baselineOf({ page, signal })
      const head = await pressKey({ page, input, signal })
      return {
        message: await messageAfterAction({
          page,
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

export const dragAction = ({ page, input, signal, onPointer, animate, observe }) =>
  watched({
    page,
    run: async (watch) => {
      const before = await baselineOf({ page, signal })
      const fromRef = targetRefOf(input)
      const toRef = refOf(input?.toRef)
      const from =
        fromRef === undefined
          ? { ...(await pointOf({ page, x: input?.x, y: input?.y, signal })) }
          : await refPointOf({ page, ref: fromRef, signal })
      const to =
        toRef === undefined
          ? { ...(await pointOf({ page, x: input?.toX, y: input?.toY, signal })) }
          : await refPointOf({ page, ref: toRef, signal })
      await dragTo({
        page,
        from,
        to,
        signal,
        onPointer,
        animate,
        draggable: await dragSourceOf({ page, ref: fromRef, point: from, signal }),
      })
      const head = `Dragged ${pointNameOf({ ref: fromRef, point: from })} to ${pointNameOf({ ref: toRef, point: to })}.`
      return {
        message: await messageAfterAction({ page, signal, head, before, watch, observe }),
      }
    },
  })

export const scrollAction = async ({ page, input, signal, onPointer, animate }) => {
  const ref = targetRefOf(input)
  if (ref !== undefined) {
    const at = await scrollRefIntoView({ page, ref, signal })
    return { message: `Scrolled to ${at.y}.` }
  }
  const outcome = await scrollBy({ page, input, signal, onPointer, animate })
  return { message: outcome.message }
}

export const navigateAction = async ({ page, input, signal, observe }) => {
  await navigateTo({ page, input, signal })
  const message = await newDocumentOf({ page, signal })
  return { message: withObserved({ page, observe, message }) }
}

export const historyStep = async ({ page, input, signal, observe }) => {
  const outcome = await historyAction({ page, input, signal })
  return { message: withObserved({ page, observe, message: outcome.message }) }
}

export const closeAction = async ({ page, closeTab }) => {
  const host = hostOf(safeUrlOf(page))
  await closeTab()
  return { message: host === '' ? 'Closed the tab.' : `Closed the tab (${host}).` }
}

export const waitStep = ({ page, input, signal, observe }) =>
  watched({
    page,
    run: async (watch) => {
      const before = await baselineOf({ page, signal })
      const outcome = await waitAction({ page, input, signal })
      return {
        message: await messageAfterAction({
          page,
          signal,
          head: outcome.message,
          before,
          watch,
          observe,
        }),
      }
    },
  })

export const uploadStep = ({ page, input, signal, onPointer, animate, observe, files }) =>
  watched({
    page,
    run: async (watch) => {
      const before = await baselineOf({ page, signal })
      const outcome = await uploadAction({ page, input, files, signal, onPointer, animate })
      return {
        message: await messageAfterAction({
          page,
          signal,
          head: outcome.message,
          before,
          watch,
          observe,
        }),
      }
    },
  })
