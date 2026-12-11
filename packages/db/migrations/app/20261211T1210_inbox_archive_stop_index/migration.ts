#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/5587478fa8ff48a526a99b3b88f088b894cf596fc08279d4b9657e5501c3aa3c/contract';
import startContract from '../../snapshots/5587478fa8ff48a526a99b3b88f088b894cf596fc08279d4b9657e5501c3aa3c/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/589d999b6d328539340e406724aec059d4f3f1b95206d335e673ddd7fa7f8a7a/contract';
import endContract from '../../snapshots/589d999b6d328539340e406724aec059d4f3f1b95206d335e673ddd7fa7f8a7a/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createIndex({
        schema: 'public',
        table: 'InboxEntry',
        index: 'InboxEntry_archive_stop_c856d36a',
        columns: ['sessionId'],
        extras: { where: sql`("consumedSeq" IS NULL AND "threadId" IS NULL AND "kind" = 'stop')` },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
