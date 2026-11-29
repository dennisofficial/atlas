import { BadRequestException, Injectable } from '@nestjs/common'
import { db } from '@dltech/atlas-db'
import { PROJECT_INSTRUCTION_CHAR_LIMIT, type ProjectInstruction } from '@dltech/atlas-wire'
import { ProjectsService } from './projects.service'

type Scope = { userId: string; projectId: string }

@Injectable()
export class ProjectInstructionsService {
  constructor(private readonly projects: ProjectsService) {}

  async read(args: Scope): Promise<ProjectInstruction> {
    await this.projects.editable(args)
    const row = await db.orm.public.ProjectInstruction.where({
      projectId: args.projectId,
    }).first()
    return { content: row?.content ?? '', updatedAt: row?.updatedAt.toISOString() ?? null }
  }

  async save(args: Scope & { content: string }): Promise<void> {
    await this.projects.editable(args)
    if (args.content.length > PROJECT_INSTRUCTION_CHAR_LIMIT) {
      throw new BadRequestException(
        `project instructions are at most ${PROJECT_INSTRUCTION_CHAR_LIMIT} characters`,
      )
    }
    const { projectId } = args
    await db.orm.public.ProjectInstruction.upsert({
      conflictOn: { projectId },
      create: { projectId, content: args.content },
      update: { content: args.content },
    })
  }
}
