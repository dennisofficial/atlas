#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8e15fa19dbb629d78f0deb7c6ce0b199778b47e1d06206bfac5cfc1cdeb52bef/contract';
import endContract from '../../snapshots/8e15fa19dbb629d78f0deb7c6ce0b199778b47e1d06206bfac5cfc1cdeb52bef/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d68ee605e7be877719932641d2bf31d831c43b52fd7ebb4962cf4fb1850b5de3/contract';
import startContract from '../../snapshots/d68ee605e7be877719932641d2bf31d831c43b52fd7ebb4962cf4fb1850b5de3/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'ThreadCheckpoint',
        columns: [
          col('atSeq', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('digest', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('epoch', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('eventsFolded', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('foldVersion', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('headHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('owesEnding', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('pendingInputs', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('state', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('stateBytes', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('threadId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['threadId', 'foldVersion', 'atSeq'], { name: 'ThreadCheckpoint_pkey' }),
        ],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ThreadCheckpoint',
        foreignKey: {
          name: 'ThreadCheckpoint_threadId_fkey',
          columns: ['threadId'],
          references: { schema: 'public', table: 'Thread', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
