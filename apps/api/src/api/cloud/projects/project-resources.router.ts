import {
  projectFileMountContentsSchema,
  projectFileMountKeySchema,
  projectFileMountListSchema,
  projectFileMountSetSchema,
  projectRepoTreeSchema,
  projectIdInputSchema,
  projectRecentCommitsSchema,
  projectInstructionSaveSchema,
  projectInstructionSchema,
  projectMcpServerKeySchema,
  projectMcpServerPutSchema,
  projectSandboxSaveSchema,
  projectSandboxSchema,
  projectSecretKeySchema,
  projectSecretListSchema,
  projectSecretSetSchema,
  projectSecretValueSchema,
  layeredSettingsSchema,
  projectSettingsPatchSchema,
  resourceMcpServerListSchema,
  settingListSchema,
  type ProjectFileMountContents,
  type ProjectFileMountKey,
  type ProjectFileMountList,
  type ProjectFileMountSetInput,
  type ProjectRepoTree,
  type ProjectRecentCommits,
  type ProjectIdInput,
  type ProjectInstruction,
  type ProjectInstructionSave,
  type ProjectMcpServerKey,
  type ProjectMcpServerPut,
  type ProjectSandbox,
  type ProjectSandboxSave,
  type ProjectSecretKey,
  type ProjectSecretList,
  type ProjectSecretSet,
  type ProjectSecretValue,
  type LayeredSettings,
  type ProjectSettingsPatch,
  type ResourceMcpServerList,
  type SettingList,
} from '@dltech/atlas-wire'
import { BadGatewayException, Inject, NotFoundException } from '@nestjs/common'
import { Ctx, Input, Mutation, Query, Router, UseMiddlewares } from 'nestjs-trpc'
import { z } from 'zod'
import {
  IDENTITY_CONFIRMATIONS,
  type IdentityConfirmations,
} from '../../../_core/ports/identity-confirmation'
import { SessionMiddleware, type SessionTrpcCtx } from '../../../_module/session/session.middleware'
import { assertFreshSession } from '../../../_module/session/fresh-session'
import { EGithubCallSource } from '@dltech/atlas-github'
import { GithubRepoReads } from '@dltech/atlas-github'
import { isGithubBudgetParked, withGithubRequestBudget } from '@dltech/atlas-github'
import { GithubRequestCoordinator } from '@dltech/atlas-github'
import { GithubUserReadFailed } from '@dltech/atlas-github'
import { ProjectFileMountsService } from './project-file-mounts.service'
import { ProjectInstructionsService } from './project-instructions.service'
import { ProjectResourcesService } from './project-resources.service'
import { ProjectSettingsService } from './project-settings.service'
import { ProjectsService } from './projects.service'

@Router({ alias: 'projectResources' })
@UseMiddlewares(SessionMiddleware)
export class ProjectResourcesRouter {
  constructor(
    private readonly resources: ProjectResourcesService,
    private readonly settings: ProjectSettingsService,
    private readonly fileMounts: ProjectFileMountsService,
    private readonly projects: ProjectsService,
    private readonly instructions: ProjectInstructionsService,
    private readonly githubReads: GithubRepoReads,
    private readonly githubBudget: GithubRequestCoordinator,
    @Inject(IDENTITY_CONFIRMATIONS) private readonly confirmations: IdentityConfirmations,
  ) {}

