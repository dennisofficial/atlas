import { projectInitialOf, projectPictureUrlOf } from '@dltech/atlas-client/session'
import { Avatar, AvatarFallback, AvatarImage } from '@dltech/atlas-ui/components/avatar'
import { cn } from '@dltech/atlas-ui/lib/utils'

const AVATAR_PIXELS = 80

export function ProjectAvatar({
  name,
  repo,
  photoUrl,
  size = 'default',
  className,
}: {
  name: string
  repo: string | null
  photoUrl: string | null | undefined
  size?: 'default' | 'xs' | 'sm' | 'lg'
  className?: string
}) {
  const src = projectPictureUrlOf({ photoUrl, repo, pixels: AVATAR_PIXELS })
  return (
    <Avatar size={size} aria-hidden className={cn('rounded-md after:rounded-md', className)}>
      {src ? <AvatarImage src={src} alt="" className="rounded-md" /> : null}
      <AvatarFallback className="rounded-md font-semibold text-foreground uppercase">
        {projectInitialOf(name)}
      </AvatarFallback>
    </Avatar>
  )
}
