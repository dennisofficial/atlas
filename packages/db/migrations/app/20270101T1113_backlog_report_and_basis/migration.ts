#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/45ef006989808010d22eced878df02e85254081ad1088e42421b1fdeba8efaad/contract';
import startContract from '../../snapshots/45ef006989808010d22eced878df02e85254081ad1088e42421b1fdeba8efaad/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c7529c624c5462d024378c2df71125b988ae731bb83402f136bddac7cf4514e7/contract';
import endContract from '../../snapshots/c7529c624c5462d024378c2df71125b988ae731bb83402f136bddac7cf4514e7/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'BacklogItem',
        column: col('basis', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'BacklogItem',
        column: col('report', 'text', {
          notNull: true,
          default: lit(''),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
