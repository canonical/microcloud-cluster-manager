import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { queryKeys } from "util/queryKeys";
import type { LxdIdentity } from "types/permissions";
import { fetchIdentities } from "api/auth-identities";

export const useClusterIdentities = (
  clusterName: string,
  enabled = true,
): UseQueryResult<LxdIdentity[]> => {
  return useQuery({
    queryKey: [queryKeys.clusters, queryKeys.identities, clusterName],
    queryFn: async () => fetchIdentities(clusterName),
    enabled: !!clusterName && enabled,
  });
};
