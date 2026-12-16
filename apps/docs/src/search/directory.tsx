'use client'

import type { SearchEntry } from './types'
import { SearchPanel } from './search-panel'

export function Directory({ tasks }: { tasks: SearchEntry[] }) {
  return (
    <main className="mx-auto max-w-3xl px-5 pt-10 sm:pt-16">
      <h1 className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">
        What do you want to do?
      </h1>
      <SearchPanel variant="directory" tasks={tasks} />
    </main>
  )
}
