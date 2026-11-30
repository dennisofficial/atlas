#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/b7a4c32311558c72579c6ab35ef45377ee184fbb51763f0b3e70dec1f9497096/contract';
import startContract from '../../snapshots/b7a4c32311558c72579c6ab35ef45377ee184fbb51763f0b3e70dec1f9497096/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d68ee605e7be877719932641d2bf31d831c43b52fd7ebb4962cf4fb1850b5de3/contract';
import endContract from '../../snapshots/d68ee605e7be877719932641d2bf31d831c43b52fd7ebb4962cf4fb1850b5de3/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.dropColumn({ schema: 'public', table: 'Session', column: 'sandboxProvider' })];
  }
}

MigrationCLI.run(import.meta.url, M);
