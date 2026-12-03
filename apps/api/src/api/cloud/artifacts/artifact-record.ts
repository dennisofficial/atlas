import { randomBytes, randomUUID } from 'node:crypto'
import { ConflictException, NotFoundException } from '@nestjs/common'
import { SUBDOMAIN_LENGTH, subdomainOfBytes } from '@dltech/atlas-artifacts'
import { db, violatedConstraint } from '@dltech/atlas-db'
import type { ArtifactRow } from './artifact-rows'

export const ARTIFACT_NAME_COLLISION = 'Artifact_userId_name_key'

const duplicateName = (name: string): ConflictException =>
  new ConflictException(`an artifact named ${name} already exists; pull it with artifact_pull`)

export async function ownedById(args: {
  userId: string
  artifactId: string
}): Promise<ArtifactRow> {
  const artifact = await db.orm.public.Artifact.first({ id: args.artifactId })
  if (artifact === null || artifact.userId !== args.userId) {
    throw new NotFoundException('no such artifact')
  }
  return artifact
}

export async function namedArtifact(args: {
  userId: string
  name: string
}): Promise<ArtifactRow | null> {
  return await db.orm.public.Artifact.first({ userId: args.userId, name: args.name })
}

export async function createArtifact(args: { userId: string; name: string }): Promise<ArtifactRow> {
  if ((await namedArtifact(args)) !== null) throw duplicateName(args.name)
  try {
    return await db.orm.public.Artifact.create({
      id: randomUUID(),
      userId: args.userId,
      subdomain: subdomainOfBytes(randomBytes(SUBDOMAIN_LENGTH)),
      name: args.name,
      currentVersion: 0,
    })
  } catch (error) {
    if (violatedConstraint(error) !== ARTIFACT_NAME_COLLISION) throw error
    throw duplicateName(args.name)
  }
}
