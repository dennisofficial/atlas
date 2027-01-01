import { EDataSource, EJobKind } from '@dltech/atlas-core'
import type { FactoryView } from '@dltech/atlas-protocol'

import { factoryJobFixture } from './factory-fixtures'
import { storyView } from './factory-story-data'
import { dependenciesJob, simplifyJob, STORY_JOBS, testHealthJob } from './factory-story-jobs'

const databaseJob = factoryJobFixture({
  kind: EJobKind.Database,
  name: 'Database health',
  cron: '0 10 * * 1',
})

export const missingSourceView = (): FactoryView =>
  storyView({
    jobs: [...STORY_JOBS, databaseJob],
    missingSources: [EDataSource.Posthog, EDataSource.Planetscale],
  })

export const otherZoneView = (): FactoryView =>
  storyView({
    jobs: [
      testHealthJob,
      {
        ...dependenciesJob,
        routine: { ...dependenciesJob.routine, timezone: 'Europe/Berlin' },
      },
      simplifyJob,
    ],
  })

const changedElsewhereView = (): FactoryView =>
  storyView({
    openWorkLimit: 9,
    jobs: [
      { ...testHealthJob, routine: { ...testHealthJob.routine, cron: '0 6 * * *' } },
      dependenciesJob,
      simplifyJob,
    ],
  })

const otherDevice = { saved: false }

export const startOtherDeviceStory = (): (() => FactoryView) => {
  otherDevice.saved = false
  return () => (otherDevice.saved ? changedElsewhereView() : storyView())
}

const pause = (): Promise<void> => new Promise<void>((done) => setTimeout(done, 50))

const inputIn = async (root: ParentNode, selector: string): Promise<HTMLInputElement> => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const found = root.querySelector<HTMLInputElement>(selector)
    if (found !== null) return found
    await pause()
  }
  throw new Error(`no input for ${selector}`)
}

const typeInto = async (args: { root: ParentNode; selector: string; value: string }) => {
  const input = await inputIn(args.root, args.selector)
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, args.value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await pause()
}

export const playSaveOnOtherDevice = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const root = canvasElement
  await typeInto({ root, selector: 'input[type="number"]', value: '5' })
  await typeInto({ root, selector: '[aria-label="Test health start time"]', value: '09:00' })
  otherDevice.saved = true
  window.dispatchEvent(new Event('visibilitychange'))
}
