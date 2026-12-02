import { DEFAULT_SANDBOX_TYPE, type ESandboxType } from '@dltech/atlas-core'

export const resolvedSandboxTypeOf = ({
  chosen,
  projectDefault,
  personal,
}: {
  chosen: ESandboxType | null
  projectDefault: ESandboxType | null
  personal: ESandboxType | null
}): ESandboxType => chosen ?? projectDefault ?? personal ?? DEFAULT_SANDBOX_TYPE
