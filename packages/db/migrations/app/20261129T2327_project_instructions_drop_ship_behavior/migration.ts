#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/235032fb6f7daf3e483913bc80998bf2c026d12454fbf0b5468817d1a3a435ad/contract';
import endContract from '../../snapshots/235032fb6f7daf3e483913bc80998bf2c026d12454fbf0b5468817d1a3a435ad/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/a59421f464d9b852aea094a46d1e9fa454a65818d8bdcbad998c1ab93583069f/contract';
import startContract from '../../snapshots/a59421f464d9b852aea094a46d1e9fa454a65818d8bdcbad998c1ab93583069f/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropColumn({ schema: 'public', table: 'Project', column: 'shipBehavior' }),
      this.createTable({
        schema: 'public',
        table: 'ProjectInstruction',
        columns: [
          col('content', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('projectId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'ProjectInstruction',
        constraint: 'ProjectInstruction_projectId_key',
        columns: ['projectId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ProjectInstruction',
        foreignKey: {
          name: 'ProjectInstruction_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'public', table: 'Project', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
