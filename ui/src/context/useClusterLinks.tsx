import type { UseQueryResult } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { fetchClusterLinks, fetchClusterLinkState } from "api/cluster-links";
import type {
  McmClusterLinkList,
  LxdClusterLinkState,
} from "types/cluster-link";
import { queryKeys } from "util/queryKeys";

export const useClusterLinks = (
  clusterName?: string,
  enabled = true,
): UseQueryResult<McmClusterLinkList> => {
  return useQuery({
    queryKey: [queryKeys.clusters, queryKeys.links, clusterName ?? null],
    queryFn: async () => fetchClusterLinks(clusterName),
    enabled: clusterName !== "" && enabled,
  });
};

export const useClusterLinkState = (
  clusterName: string,
  link: string,
): UseQueryResult<LxdClusterLinkState> => {
  return useQuery({
    queryKey: [
      queryKeys.clusters,
      queryKeys.links,
      clusterName,
      link,
      queryKeys.state,
    ],
    queryFn: async () => fetchClusterLinkState(clusterName, link),
  });
};
