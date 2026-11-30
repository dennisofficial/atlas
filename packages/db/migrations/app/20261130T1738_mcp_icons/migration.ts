#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/20f8f5370ea249f82e4013cdfc56f8c4d64df85b7817a0be6c26c9751f5e599c/contract';
import endContract from '../../snapshots/20f8f5370ea249f82e4013cdfc56f8c4d64df85b7817a0be6c26c9751f5e599c/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/8e15fa19dbb629d78f0deb7c6ce0b199778b47e1d06206bfac5cfc1cdeb52bef/contract';
import startContract from '../../snapshots/8e15fa19dbb629d78f0deb7c6ce0b199778b47e1d06206bfac5cfc1cdeb52bef/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'McpIcon',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('darkFile', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('host', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('lightFile', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('outcome', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('resolvedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('sourceRef', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['host'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'McpServer',
        column: col('iconHost', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
