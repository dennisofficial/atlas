#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/a59421f464d9b852aea094a46d1e9fa454a65818d8bdcbad998c1ab93583069f/contract';
import endContract from '../../snapshots/a59421f464d9b852aea094a46d1e9fa454a65818d8bdcbad998c1ab93583069f/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/dc8f82e08197fd319c48a2f04dddac1644faf434a71a81d78b4212b7c6e80a8b/contract';
import startContract from '../../snapshots/dc8f82e08197fd319c48a2f04dddac1644faf434a71a81d78b4212b7c6e80a8b/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'McpServer',
        constraint: 'McpServer_fields_by_source_c3bc79c0',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'McpServer',
        constraint: 'McpServer_source_check_771442e3',
      }),
      this.dropColumn({ schema: 'public', table: 'McpServer', column: 'repoUrl' }),
      this.dropIndex({
        schema: 'public',
        table: 'McpServer',
        index: 'McpServer_source_lastSeenAt_idx',
      }),
      this.dropColumn({ schema: 'public', table: 'McpServer', column: 'lastSeenAt' }),
      this.dropConstraint({
        schema: 'public',
        table: 'McpServer',
        constraint: 'McpServer_groupId_source_name_key',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'McpServer',
        constraint: 'McpServer_projectId_source_name_key',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'McpServer',
        constraint: 'McpServer_userId_source_name_key',
      }),
      this.dropColumn({ schema: 'public', table: 'McpServer', column: 'source' }),
      this.setNotNull({ schema: 'public', table: 'McpServer', column: 'sealedSpec' }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
