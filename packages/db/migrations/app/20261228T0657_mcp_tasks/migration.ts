#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/05c815c7110c718d0ebef02e3053f78beb1089de98c883d75dbef9c033334de1/contract';
import endContract from '../../snapshots/05c815c7110c718d0ebef02e3053f78beb1089de98c883d75dbef9c033334de1/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/589d999b6d328539340e406724aec059d4f3f1b95206d335e673ddd7fa7f8a7a/contract';
import startContract from '../../snapshots/589d999b6d328539340e406724aec059d4f3f1b95206d335e673ddd7fa7f8a7a/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'McpTask',
        columns: [
          col('cancelPending', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('discover', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('endedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('failingSince', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('leaseOwner', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('leaseUntil', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('nextPollAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('outcome', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('pollIntervalMs', 'int4', {
            notNull: true,
            default: lit(2000),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('server', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('serverUrl', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sessionId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('startedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('working'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('statusMessage', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('taskId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('threadId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('tool', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('toolCallId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'McpTask',
        index: 'McpTask_nextPollAt_idx',
        columns: ['nextPollAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'McpTask',
        index: 'McpTask_sessionId_endedAt_idx',
        columns: ['sessionId', 'endedAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'McpTask',
        index: 'McpTask_sessionId_taskId_idx',
        columns: ['sessionId', 'taskId'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
