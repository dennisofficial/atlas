#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/86f6aa76316330b2d0dde7ec45e775327b80227f903dc4de113b19120b12fd33/contract';
import startContract from '../../snapshots/86f6aa76316330b2d0dde7ec45e775327b80227f903dc4de113b19120b12fd33/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/87121b5e5c2ba0359769fdde31415248271af9651b03bf1ae39951e1236000b9/contract';
import endContract from '../../snapshots/87121b5e5c2ba0359769fdde31415248271af9651b03bf1ae39951e1236000b9/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'BacklogEntry',
        columns: [
          col('actor', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('at', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('note', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('number', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('projectId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sessionId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'BacklogItem',
        columns: [
          col('area', 'jsonb', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/jsonb@1' },
          }),
          col('claimedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('closedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('decision', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('evidence', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('number', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('position', 'float8', { notNull: true, codecRef: { codecId: 'pg/float8@1' } }),
          col('prNumber', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('prRepo', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('prState', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('problem', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('projectId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('routineId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('sessionId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('state', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['projectId', 'number'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'Project',
        column: col('backlogLimit', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'BacklogEntry',
        index: 'BacklogEntry_projectId_number_id_idx',
        columns: ['projectId', 'number', 'id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'BacklogItem',
        index: 'BacklogItem_prRepo_prNumber_idx_e8d3e88c',
        columns: ['prRepo', 'prNumber'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'BacklogItem',
        index: 'BacklogItem_projectId_state_position_idx',
        columns: ['projectId', 'state', 'position'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'BacklogItem',
        index: 'BacklogItem_routineId_idx_fa038a10',
        columns: ['routineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'BacklogItem',
        index: 'BacklogItem_sessionId_idx_29f415d4',
        columns: ['sessionId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'BacklogEntry',
        foreignKey: {
          name: 'BacklogEntry_projectId_number_fkey',
          columns: ['projectId', 'number'],
          references: { schema: 'public', table: 'BacklogItem', columns: ['projectId', 'number'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'BacklogItem',
        foreignKey: {
          name: 'BacklogItem_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'public', table: 'Project', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'BacklogItem',
        foreignKey: {
          name: 'BacklogItem_routineId_fkey',
          columns: ['routineId'],
          references: { schema: 'public', table: 'Routine', columns: ['id'] },
          onDelete: 'setNull',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
