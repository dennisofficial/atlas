import type { Db } from '@dltech/atlas-db'

import type { ProjectPhotoService } from './project-photo-service'

export type ProjectPhotoView = { ownerUserId: string; photoUrl: string | null }

export type ProjectPhotoPort = {
  projectOf(projectId: string): Promise<ProjectPhotoView | null>
  set(args: { projectId: string; bytes: Uint8Array }): Promise<{ photoUrl: string }>
  remove(args: { projectId: string }): Promise<void>
}

export const projectPhotoPortOf = (args: {
  db: Db
  service: ProjectPhotoService
}): ProjectPhotoPort => ({
  projectOf: async (projectId) => {
    const row = await args.db.orm.public.Project.select('ownerUserId', 'photoFile').first({
      id: projectId,
    })
    if (row === null) return null
    return { ownerUserId: row.ownerUserId, photoUrl: args.service.urlOf(row.photoFile) }
  },
  set: (input) => args.service.set(input),
  remove: (input) => args.service.remove(input),
})
