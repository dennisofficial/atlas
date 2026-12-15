import { z } from 'zod'

export const commandSkillWireSchema = z.object({
  name: z.string(),
  summary: z.string(),
  argumentHint: z.string().optional(),
  aliases: z.array(z.string()).optional(),
})
export type CommandSkillWire = z.infer<typeof commandSkillWireSchema>

export enum ESkillCatalogueOrigin {
  BuiltIn = 'builtin',
  User = 'user',
}

export const skillCatalogueRequestSchema = z.strictObject({})
export type SkillCatalogueRequest = z.infer<typeof skillCatalogueRequestSchema>

export const skillCatalogueEntrySchema = commandSkillWireSchema.extend({
  origin: z.enum(ESkillCatalogueOrigin).optional(),
})
export type SkillCatalogueEntry = z.infer<typeof skillCatalogueEntrySchema>

export const skillCatalogueReplySchema = z.object({ skills: z.array(skillCatalogueEntrySchema) })
export type SkillCatalogueReply = z.infer<typeof skillCatalogueReplySchema>
