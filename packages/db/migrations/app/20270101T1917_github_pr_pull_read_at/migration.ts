#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/2e50f729a78a11e1fe81857ba8254dd5e4c018ca08b665879bcf89c5a2e44db6/contract';
import startContract from '../../snapshots/2e50f729a78a11e1fe81857ba8254dd5e4c018ca08b665879bcf89c5a2e44db6/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/70252a51091b14a965f441b170b616dcb332bf2185935c6654270ec04fa45962/contract';
import endContract from '../../snapshots/70252a51091b14a965f441b170b616dcb332bf2185935c6654270ec04fa45962/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'GithubPrState',
        column: col('pullReadAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
