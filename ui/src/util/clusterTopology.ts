import type { ClusterLinkType, ResolvedClusterLink } from "types/cluster";

export interface ClusterLinkTopologyItem {
  clusterLink: ResolvedClusterLink["link"];
  id: string;
  name: string;
  type: ClusterLinkType;
  targetClusterName?: string;
  hasMore: boolean | undefined;
}

export const toClusterLinkTopologyItem = (
  link: ResolvedClusterLink,
  onwardLinks?: ResolvedClusterLink[],
): ClusterLinkTopologyItem => {
  const hasMore =
    onwardLinks === undefined
      ? undefined
      : onwardLinks.some(
          (onwardLink) => onwardLink.target_cluster !== link.source_cluster,
        );

  return {
    clusterLink: link.link,
    id: link.link.name,
    name: link.link.name,
    type: link.link.type,
    targetClusterName: link.target_cluster ?? undefined,
    hasMore,
  };
};
