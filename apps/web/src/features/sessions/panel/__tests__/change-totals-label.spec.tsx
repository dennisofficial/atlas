import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { EChangeFileStatus, type SessionChangesOutput } from '@dltech/atlas-protocol'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

const answer: { current: SessionChangesOutput | undefined } = { current: undefined }

const realChangesApi = { ...(await import('@/features/sessions/changes/changes-api')) }

mock.module('@/features/sessions/changes/changes-api', () => ({
  fetchChanges: async () => answer.current ?? { checkouts: [] },
}))

const { CheckoutChoiceProvider, useCheckoutChoice } = await import(
  '../../checkouts/checkout-choice-context'
)
const { ChangeTotalsLabel } = await import('../change-totals-label')

const checkout = (
  overrides: Partial<SessionChangesOutput['checkouts'][number]> = {},
): SessionChangesOutput['checkouts'][number] => ({
  checkoutId: 'co-1',
  repo: 'owner/atlas',
  worktreePath: '/work/a',
  base: 'main',
  updatedAt: 1,
  files: [],
  ...overrides,
})

const file = (overrides: Record<string, unknown> = {}) => ({
  path: 'src/app.ts',
  oldPath: null,
  status: EChangeFileStatus.Modified,
  additions: 1,
  deletions: 1,
  binary: false,
  size: 8,
  baseHash: 'base',
  currentHash: 'old',
  ...overrides,
})

function Picker() {
  const { options, select } = useCheckoutChoice()
  return (
    <div>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          data-pick={option.id}
          onClick={() => select(option.id)}
        >
          {option.id}
        </button>
      ))}
    </div>
  )
}

const renderLabel = async (args: { withFiles?: boolean; picker?: boolean }) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  roots.add(root)
  await act(async () =>
    root.render(
      <CheckoutChoiceProvider sessionId="ses-1" status={undefined} currentWorktreePath="/work/a">
        {args.picker ? <Picker /> : null}
        <ChangeTotalsLabel withFiles={args.withFiles} />
      </CheckoutChoiceProvider>,
    ),
  )
  await settle()
  return { container }
}

const roots = new Set<Root>()

const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60))
    })
  }
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('@/features/sessions/changes/changes-api', () => realChangesApi)
  await unregisterDom()
})

beforeEach(() => {
  answer.current = { checkouts: [checkout({ files: [file()] })] }
  window.localStorage.clear()
})

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
  window.localStorage.clear()
})

const totalsOf = (container: HTMLElement) =>
  container.querySelector('[data-change-totals]')?.textContent ?? null

describe('ChangeTotalsLabel zero terms', () => {
  it('shows only the added side when nothing was removed', async () => {
    answer.current = { checkouts: [checkout({ files: [file({ additions: 4, deletions: 0 })] })] }
    const { container } = await renderLabel({})

    expect(totalsOf(container)).toContain('+4')
    expect(totalsOf(container)).not.toContain('−')
  })

  it('shows only the removed side when nothing was added', async () => {
    answer.current = { checkouts: [checkout({ files: [file({ additions: 0, deletions: 3 })] })] }
    const { container } = await renderLabel({})

    expect(totalsOf(container)).toContain('−3')
    expect(totalsOf(container)).not.toContain('+')
  })

  it('keeps the file count for a binary-only change when asked for files', async () => {
    answer.current = {
      checkouts: [
        checkout({ files: [file({ additions: 0, deletions: 0, binary: true, size: null })] }),
      ],
    }
    const { container } = await renderLabel({ withFiles: true })

    expect(totalsOf(container)).toContain('1 file')
    expect(totalsOf(container)).not.toContain('+0')
  })

  it('renders no empty wrapper for a binary-only change without file counts', async () => {
    answer.current = {
      checkouts: [
        checkout({ files: [file({ additions: 0, deletions: 0, binary: true, size: null })] }),
      ],
    }
    const { container } = await renderLabel({})

    expect(container.querySelector('[data-change-totals]')).toBeNull()
  })

  it('shows the totals of the selected checkout', async () => {
    answer.current = {
      checkouts: [
        checkout({ checkoutId: 'co-1', files: [file({ additions: 1, deletions: 1 })] }),
        checkout({
          checkoutId: 'co-2',
          worktreePath: '/work/b',
          files: [
            file({ path: 'src/b.ts', additions: 8, deletions: 0 }),
            file({ path: 'src/c.ts', additions: 0, deletions: 2 }),
          ],
        }),
      ],
    }
    const { container } = await renderLabel({ picker: true })
    expect(totalsOf(container)).toContain('+1')

    const pick = container.querySelector('[data-pick="co-2"]')
    if (!(pick instanceof HTMLButtonElement)) throw new Error('expected a checkout button')
    await act(async () => pick.click())
    await settle()

    expect(totalsOf(container)).toContain('+8')
    expect(totalsOf(container)).toContain('−2')
  })
})
