#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/0996b766d409e1cf996a007fd3ca7b2c9c152e08c5dc5f0cdc02406cbf86fa35/contract';
import endContract from '../../snapshots/0996b766d409e1cf996a007fd3ca7b2c9c152e08c5dc5f0cdc02406cbf86fa35/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ba2d7b1ed6e20e6ba83dee5041195603b2b808d7cb3bc59fc72bdacaeddb443d/contract';
import startContract from '../../snapshots/ba2d7b1ed6e20e6ba83dee5041195603b2b808d7cb3bc59fc72bdacaeddb443d/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Lease',
        column: col('holdUntil', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
