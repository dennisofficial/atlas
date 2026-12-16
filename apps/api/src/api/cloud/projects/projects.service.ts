import type { Project, ProjectSave, ProjectWorkspace } from '@dltech/atlas-wire'
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common'
import { moveProjectId } from '@dltech/atlas-core'
import { db, type Row } from '@dltech/atlas-db'
import { GithubService } from '@dltech/atlas-github'
import { ImageRejectedError } from '@dltech/atlas-media'
import {
  PROJECT_PHOTOS,
  ProjectPhotoStorageMissingError,
  type ProjectPhotoService,
} from '../../../agent'
import { reposOf, toProject } from './live-project'
import { lockProjectOrder, notifyProjectsChanged } from './projects-move'
import { assertProjectRules } from './projects.rules'
import { withRepoTracking } from './project-repo-tracking'

export const PROJECT_NOT_FOUND = 'project not found'

function photoFailure(error: unknown): never {
  if (error instanceof ImageRejectedError) throw new BadRequestException(error.message)
  if (error instanceof ProjectPhotoStorageMissingError) {
    throw new ServiceUnavailableException(error.message)
  }
  throw error
}

function columnsOf(input: ProjectSave) {
  const additionalRepos = input.additionalRepos.map((entry) =>
    entry.branch ? { repo: entry.repo, branch: entry.branch } : { repo: entry.repo },
  )
  assertProjectRules({ repo: input.repo, additionalRepos })
  return {
    name: input.name,
    repo: input.repo,
    baseBranch: input.baseBranch,
    additionalRepos,
    ...(input.description === undefined ? {} : { description: input.description }),
  }
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly github: GithubService,
    @Optional()
    @Inject(PROJECT_PHOTOS)
    private readonly photos: ProjectPhotoService | null = null,
  ) {}

  async list(args: { userId: string }): Promise<Project[]> {
    const rows = await db.orm.public.Project.where({ ownerUserId: args.userId })
      .orderBy([(project) => project.sidebarPosition.asc(), (project) => project.createdAt.asc()])
      .all()
    return rows.map((row) => this.projectOf(row))
  }

  async create(args: { userId: string; input: ProjectSave }): Promise<Project> {
    const top = await db.orm.public.Project.select('sidebarPosition')
      .where({ ownerUserId: args.userId })
      .orderBy((project) => project.sidebarPosition.asc())
      .first()
    const row = await db.orm.public.Project.create({
      ...columnsOf(args.input),
      ownerUserId: args.userId,
      createdById: args.userId,
      sidebarPosition: top === null ? 0 : top.sidebarPosition - 1,
    })
    return this.projectOf(row)
  }

  async move(args: {
    userId: string
    projectId: string
    beforeProjectId: string | null
  }): Promise<Project[]> {
    await db.transaction(async (tx) => {
      await lockProjectOrder({ tx, userId: args.userId })
      const rows = await tx.orm.public.Project.select('id', 'sidebarPosition')
        .where({ ownerUserId: args.userId })
        .orderBy([(project) => project.sidebarPosition.asc(), (project) => project.createdAt.asc()])
        .all()
      const ids = rows.map((row) => row.id)
      const owned = new Set(ids)
      if (!owned.has(args.projectId)) throw new NotFoundException(PROJECT_NOT_FOUND)
      if (args.beforeProjectId !== null && !owned.has(args.beforeProjectId)) {
        throw new NotFoundException(PROJECT_NOT_FOUND)
      }
      const order = moveProjectId({
        ids,
        projectId: args.projectId,
        beforeProjectId: args.beforeProjectId,
      })
      if (order.every((id, position) => ids[position] === id)) return
      const positionOf = new Map(rows.map((row) => [row.id, row.sidebarPosition]))
      for (const [position, id] of order.entries()) {
        if (positionOf.get(id) === position) continue
        await tx.orm.public.Project.where({ id }).update({ sidebarPosition: position })
      }
      await notifyProjectsChanged({ tx, userId: args.userId })
    })
    return this.list({ userId: args.userId })
  }

  async setPhoto(args: { userId: string; projectId: string; bytes: Uint8Array }): Promise<Project> {
    await this.editable(args)
    if (this.photos === null) photoFailure(new ProjectPhotoStorageMissingError())
    await this.photos.set({ projectId: args.projectId, bytes: args.bytes }).catch(photoFailure)
    return this.projectOf(await this.editable(args))
  }

  async removePhoto(args: { userId: string; projectId: string }): Promise<Project> {
    await this.editable(args)
    await this.photos?.remove({ projectId: args.projectId })
    return this.projectOf(await this.editable(args))
  }

  async read(args: { userId: string; projectId: string }): Promise<Project> {
    return withRepoTracking({ project: this.projectOf(await this.editable(args)) })
  }

  async replace(args: { userId: string; projectId: string; input: ProjectSave }): Promise<Project> {
    const columns = columnsOf(args.input)
    await this.editable(args)
    const row = await db.orm.public.Project.where({ id: args.projectId }).update(columns)
    if (row === null) throw new NotFoundException(PROJECT_NOT_FOUND)
    return this.projectOf(row)
  }

  async remove(args: { userId: string; projectId: string }): Promise<void> {
    await this.editable(args)
    await db.orm.public.Project.where({ id: args.projectId }).delete()
  }

  async workspace(args: { userId: string; projectId: string }): Promise<ProjectWorkspace> {
    const row = await this.editable(args)
    return {
      projectId: row.id,
      repo: row.repo,
      baseBranch: row.baseBranch,
      additionalRepos: reposOf(row),
      githubToken: (await this.github.findToken({ userId: args.userId })) ?? null,
      setupScript: row.setupScript,
    }
  }

  async editable(args: { userId: string; projectId: string }): Promise<Row<'Project'>> {
    const row = await db.orm.public.Project.first({ id: args.projectId })
    if (row === null || row.ownerUserId !== args.userId)
      throw new NotFoundException(PROJECT_NOT_FOUND)
    return row
  }

  private projectOf(row: Row<'Project'>): Project {
    return toProject({ row, photoUrl: this.photos?.urlOf(row.photoFile) ?? null })
  }
}
