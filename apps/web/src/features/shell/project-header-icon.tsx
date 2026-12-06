import { FolderGit2, FolderX } from 'lucide-react'

import { Avatar, AvatarFallback, AvatarImage } from '@dltech/atlas-ui/components/avatar'
import type { Project } from '@dltech/atlas-wire/web'

const ICON_CLASS = 'size-4 shrink-0 text-muted-foreground'

export function ProjectHeaderIcon({ project }: { project: Project | null }) {
  if (project === null) return <FolderX aria-hidden className={ICON_CLASS} />
  if (!project.photoUrl) return <FolderGit2 aria-hidden className={ICON_CLASS} />
  return (
    <Avatar aria-hidden className="size-5 rounded-md after:rounded-md">
      <AvatarImage src={project.photoUrl} alt="" draggable={false} className="rounded-md" />
      <AvatarFallback className="rounded-md bg-transparent">
        <FolderGit2 className={ICON_CLASS} />
      </AvatarFallback>
    </Avatar>
  )
}
