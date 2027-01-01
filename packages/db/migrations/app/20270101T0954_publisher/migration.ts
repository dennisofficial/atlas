#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/86f6aa76316330b2d0dde7ec45e775327b80227f903dc4de113b19120b12fd33/contract';
import startContract from '../../snapshots/86f6aa76316330b2d0dde7ec45e775327b80227f903dc4de113b19120b12fd33/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c6f04b93f448e6c58a82b749b1bbed2d923f03a9254564f9fc4ce724abe83dd0/contract';
import endContract from '../../snapshots/c6f04b93f448e6c58a82b749b1bbed2d923f03a9254564f9fc4ce724abe83dd0/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Routine',
        column: col('publisher', 'text', {
          notNull: true,
          default: lit('operator'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Session',
        column: col('publisher', 'text', {
          notNull: true,
          default: lit('operator'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
