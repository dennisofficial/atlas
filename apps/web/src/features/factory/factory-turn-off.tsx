'use client'

import { useState } from 'react'

import { FACTORY_TURN_OFF_CONFIRM } from '@dltech/atlas-client/factory'
import { Button } from '@dltech/atlas-ui/components/button'

import { LibraryConfirmDialog } from '@/features/settings/parts/library-confirm-dialog'

export function FactoryTurnOff({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="me-auto text-destructive max-md:min-h-11"
        disabled={busy}
        onClick={() => setAsking(true)}
      >
        Turn off factory
      </Button>
      <LibraryConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={FACTORY_TURN_OFF_CONFIRM.title}
        description={FACTORY_TURN_OFF_CONFIRM.description}
        confirmLabel={FACTORY_TURN_OFF_CONFIRM.confirmLabel}
        onConfirm={onConfirm}
      />
    </>
  )
}
