import { rawSql } from '@prisma/orm-postgres/migration'

const target = {
  id: 'table.Artifact',
  details: { schema: 'public', objectType: 'table' as const, name: 'Artifact' },
}

const slugLabel = 'Rewrite every artifact name into the unique-name slug: lowercase, runs of other characters to -, trimmed, 48 characters at most'

export const slugArtifactNames = rawSql({
  id: 'data.slug-artifact-names',
  label: slugLabel,
  operationClass: 'data',
  target,
  precheck: [],
  execute: [
    {
      description: slugLabel,
      sql: `UPDATE "public"."Artifact"
SET name = COALESCE(
  NULLIF(
    trim(
      both '-'
      from left(trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')), 48)
    ),
    ''
  ),
  'artifact'
)`,
    },
  ],
  postcheck: [],
})

const dedupeLabel = 'Give every artifact whose slug repeats a -2, -3 suffix inside its owner, so (userId, name) is unique'

export const dedupeArtifactNames = rawSql({
  id: 'data.dedupe-artifact-names',
  label: dedupeLabel,
  operationClass: 'data',
  target,
  precheck: [],
  execute: [
    {
      description: dedupeLabel,
      sql: `DO $$
DECLARE
  duplicate RECORD;
  suffix INT;
  candidate TEXT;
BEGIN
  FOR duplicate IN
    SELECT older.id, older."userId", left(older.name, 48) AS base
    FROM "public"."Artifact" AS older
    WHERE EXISTS (
      SELECT 1 FROM "public"."Artifact" AS before
      WHERE before."userId" = older."userId"
        AND before.name = older.name
        AND (before."createdAt", before.id) < (older."createdAt", older.id)
    )
    ORDER BY older."userId", older."createdAt", older.id
  LOOP
    suffix := 2;
    LOOP
      candidate :=
        left(duplicate.base, GREATEST(48 - length('-' || suffix::text), 1))
        || '-' || suffix::text;
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM "public"."Artifact" AS taken
        WHERE taken."userId" = duplicate."userId" AND taken.name = candidate AND taken.id <> duplicate.id
      );
      suffix := suffix + 1;
    END LOOP;
    UPDATE "public"."Artifact" SET name = candidate WHERE id = duplicate.id;
  END LOOP;
END
$$;`,
    },
  ],
  postcheck: [],
})
