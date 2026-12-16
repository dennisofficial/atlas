import { useCallback, useEffect, useRef, useState } from 'react'
import type { SearchIndex } from './engine'
import { loadIndex } from './shared'
import type { SearchEntry } from './types'

export type DocsSearch = {
  query: string
  results: SearchEntry[]
  loading: boolean
  error: boolean
  setQuery: (value: string) => void
  prepare: () => void
  clear: () => void
}

type Hold = { current: boolean }

export type DocsSearchOptions = {
  initial?: SearchEntry[]
  hold?: Hold
  load?: () => Promise<SearchIndex>
}

export function useDocsSearch({
  initial = [],
  hold,
  load = loadIndex,
}: DocsSearchOptions = {}): DocsSearch {
  const [query, setQueryState] = useState('')
  const [results, setResults] = useState<SearchEntry[]>(initial)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const index = useRef<SearchIndex | null>(null)
  const pending = useRef<Promise<void> | null>(null)
  const initialRef = useRef(initial)
  initialRef.current = initial

  const prepare = useCallback(() => {
    setError(false)
    if (index.current !== null) {
      index.current.warm()
      setLoading(false)
      return
    }
    if (pending.current !== null) return
    setLoading(true)
    pending.current = load()
      .then((built) => {
        built.warm()
        index.current = built
        setRevision((value) => value + 1)
      })
      .catch(() => setError(true))
      .finally(() => {
        pending.current = null
        setLoading(false)
      })
  }, [load])

  useEffect(() => {
    const asked = query.trim()
    if (!asked) {
      setResults(initialRef.current)
      return
    }
    const current = index.current
    if (current === null) {
      setResults([])
      return
    }
    setResults(current.search(asked))
    let cancelled = false
    current.searchMore(asked).then((merged) => {
      if (!cancelled && !(hold?.current ?? false)) setResults(merged)
    })
    return () => {
      cancelled = true
    }
  }, [query, revision, hold])

  const setQuery = useCallback(
    (value: string) => {
      setQueryState(value)
      if (value.trim()) prepare()
    },
    [prepare],
  )

  const clear = useCallback(() => setQueryState(''), [])

  return { query, results, loading, error, setQuery, prepare, clear }
}
