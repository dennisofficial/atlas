'use client'

import Link from 'next/link'
import { LayersIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import { CardRow } from '@dltech/atlas-ui/components/card'
import type { TInheritedInstruction } from '@dltech/atlas-client/settings'

import { SettingsSection } from '../settings-layout'

export function InheritedInstructionsSection({
  layers,
  description,
}: {
  layers: readonly TInheritedInstruction[]
  description: string
}) {
  if (layers.length === 0) return null
  return (
    <SettingsSection title="Inherited" description={description}>
      {layers.map((layer) => (
        <CardRow key={layer.href}>
          <div>
            <Button
              variant="outline"
              size="row"
              className="text-link"
              nativeButton={false}
              render={<Link href={layer.href} />}
            >
              <LayersIcon data-icon="inline-start" />
              {layer.label}
            </Button>
          </div>
          <div className="max-h-64 overflow-auto font-mono text-xs whitespace-pre-wrap text-muted-foreground">
            {layer.text}
          </div>
        </CardRow>
      ))}
    </SettingsSection>
  )
}
