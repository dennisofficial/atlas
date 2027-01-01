#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/136f5de03973d95df02bbfe8d132686d1831d30f212b9b711c7ba0c5aed25c4b/contract';
import startContract from '../../snapshots/136f5de03973d95df02bbfe8d132686d1831d30f212b9b711c7ba0c5aed25c4b/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/2e50f729a78a11e1fe81857ba8254dd5e4c018ca08b665879bcf89c5a2e44db6/contract';
import endContract from '../../snapshots/2e50f729a78a11e1fe81857ba8254dd5e4c018ca08b665879bcf89c5a2e44db6/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Project',
        column: col('factory', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Routine',
        column: col('jobKind', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'Routine',
        index: 'Routine_project_template_job_b0c30f38',
        columns: ['projectId', 'jobKind'],
        extras: { where: sql`("jobKind" <> 'custom')`, unique: true },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
