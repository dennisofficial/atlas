#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/1e259707e6020c61ba1c07f5fd30b7498b692cf3b21dbb13964e9eade1ac80de/contract';
import endContract from '../../snapshots/1e259707e6020c61ba1c07f5fd30b7498b692cf3b21dbb13964e9eade1ac80de/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d451ef41636532d6734e2a41df0e66cbd84e4b731d97ea2f3a5b170733aea4a8/contract';
import startContract from '../../snapshots/d451ef41636532d6734e2a41df0e66cbd84e4b731d97ea2f3a5b170733aea4a8/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'SessionView',
        column: col('digestAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'SessionView',
        column: col('digestState', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
