#!/usr/bin/env -S node
import type {
  Contract as End,
  Contract as Start,
} from '../../snapshots/22f73d344a21f60a380fc7e208904f3dd9f5641efeb20f587a7ff51da29364db/contract';
import endContract from '../../snapshots/22f73d344a21f60a380fc7e208904f3dd9f5641efeb20f587a7ff51da29364db/contract.json' with { type: 'json' };
import startContract from '../../snapshots/22f73d344a21f60a380fc7e208904f3dd9f5641efeb20f587a7ff51da29364db/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';

// pg_squeeze 1.9.0 describes squeeze.tables.schedule as the composite (minutes, hours,
// days_of_month, months, days_of_week) where NULL matches any value, so ('{45}', '{9}', NULL,
// NULL, NULL) is 09:45 UTC every day, after GithubWebhookInbox at 09:30 so the two squeezes never
// overlap. Only production preloads the library, so CREATE EXTENSION raises 0A000 where it is
// absent and the migration must not fail there. A package that leaves the contract untouched
// carries a self-edge, which the toolchain accepts only as a data operation that provides an
// invariant the db ref declares.
const scheduleSessionView = rawSql({
  id: 'extension.pg_squeeze',
  invariantId: 'pg-squeeze-session-view',
  label: 'Squeeze public.SessionView daily at 09:45 UTC',
  operationClass: 'data',
  target: {
    id: 'extension.pg_squeeze',
    details: { schema: 'public', objectType: 'dependency' as const, name: 'pg_squeeze' },
  },
  precheck: [],
  execute: [
    {
      description: 'Enable pg_squeeze where the server provides it and schedule SessionView',
      sql: `DO $$
BEGIN
  BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_squeeze;
  EXCEPTION
    WHEN undefined_file OR feature_not_supported OR object_not_in_prerequisite_state THEN
      RAISE NOTICE 'pg_squeeze not available, skipped';
  END;
  IF to_regclass('squeeze.tables') IS NULL THEN
    RAISE NOTICE 'pg_squeeze not available, skipped';
    RETURN;
  END IF;
  INSERT INTO squeeze.tables (tabschema, tabname, schedule)
  SELECT 'public', 'SessionView', ('{45}', '{9}', NULL, NULL, NULL)::squeeze.schedule
  WHERE NOT EXISTS (
    SELECT 1 FROM squeeze.tables WHERE tabschema = 'public' AND tabname = 'SessionView'
  );
END
$$`,
    },
  ],
  postcheck: [],
});

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [scheduleSessionView];
  }
}

MigrationCLI.run(import.meta.url, M);
