#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/5587478fa8ff48a526a99b3b88f088b894cf596fc08279d4b9657e5501c3aa3c/contract';
import endContract from '../../snapshots/5587478fa8ff48a526a99b3b88f088b894cf596fc08279d4b9657e5501c3aa3c/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/72d57abb06a1461d567b04c3fb84f9bd3c61f0ced0b808e3cda53527f27ffa3a/contract';
import startContract from '../../snapshots/72d57abb06a1461d567b04c3fb84f9bd3c61f0ced0b808e3cda53527f27ffa3a/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Session',
        column: col('contextRestorePendingAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
