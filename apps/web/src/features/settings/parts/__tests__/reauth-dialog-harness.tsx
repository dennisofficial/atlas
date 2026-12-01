import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { act, useState } from 'react'
import { mock } from 'bun:test'
import type { Root } from 'react-dom/client'

import type {
  IdentityConfirmationInput,
  IdentityConfirmationMethods,
} from '@dltech/atlas-client/settings'

export type { IdentityConfirmationInput, IdentityConfirmationMethods }

type Confirmation = {
  methods: () => Promise<IdentityConfirmationMethods>
  sendEmailCode: () => Promise<void>
  confirm: (input: IdentityConfirmationInput) => Promise<void>
}

export const methodsDefault: IdentityConfirmationMethods = {
  password: true,
  emailCode: true,
  email: 'dennis@byatlas.io',
}

const defaultConfirmation = (): Confirmation => ({
  methods: async () => methodsDefault,
  sendEmailCode: async () => undefined,
  confirm: async () => undefined,
})

export const confirmation: Confirmation = defaultConfirmation()

export const observed: { openChanges: boolean[]; confirmedCount: number } = {
  openChanges: [],
  confirmedCount: 0,
}

let root: Root | null = null
let container: HTMLDivElement | null = null
let setDialogOpen: (open: boolean) => void = () => undefined

export const flush = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve()
  })
}

export const mount = async (): Promise<void> => {
  const { createRoot } = await import('react-dom/client')
  const { ReauthDialog } = await import('../reauth-dialog')
  const Harness = () => {
    const [open, setOpen] = useState(true)
    setDialogOpen = setOpen
    return (
      <ReauthDialog
        open={open}
        onOpenChange={(next) => {
          observed.openChanges.push(next)
          setOpen(next)
        }}
        onConfirmed={() => {
          observed.confirmedCount += 1
        }}
      />
    )
  }
  container = document.createElement('div')
  document.body.append(container)
  const mounted = createRoot(container)
  root = mounted
  await act(async () => mounted.render(<Harness />))
  await flush()
}

export const unmount = async (): Promise<void> => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
  document.body.innerHTML = ''
}

export const inputNamed = (id: string): HTMLInputElement | null =>
  document.querySelector<HTMLInputElement>(`#${id}`)

export const buttonNamed = (name: string): Element | undefined =>
  [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === name)

export const click = async (element: Element | null | undefined): Promise<void> => {
  if (element === null || element === undefined) throw new Error('missing element to click')
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await flush()
}

export const typeInto = async ({
  element,
  value,
}: {
  element: HTMLInputElement
  value: string
}): Promise<void> => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  await act(async () => {
    setter?.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

export const submit = async (): Promise<void> => {
  const form = document.querySelector('form')
  if (form === null) throw new Error('no form to submit')
  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  await flush()
}

export const openDialog = async (): Promise<void> => {
  await act(async () => setDialogOpen(true))
  await flush()
}

export const closeDialog = async (): Promise<void> => {
  await act(async () => setDialogOpen(false))
  await flush()
}

export const deferred = <T,>(): {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (error: Error) => void
} => {
  let resolve: (value: T) => void = () => undefined
  let reject: (error: Error) => void = () => undefined
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

export type DialogHooks = {
  beforeAll: () => void
  afterAll: () => Promise<void>
  beforeEach: () => void
  afterEach: () => Promise<void>
}

export const installReauthDialog = async (): Promise<DialogHooks> => {
  const realApiClient = { ...(await import('@/lib/api-client')) }

  mock.module('@/lib/api-client', () => ({
    api: {
      get identityConfirmation() {
        return {
          methods: { query: () => confirmation.methods() },
          sendEmailCode: { mutate: () => confirmation.sendEmailCode() },
          confirm: { mutate: (input: IdentityConfirmationInput) => confirmation.confirm(input) },
        }
      },
    },
  }))

  return {
    beforeAll: () => {
      registerDom('https://byatlas.io/settings/secrets')
      globalThis.IS_REACT_ACT_ENVIRONMENT = true
    },
    afterAll: async () => {
      mock.module('@/lib/api-client', () => realApiClient)
      await unregisterDom()
    },
    beforeEach: () => {
      Object.assign(confirmation, defaultConfirmation())
      observed.openChanges = []
      observed.confirmedCount = 0
    },
    afterEach: unmount,
  }
}
