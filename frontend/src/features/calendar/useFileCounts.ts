import React from 'react';
import { useVaultMaybe } from '../vault/VaultProvider';

/** How many files are kept with each job, for the clip beside its name. */
export function useFileCounts(): ReadonlyMap<string, number> {
  const files = useVaultMaybe()?.files;
  return React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const file of files ?? []) if (file.kind !== 'expense' && file.jobId) counts.set(file.jobId, (counts.get(file.jobId) ?? 0) + 1);
    return counts;
  }, [files]);
}
