#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/86f6aa76316330b2d0dde7ec45e775327b80227f903dc4de113b19120b12fd33/contract';
import endContract from '../../snapshots/86f6aa76316330b2d0dde7ec45e775327b80227f903dc4de113b19120b12fd33/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ad748210d1474b56d07b2c4cc6886619cf0e5d8e1d8e6031f4a07407060edce1/contract';
import startContract from '../../snapshots/ad748210d1474b56d07b2c4cc6886619cf0e5d8e1d8e6031f4a07407060edce1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Routine',
        column: col('once', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
