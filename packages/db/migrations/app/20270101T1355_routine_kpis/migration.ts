#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b801601e7cc9c95b595a24623e6ca6d2d0b89b4cd2fa0db458e3eec6b1324e66/contract';
import endContract from '../../snapshots/b801601e7cc9c95b595a24623e6ca6d2d0b89b4cd2fa0db458e3eec6b1324e66/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c7529c624c5462d024378c2df71125b988ae731bb83402f136bddac7cf4514e7/contract';
import startContract from '../../snapshots/c7529c624c5462d024378c2df71125b988ae731bb83402f136bddac7cf4514e7/contract.json' with { type: 'json' };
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
