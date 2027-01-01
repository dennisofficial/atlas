#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/136f5de03973d95df02bbfe8d132686d1831d30f212b9b711c7ba0c5aed25c4b/contract';
import endContract from '../../snapshots/136f5de03973d95df02bbfe8d132686d1831d30f212b9b711c7ba0c5aed25c4b/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/b5718cb7758c5e50a5f43903448215b48170759593bdf13105d8ef37f9d5a008/contract';
import startContract from '../../snapshots/b5718cb7758c5e50a5f43903448215b48170759593bdf13105d8ef37f9d5a008/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'RoutineKpi',
        columns: [
          col('better', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('label', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('routineId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('target', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
          col('unit', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'RoutineKpiPoint',
        columns: [
          col('at', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('kpiId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sessionId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('value', 'float8', { notNull: true, codecRef: { codecId: 'pg/float8@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'RoutineKpi',
        constraint: 'RoutineKpi_routineId_key_key',
        columns: ['routineId', 'key'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'RoutineKpiPoint',
        constraint: 'RoutineKpiPoint_kpiId_sessionId_key',
        columns: ['kpiId', 'sessionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RoutineKpiPoint',
        index: 'RoutineKpiPoint_kpiId_at_idx_b1c7cf5e',
        columns: ['kpiId', 'at'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RoutineKpi',
        foreignKey: {
          name: 'RoutineKpi_routineId_fkey',
          columns: ['routineId'],
          references: { schema: 'public', table: 'Routine', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RoutineKpiPoint',
        foreignKey: {
          name: 'RoutineKpiPoint_kpiId_fkey',
          columns: ['kpiId'],
          references: { schema: 'public', table: 'RoutineKpi', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
