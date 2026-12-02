#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/22f73d344a21f60a380fc7e208904f3dd9f5641efeb20f587a7ff51da29364db/contract';
import startContract from '../../snapshots/22f73d344a21f60a380fc7e208904f3dd9f5641efeb20f587a7ff51da29364db/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/5e59637d18dd315a108f49cc3bf13c383ce4bdc042e53047ebec382488de99a8/contract';
import endContract from '../../snapshots/5e59637d18dd315a108f49cc3bf13c383ce4bdc042e53047ebec382488de99a8/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Session',
        column: col('sandboxType', 'text', {
          notNull: true,
          default: lit('vm'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
