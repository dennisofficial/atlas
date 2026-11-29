#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/4b0efa032438b801aabe2792310769aac79b16a4c84805813929e9c776dbfc1a/contract';
import startContract from '../../snapshots/4b0efa032438b801aabe2792310769aac79b16a4c84805813929e9c776dbfc1a/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/dc8f82e08197fd319c48a2f04dddac1644faf434a71a81d78b4212b7c6e80a8b/contract';
import endContract from '../../snapshots/dc8f82e08197fd319c48a2f04dddac1644faf434a71a81d78b4212b7c6e80a8b/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';
import { deleteRepoMcpServers } from './data-steps';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      deleteRepoMcpServers,
      this.setDefault({
        schema: 'public',
        table: 'McpServer',
        column: col('source', 'text', {
          default: lit('cloud'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'McpServer',
        constraint: 'McpServer_groupId_name_key',
        columns: ['groupId', 'name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'McpServer',
        constraint: 'McpServer_projectId_name_key',
        columns: ['projectId', 'name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'McpServer',
        constraint: 'McpServer_userId_name_key',
        columns: ['userId', 'name'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
