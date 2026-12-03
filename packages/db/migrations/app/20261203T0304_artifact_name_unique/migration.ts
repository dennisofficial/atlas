#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/5e59637d18dd315a108f49cc3bf13c383ce4bdc042e53047ebec382488de99a8/contract';
import startContract from '../../snapshots/5e59637d18dd315a108f49cc3bf13c383ce4bdc042e53047ebec382488de99a8/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ba2d7b1ed6e20e6ba83dee5041195603b2b808d7cb3bc59fc72bdacaeddb443d/contract';
import endContract from '../../snapshots/ba2d7b1ed6e20e6ba83dee5041195603b2b808d7cb3bc59fc72bdacaeddb443d/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';
import { dedupeArtifactNames, slugArtifactNames } from './data-steps';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      slugArtifactNames,
      dedupeArtifactNames,
      this.addUnique({
        schema: 'public',
        table: 'Artifact',
        constraint: 'Artifact_userId_name_key',
        columns: ['userId', 'name'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
