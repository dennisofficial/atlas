'use client'

import { type ChangeEvent, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@dltech/atlas-ui/components/button'

import { removeProjectPhoto, setProjectPhoto } from '@/features/projects/data/projects-api'
import { ProjectAvatar } from '@/features/projects/project-avatar'
import { PROJECTS_KEY } from '@/lib/cloud-keys'
import { useInvalidateCloud } from '@/lib/use-invalidate-cloud'

import { useProjectContext } from './data/project-context'
import { downscalePhoto } from './photo-canvas'
import { PHOTO_ACCEPT } from './photo-downscale'

const messageOf = (args: { error: unknown; fallback: string }): string =>
  args.error instanceof Error ? args.error.message : args.fallback

export function photoDescriptionOf(args: {
  project: { photoUrl?: string | null | undefined }
  identity: { repo: string | null; owner: string }
}): string {
  if (args.project.photoUrl) return 'Shown in the sidebar.'
  if (args.identity.repo === null) {
    return 'Shown in the sidebar. Until you add one, the first letter of the project name.'
  }
  return `Shown in the sidebar. Until you add one, the GitHub avatar of ${args.identity.owner}.`
}

export function ProjectPhotoControl({ name }: { name: string }) {
  const { project, identity, reload } = useProjectContext()
  const invalidateCloud = useInvalidateCloud()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const run = async (args: { action: () => Promise<unknown>; fallback: string }) => {
    setBusy(true)
    try {
      await args.action()
      reload()
      await invalidateCloud([PROJECTS_KEY])
    } catch (error) {
      toast.error(messageOf({ error, fallback: args.fallback }))
    } finally {
      setBusy(false)
    }
  }

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file === undefined) return
    void run({
      action: async () =>
        setProjectPhoto({ projectId: project.id, data: await downscalePhoto(file) }),
      fallback: 'Could not change the photo',
    })
  }
  const handleChoose = () => input.current?.click()
  const handleRemove = () =>
    void run({
      action: () => removeProjectPhoto(project.id),
      fallback: 'Could not remove the photo',
    })

  return (
    <div className="flex items-center gap-2">
      <ProjectAvatar name={name} repo={identity.repo} photoUrl={project.photoUrl} />
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        className="hidden"
        aria-label="Project photo file"
        onChange={handleFile}
      />
      <Button variant="outline" size="sm" disabled={busy} onClick={handleChoose}>
        Change photo
      </Button>
      {project.photoUrl ? (
        <Button variant="ghost" size="sm" disabled={busy} onClick={handleRemove}>
          Remove
        </Button>
      ) : null}
    </div>
  )
}
