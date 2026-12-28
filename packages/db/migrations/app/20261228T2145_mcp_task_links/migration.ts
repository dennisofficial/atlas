#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/1e259707e6020c61ba1c07f5fd30b7498b692cf3b21dbb13964e9eade1ac80de/contract';
import startContract from '../../snapshots/1e259707e6020c61ba1c07f5fd30b7498b692cf3b21dbb13964e9eade1ac80de/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ad748210d1474b56d07b2c4cc6886619cf0e5d8e1d8e6031f4a07407060edce1/contract';
import endContract from '../../snapshots/ad748210d1474b56d07b2c4cc6886619cf0e5d8e1d8e6031f4a07407060edce1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'McpTask',
        column: col('link', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'McpTask',
        column: col('linkAnswer', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
