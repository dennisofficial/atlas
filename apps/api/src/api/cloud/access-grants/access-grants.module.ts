import { Module } from '@nestjs/common'
import { ProjectGroupsModule } from '../project-groups/project-groups.module'
import { ProjectsModule } from '../projects/projects.module'
import { RelocateAccessGrantsService } from './access-grant-relocation'
import { AccessGrantScopes } from './access-grant-scopes'
import { AccessGrantsRouter } from './access-grants.router'
import { AccessGrantsService } from './access-grants.service'
import { LayeredAccessGrantsService } from './layered-access-grants.service'

@Module({
  imports: [ProjectsModule, ProjectGroupsModule],
  providers: [
    AccessGrantScopes,
    AccessGrantsRouter,
    AccessGrantsService,
    LayeredAccessGrantsService,
    RelocateAccessGrantsService,
  ],
})
export class AccessGrantsModule {}
