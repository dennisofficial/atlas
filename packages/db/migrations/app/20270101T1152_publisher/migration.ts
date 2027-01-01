#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b5718cb7758c5e50a5f43903448215b48170759593bdf13105d8ef37f9d5a008/contract';
import endContract from '../../snapshots/b5718cb7758c5e50a5f43903448215b48170759593bdf13105d8ef37f9d5a008/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c7529c624c5462d024378c2df71125b988ae731bb83402f136bddac7cf4514e7/contract';
import startContract from '../../snapshots/c7529c624c5462d024378c2df71125b988ae731bb83402f136bddac7cf4514e7/contract.json' with { type: 'json' };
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
