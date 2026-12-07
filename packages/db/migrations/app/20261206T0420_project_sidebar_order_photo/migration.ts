#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0996b766d409e1cf996a007fd3ca7b2c9c152e08c5dc5f0cdc02406cbf86fa35/contract';
import startContract from '../../snapshots/0996b766d409e1cf996a007fd3ca7b2c9c152e08c5dc5f0cdc02406cbf86fa35/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/72d57abb06a1461d567b04c3fb84f9bd3c61f0ced0b808e3cda53527f27ffa3a/contract';
import endContract from '../../snapshots/72d57abb06a1461d567b04c3fb84f9bd3c61f0ced0b808e3cda53527f27ffa3a/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';
import { backfillSidebarPositions } from './data-steps';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Project',
        column: col('photoFile', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Project',
        column: col('sidebarPosition', 'int4', {
          notNull: true,
          default: lit(0),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      backfillSidebarPositions,
      this.createIndex({
        schema: 'public',
        table: 'Project',
        index: 'Project_ownerUserId_sidebarPosition_idx_0cf824ec',
        columns: ['ownerUserId', 'sidebarPosition'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
