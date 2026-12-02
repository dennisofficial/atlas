import { Injectable } from '@nestjs/common'
import { db } from '@dltech/atlas-db'

import { scopedSettingsOf } from '../../../agent'

export abstract class ProjectAccess {
  abstract ownerOf(args: { projectId: string }): Promise<string | undefined>
  abstract settingsOf(args: {
    userId: string
    projectId: string | null
  }): Promise<ReadonlyMap<string, string>>
}

@Injectable()
export class DbProjectAccess extends ProjectAccess {
  async ownerOf(args: { projectId: string }): Promise<string | undefined> {
    const project = await db.orm.public.Project.select('id', 'ownerUserId').first({
      id: args.projectId,
    })
    return project?.ownerUserId ?? undefined
  }

  async settingsOf(args: {
    userId: string
    projectId: string | null
  }): Promise<ReadonlyMap<string, string>> {
    return scopedSettingsOf({ db, userId: args.userId, projectId: args.projectId })
  }
}
