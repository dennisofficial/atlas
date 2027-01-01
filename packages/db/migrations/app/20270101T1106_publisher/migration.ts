#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/45ef006989808010d22eced878df02e85254081ad1088e42421b1fdeba8efaad/contract';
import startContract from '../../snapshots/45ef006989808010d22eced878df02e85254081ad1088e42421b1fdeba8efaad/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a43fffa881615536830c6444b445e0b91f51aa7c43094ca6215a328040e6512a/contract';
import endContract from '../../snapshots/a43fffa881615536830c6444b445e0b91f51aa7c43094ca6215a328040e6512a/contract.json' with { type: 'json' };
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
