#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/08024c88d5fc007212f40aa919b3bd36685f1b5c54710b15744de18412bc6b42/contract';
import endContract from '../../snapshots/08024c88d5fc007212f40aa919b3bd36685f1b5c54710b15744de18412bc6b42/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/20f8f5370ea249f82e4013cdfc56f8c4d64df85b7817a0be6c26c9751f5e599c/contract';
import startContract from '../../snapshots/20f8f5370ea249f82e4013cdfc56f8c4d64df85b7817a0be6c26c9751f5e599c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'McpIcon',
        column: col('darkEdge', 'bool', { codecRef: { codecId: 'pg/bool@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'McpIcon',
        column: col('lightEdge', 'bool', { codecRef: { codecId: 'pg/bool@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'McpIcon',
        column: col('themedAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
