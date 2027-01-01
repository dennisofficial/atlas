import { EAccessScope, type AccessScope } from '@dltech/atlas-wire'
import { Injectable } from '@nestjs/common'

import { GroupsService } from '../project-groups/project-groups.service'
import { ProjectsService } from '../projects/projects.service'
import {
  type AccessGrantTablesIn,
  groupGrantTables,
  personalGrantTables,
  projectGrantTables,
} from './access-grant-tables'

@Injectable()
export class AccessGrantScopes {
  constructor(
    private readonly projects: ProjectsService,
    private readonly groups: GroupsService,
  ) {}

  async tablesOf(args: { userId: string; scope: AccessScope }): Promise<AccessGrantTablesIn> {
    if (args.scope.kind === EAccessScope.Personal) return personalGrantTables(args.userId)
    if (args.scope.kind === EAccessScope.Group) {
      await this.groups.owned({ userId: args.userId, groupId: args.scope.groupId })
      return groupGrantTables(args.scope.groupId)
    }
    await this.projects.read({ userId: args.userId, projectId: args.scope.projectId })
    return projectGrantTables(args.scope.projectId)
  }
}
