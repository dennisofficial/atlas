'use client'

import { useState } from 'react'

export function useOpenedItem() {
  const [opened, setOpened] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  return {
    opened,
    adding,
    open: setOpened,
    close: () => setOpened(null),
    add: () => setAdding(true),
    stopAdding: () => setAdding(false),
  }
}
