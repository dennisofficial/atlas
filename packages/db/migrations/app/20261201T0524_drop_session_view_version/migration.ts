#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/30af546dd0484ccc97de324625ba4712ef2494a30cb5a33f44d8cd27c7f63b7f/contract';
import endContract from '../../snapshots/30af546dd0484ccc97de324625ba4712ef2494a30cb5a33f44d8cd27c7f63b7f/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/5e3717c8391b6973d0fd94166d5d1a827a4326788ca5273200481bc421ad94ac/contract';
import startContract from '../../snapshots/5e3717c8391b6973d0fd94166d5d1a827a4326788ca5273200481bc421ad94ac/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.dropColumn({ schema: 'public', table: 'SessionView', column: 'version' })];
  }
}

MigrationCLI.run(import.meta.url, M);
