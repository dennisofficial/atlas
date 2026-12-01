#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/08024c88d5fc007212f40aa919b3bd36685f1b5c54710b15744de18412bc6b42/contract';
import startContract from '../../snapshots/08024c88d5fc007212f40aa919b3bd36685f1b5c54710b15744de18412bc6b42/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/5e3717c8391b6973d0fd94166d5d1a827a4326788ca5273200481bc421ad94ac/contract';
import endContract from '../../snapshots/5e3717c8391b6973d0fd94166d5d1a827a4326788ca5273200481bc421ad94ac/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'SessionView',
        column: col('foldKey', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.setDefault({
        schema: 'public',
        table: 'SessionView',
        column: col('version', 'int4', { default: lit(0), codecRef: { codecId: 'pg/int4@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
