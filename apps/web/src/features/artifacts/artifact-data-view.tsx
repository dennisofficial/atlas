'use client'

import { PlusIcon, RefreshCwIcon, SearchIcon } from 'lucide-react'
import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { toast } from 'sonner'

import { filteredDataEntries } from '@dltech/atlas-client/artifacts'
import type { JsonValue } from '@dltech/atlas-core'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'
import type { ArtifactDataEntry } from '@dltech/atlas-wire/web'

import { QueryGate } from '@/features/settings/data/shared/query-gate'
import { useCloudQuery } from '@/lib/use-cloud-query'

import { ArtifactDataAddForm } from './artifact-data-add'
import { ArtifactDataEditor } from './artifact-data-editor'
import {
  ArtifactDataList,
  ArtifactDataSkeleton,
  NoArtifactData,
  NoArtifactDataMatches,
} from './artifact-data-list'
import { errorMessageOf } from './artifact-format'
import { artifactDataKeyOf, fetchArtifactData, saveArtifactDataValue } from './artifacts-api'

function ListRegion({
  entries,
  visible,
  selectedKey,
  filter,
  onSelect,
}: {
  entries: readonly ArtifactDataEntry[]
  visible: readonly ArtifactDataEntry[]
  selectedKey: string | null
  filter: string
  onSelect: (key: string) => void
}) {
  if (entries.length === 0) return null
  if (visible.length === 0) return <NoArtifactDataMatches query={filter} />
  return <ArtifactDataList entries={visible} selectedKey={selectedKey} onSelect={onSelect} />
}

export function ArtifactData({ ref }: { ref: string }) {
  const [filter, setFilter] = useState('')
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const query = useCloudQuery({ key: artifactDataKeyOf(ref), load: () => fetchArtifactData(ref) })

  const handleFilterChange = (event: ChangeEvent<HTMLInputElement>) => setFilter(event.target.value)

  const handleSelect = (key: string) => {
    setAdding(false)
    setSelectedKey(key)
  }

  const handleStartAdd = () => {
    setSelectedKey(null)
    setAdding(true)
  }

  const handleCancelAdd = () => setAdding(false)

  const handleCreate = async (args: { key: string; value: JsonValue }) => {
    setBusy(true)
    try {
      await saveArtifactDataValue({ ref, key: args.key, value: args.value })
      toast.success('Key added')
      setAdding(false)
      setFilter('')
      setSelectedKey(args.key)
      query.reload()
    } catch (error) {
      toast.error(errorMessageOf(error, 'Could not add this key'))
    } finally {
      setBusy(false)
    }
  }

  const handleDeleted = () => {
    setSelectedKey(null)
    query.reload()
  }

  return (
    <QueryGate query={query} label="artifact data" skeleton={<ArtifactDataSkeleton />}>
      {(data) => {
        const visible = filteredDataEntries({ entries: data.entries, query: filter })
        const selected = data.entries.find((candidate) => candidate.key === selectedKey) ?? null
        return (
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
            <div className="flex flex-col gap-3 md:w-64 md:shrink-0">
              <div className="flex items-center gap-1.5">
                <div className="min-w-0 flex-1">
                  <InputGroup>
                    <InputGroupAddon>
                      <SearchIcon />
                    </InputGroupAddon>
                    <InputGroupInput
                      value={filter}
                      onChange={handleFilterChange}
                      aria-label="Filter keys"
                      placeholder="Filter keys"
                      autoComplete="off"
                      spellCheck={false}
                      className="text-xs"
                    />
                  </InputGroup>
                </div>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Refresh keys"
                  title="Refresh keys"
                  onClick={query.reload}
                >
                  <RefreshCwIcon />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Add key"
                  title="Add key"
                  onClick={handleStartAdd}
                >
                  <PlusIcon />
                </Button>
              </div>
              <ListRegion
                entries={data.entries}
                visible={visible}
                selectedKey={selectedKey}
                filter={filter}
                onSelect={handleSelect}
              />
            </div>
            <div className="min-w-0 flex-1">
              {adding ? (
                <ArtifactDataAddForm
                  busy={busy}
                  onCreate={(args) => void handleCreate(args)}
                  onCancel={handleCancelAdd}
                />
              ) : null}
              {!adding && selected !== null ? (
                <ArtifactDataEditor
                  key={selected.key}
                  ref={ref}
                  entry={selected}
                  onSaved={query.reload}
                  onDeleted={handleDeleted}
                />
              ) : null}
              {!adding && selected === null && data.entries.length === 0 ? (
                <NoArtifactData />
              ) : null}
              {!adding && selected === null && data.entries.length > 0 ? (
                <div className="rounded-xl border border-border p-6 text-sm text-muted-foreground">
                  Select a key to see and edit its value.
                </div>
              ) : null}
            </div>
          </div>
        )
      }}
    </QueryGate>
  )
}
