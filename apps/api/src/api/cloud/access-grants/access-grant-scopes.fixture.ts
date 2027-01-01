import { db } from '@dltech/atlas-db'
import { EAccessScope, type AccessScope } from '@dltech/atlas-wire'
import type { INestApplication } from '@nestjs/common'
import type { Test } from 'supertest'

import { createProjectAs } from '../projects/projects.router.fixture'
import { trpcMutation } from '../session-trpc-test-app'
import {
  accessGrantApi,
  groupScope,
  PERSONAL,
  projectScope,
  savedId,
} from './access-grants.router.fixture'

type MemberRow = { id: string; grantId: string; updatedAt: Date }

type GrantRow = { id: string; name: string; instruction: string; updatedAt: Date }

export type GrantOwner = {
  scope: AccessScope
  token: string
  setSecret: (args: { name: string; grantId?: string | undefined }) => Test
  setFile: (args: { path: string; mode?: number | undefined; grantId?: string | undefined }) => Test
  secretRow: (name: string) => Promise<MemberRow | null>
  fileRow: (path: string) => Promise<MemberRow | null>
  grantRow: (name: string) => Promise<GrantRow | null>
}

export type GrantOwners = Readonly<Record<EAccessScope, GrantOwner>>

const fileInputOf = (args: {
  path: string
  mode?: number | undefined
  grantId?: string | undefined
}) => ({ contents: 'contents', ...args })

const personalOwner = (args: { app: INestApplication; token: string; userId: string }) => {
  const { token, userId } = args
  const api = accessGrantApi(args.app)
  const owner: GrantOwner = {
    scope: PERSONAL,
    token,
    setSecret: (input) =>
      trpcMutation({ app: args.app, path: 'secrets.set', token, input: { value: 'v', ...input } }),
    setFile: (input) => api.personalMount({ procedure: 'set', token, input: fileInputOf(input) }),
    secretRow: async (name) => db.orm.public.UserSecret.where({ userId, name }).first(),
    fileRow: async (path) => db.orm.public.UserFileMount.where({ userId, path }).first(),
    grantRow: async (name) => db.orm.public.UserAccessGrant.where({ userId, name }).first(),
  }
  return owner
}

const groupOwner = async (args: { app: INestApplication; name: string }): Promise<GrantOwner> => {
  const token = 'session-a'
  const api = accessGrantApi(args.app)
  const saved = await trpcMutation({
    app: args.app,
    path: 'projectGroups.save',
    token,
    input: { name: args.name },
  }).expect(200)
  const groupId = savedId(saved.body)
  return {
    scope: groupScope(groupId),
    token,
    setSecret: (input) =>
      api.groupCall({ procedure: 'setSecret', token, input: { groupId, value: 'v', ...input } }),
    setFile: (input) =>
      api.groupCall({
        procedure: 'setFileMount',
        token,
        input: { groupId, ...fileInputOf(input) },
      }),
    secretRow: async (name) => db.orm.public.GroupSecret.where({ groupId, name }).first(),
    fileRow: async (path) => db.orm.public.GroupFileMount.where({ groupId, path }).first(),
    grantRow: async (name) => db.orm.public.GroupAccessGrant.where({ groupId, name }).first(),
  }
}

const projectOwner = async (args: { app: INestApplication; name: string }): Promise<GrantOwner> => {
  const token = 'session-a'
  const api = accessGrantApi(args.app)
  const projectId = await createProjectAs({
    app: args.app,
    token,
    body: {
      name: args.name,
      repo: `dennisofficial/${args.name}`,
      baseBranch: 'main',
      additionalRepos: [],
    },
  })
  return {
    scope: projectScope(projectId),
    token,
    setSecret: (input) =>
      api.projectCall({
        procedure: 'setSecret',
        token,
        input: { projectId, value: 'v', ...input },
      }),
    setFile: (input) =>
      api.projectCall({
        procedure: 'setFileMount',
        token,
        input: { projectId, ...fileInputOf(input) },
      }),
    secretRow: async (name) => db.orm.public.ProjectSecret.where({ projectId, name }).first(),
    fileRow: async (path) => db.orm.public.ProjectFileMount.where({ projectId, path }).first(),
    grantRow: async (name) => db.orm.public.ProjectAccessGrant.where({ projectId, name }).first(),
  }
}

export const openGrantOwners = async (
  app: INestApplication,
): Promise<{ mine: GrantOwners; others: GrantOwners }> => ({
  mine: {
    [EAccessScope.Personal]: personalOwner({ app, token: 'session-a', userId: 'user-a' }),
    [EAccessScope.Group]: await groupOwner({ app, name: 'mine' }),
    [EAccessScope.Project]: await projectOwner({ app, name: 'mine' }),
  },
  others: {
    [EAccessScope.Personal]: personalOwner({ app, token: 'session-b', userId: 'user-b' }),
    [EAccessScope.Group]: await groupOwner({ app, name: 'other' }),
    [EAccessScope.Project]: await projectOwner({ app, name: 'other' }),
  },
})
