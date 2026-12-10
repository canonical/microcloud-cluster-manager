import type { UseQueryResult } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { fetchProjects } from "api/projects";
import type { LxdProject } from "types/project";
import { queryKeys } from "util/queryKeys";

export const useProjects = (
  clusterName: string,
  enabled = true,
): UseQueryResult<LxdProject[]> => {
  return useQuery({
    queryKey: [queryKeys.clusters, clusterName, queryKeys.projects],
    queryFn: async () => fetchProjects(clusterName),
    enabled: !!clusterName && enabled,
  });
};
