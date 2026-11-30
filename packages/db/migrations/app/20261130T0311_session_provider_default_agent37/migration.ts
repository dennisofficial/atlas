#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/235032fb6f7daf3e483913bc80998bf2c026d12454fbf0b5468817d1a3a435ad/contract';
import startContract from '../../snapshots/235032fb6f7daf3e483913bc80998bf2c026d12454fbf0b5468817d1a3a435ad/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/b7a4c32311558c72579c6ab35ef45377ee184fbb51763f0b3e70dec1f9497096/contract';
import endContract from '../../snapshots/b7a4c32311558c72579c6ab35ef45377ee184fbb51763f0b3e70dec1f9497096/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.setDefault({
        schema: 'public',
        table: 'Session',
        column: col('sandboxProvider', 'text', {
          default: lit('agent37'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
