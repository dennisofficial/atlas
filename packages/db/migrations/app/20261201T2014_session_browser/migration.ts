#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/22f73d344a21f60a380fc7e208904f3dd9f5641efeb20f587a7ff51da29364db/contract';
import endContract from '../../snapshots/22f73d344a21f60a380fc7e208904f3dd9f5641efeb20f587a7ff51da29364db/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/30af546dd0484ccc97de324625ba4712ef2494a30cb5a33f44d8cd27c7f63b7f/contract';
import startContract from '../../snapshots/30af546dd0484ccc97de324625ba4712ef2494a30cb5a33f44d8cd27c7f63b7f/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'SessionBrowser',
        columns: [
          col('sessionId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('state', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['sessionId'])],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SessionBrowser',
        foreignKey: {
          name: 'SessionBrowser_sessionId_fkey',
          columns: ['sessionId'],
          references: { schema: 'public', table: 'Session', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