  @Query({
    input: projectIdInputSchema,
    output: settingListSchema,
  })
  async listSettings(
    @Input() input: ProjectIdInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<SettingList> {
    const settings = await this.settings.list({ userId: ctx.auth.userId, ...input })
    return { settings }
  }

  @Mutation({
    input: projectSettingsPatchSchema,
    output: z.void(),
  })
  async patchSettings(
    @Input() input: ProjectSettingsPatch,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<void> {
    await this.settings.patch({ userId: ctx.auth.userId, ...input })
  }

  @Query({ input: projectIdInputSchema, output: projectInstructionSchema })
  readInstructions(
    @Input() input: ProjectIdInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ProjectInstruction> {
    return this.instructions.read({ userId: ctx.auth.userId, ...input })
  }

  @Mutation({ input: projectInstructionSaveSchema, output: z.void() })
  async saveInstructions(
    @Input() input: ProjectInstructionSave,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<void> {
    await this.instructions.save({ userId: ctx.auth.userId, ...input })
  }

  @Query({ input: projectIdInputSchema, output: layeredSettingsSchema })
  async layeredSettings(
    @Input() input: ProjectIdInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<LayeredSettings> {
    return this.settings.layered({ userId: ctx.auth.userId, ...input })
  }

  @Query({ input: projectIdInputSchema, output: projectSandboxSchema })
  getSandbox(@Input() input: ProjectIdInput, @Ctx() ctx: SessionTrpcCtx): Promise<ProjectSandbox> {
    return this.resources.readSandbox({ userId: ctx.auth.userId, ...input })
  }

  @Mutation({ input: projectSandboxSaveSchema, output: projectSandboxSchema })
  saveSandbox(
    @Input() input: ProjectSandboxSave,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ProjectSandbox> {
    const { projectId, ...sandbox } = input
    return this.resources.writeSandbox({ userId: ctx.auth.userId, projectId, sandbox })
  }

  @Query({
    input: projectIdInputSchema,
    output: projectSecretListSchema,
  })
  async listSecrets(
    @Input() input: ProjectIdInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ProjectSecretList> {
    const secrets = await this.resources.listSecrets({ userId: ctx.auth.userId, ...input })
    return { secrets }
  }

  @Query({
    input: projectSecretKeySchema,
    output: projectSecretValueSchema,
  })
  async revealSecret(
    @Input() input: ProjectSecretKey,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ProjectSecretValue> {
    await assertFreshSession({ auth: ctx.auth, confirmations: this.confirmations })
    const value = await this.resources.revealSecret({ userId: ctx.auth.userId, ...input })
    return { value }
  }

  @Mutation({
    input: projectSecretSetSchema,
    output: z.void(),
  })
  async setSecret(@Input() input: ProjectSecretSet, @Ctx() ctx: SessionTrpcCtx): Promise<void> {
    await this.resources.setSecret({ userId: ctx.auth.userId, ...input })
  }

  @Mutation({
    input: projectSecretKeySchema,
    output: z.void(),
  })
  async removeSecret(@Input() input: ProjectSecretKey, @Ctx() ctx: SessionTrpcCtx): Promise<void> {
    await this.resources.removeSecret({ userId: ctx.auth.userId, ...input })
  }

  @Query({
    input: projectIdInputSchema,
    output: projectFileMountListSchema,
  })
  async listFileMounts(
    @Input() input: ProjectIdInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ProjectFileMountList> {
    const mounts = await this.fileMounts.list({ userId: ctx.auth.userId, ...input })
    return { mounts }
  }

  @Query({
    input: projectFileMountKeySchema,
    output: projectFileMountContentsSchema,
  })
  async revealFileMount(
    @Input() input: ProjectFileMountKey,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ProjectFileMountContents> {
    await assertFreshSession({ auth: ctx.auth, confirmations: this.confirmations })
    const contents = await this.fileMounts.reveal({ userId: ctx.auth.userId, ...input })
    return { contents }
  }

  @Mutation({
    input: projectFileMountSetSchema,
    output: z.void(),
  })
  async setFileMount(
    @Input() input: ProjectFileMountSetInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<void> {
    await this.fileMounts.set({ userId: ctx.auth.userId, ...input })
  }

  @Mutation({
    input: projectFileMountKeySchema,
    output: z.void(),
  })
  async removeFileMount(
    @Input() input: ProjectFileMountKey,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<void> {
    await this.fileMounts.remove({ userId: ctx.auth.userId, ...input })
  }

  @Query({ input: projectIdInputSchema, output: projectRepoTreeSchema })
  async repoTree(
    @Input() input: ProjectIdInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ProjectRepoTree> {
    const workspace = await this.projects.workspace({ userId: ctx.auth.userId, ...input })
    const [owner, repo] = workspace.repo?.split('/') ?? []
    const token = workspace.githubToken
    if (owner === undefined || repo === undefined || token === null) {
      return { entries: [], truncated: false }
    }
    try {
      return await withGithubRequestBudget({
        store: this.githubBudget,
        run: () =>
          this.githubReads.listTree({
            source: EGithubCallSource.RepoTree,
            token,
            owner,
            repo,
            ref: workspace.baseBranch ?? 'HEAD',
          }),
      })
    } catch (failure) {
      if (isGithubBudgetParked(failure)) throw failure
      if (failure instanceof GithubUserReadFailed && failure.status === 404) {
        throw new NotFoundException('repository not found')
      }
      throw new BadGatewayException('github could not list the repository tree')
    }
  }

  @Query({ input: projectIdInputSchema, output: projectRecentCommitsSchema })
  async recentCommits(
    @Input() input: ProjectIdInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ProjectRecentCommits> {
    const workspace = await this.projects.workspace({ userId: ctx.auth.userId, ...input })
    const [owner, repo] = workspace.repo?.split('/') ?? []
    const token = workspace.githubToken
    if (owner === undefined || repo === undefined || token === null) {
      return { commits: [], url: null }
    }
    try {
      return await withGithubRequestBudget({
        store: this.githubBudget,
        run: () =>
          this.githubReads.recentCommits({
            source: EGithubCallSource.CommitHistory,
            token,
            owner,
            repo,
            ref: workspace.baseBranch ?? null,
          }),
      })
    } catch (failure) {
      if (isGithubBudgetParked(failure)) throw failure
      if (failure instanceof GithubUserReadFailed && failure.status === 404) {
        throw new NotFoundException('repository not found')
      }
      throw new BadGatewayException('github could not read the recent commits')
    }
  }

  @Query({
    input: projectIdInputSchema,
    output: resourceMcpServerListSchema,
  })
  async listMcpServers(
    @Input() input: ProjectIdInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ResourceMcpServerList> {
    const servers = await this.resources.listMcpServers({ userId: ctx.auth.userId, ...input })
    return { servers }
  }

  @Mutation({
    input: projectMcpServerPutSchema,
    output: z.void(),
  })
  async putMcpServer(
    @Input() input: ProjectMcpServerPut,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<void> {
    const { projectId, name, ...spec } = input
    await this.resources.putMcpServer({ userId: ctx.auth.userId, projectId, name, spec })
  }

  @Mutation({
    input: projectMcpServerKeySchema,
    output: z.void(),
  })
  async removeMcpServer(
    @Input() input: ProjectMcpServerKey,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<void> {
    await this.resources.removeMcpServer({ userId: ctx.auth.userId, ...input })
  }
}
