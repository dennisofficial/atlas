#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/45ef006989808010d22eced878df02e85254081ad1088e42421b1fdeba8efaad/contract';
import endContract from '../../snapshots/45ef006989808010d22eced878df02e85254081ad1088e42421b1fdeba8efaad/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/87121b5e5c2ba0359769fdde31415248271af9651b03bf1ae39951e1236000b9/contract';
import startContract from '../../snapshots/87121b5e5c2ba0359769fdde31415248271af9651b03bf1ae39951e1236000b9/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'BacklogItem',
        column: col('foundBySessionId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'BacklogItem',
        column: col('lastSessionId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
