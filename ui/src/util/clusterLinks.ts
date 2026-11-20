import type { QueryClient } from "@tanstack/react-query";
import type { Cluster } from "types/cluster";
import type {
  ClusterLinkType,
  LxdClusterLinkMemberState,
  LxdClusterLinkState,
  McmClusterLink,
  StatusCaption,
} from "types/cluster-link";
import type { LxdIdentity } from "types/permissions";
import { queryKeys } from "util/queryKeys";

export const getLinkAddresses = ({ link }: McmClusterLink): string[] => {
  return (
    link.config?.["volatile.addresses"]
      ?.split(",")
      .map((address) => address.trim())
      .filter(Boolean) ?? []
  );
};

// Pending addresses are shown before the link has confirmed addresses.
export const getLinkDisplayAddresses = (
  clusterLink: McmClusterLink,
): string[] => {
  const addresses = getLinkAddresses(clusterLink);
  const pendingAddress =
    clusterLink.link.config?.["volatile.pending_address"]?.trim();

  return addresses.length || !pendingAddress ? addresses : [pendingAddress];
};

export interface ClusterLinkFilter {
  queries: string[];
  types: string[];
}

export const filterClusterLinks = (
  links: McmClusterLink[],
  filters: ClusterLinkFilter,
): McmClusterLink[] => {
  const queries = filters.queries.map((query) => query.toLowerCase());
  return links.filter((clusterLink) => {
    const { source_cluster, link, target_cluster } = clusterLink;
    if (
      filters.types.length &&
      !filters.types.includes(link.type.toLowerCase())
    ) {
      return false;
    }
    if (!queries.length) {
      return true;
    }

    const fields = [
      source_cluster,
      link.name,
      link.description ?? "",
      target_cluster ?? "",
      ...getLinkDisplayAddresses(clusterLink),
    ].map((value) => value.toLowerCase());
    return queries.every((query) =>
      fields.some((value) => value.includes(query)),
    );
  });
};

export const getClusterLinkId = ({
  source_cluster,
  link,
}: McmClusterLink): string => `${source_cluster}/${link.name}`;

interface ClusterLinkSourceGroup {
  sourceCluster: string;
  links: McmClusterLink[];
}

// Groups links by their source cluster, keeping the cluster order of the
// input. Groups without links are omitted.
export const groupGlobalClusterLinks = (
  links: McmClusterLink[],
): ClusterLinkSourceGroup[] => {
  const groupsByCluster = new Map<string, ClusterLinkSourceGroup>();
  for (const clusterLink of links) {
    const group = groupsByCluster.get(clusterLink.source_cluster);
    if (group) {
      group.links.push(clusterLink);
    } else {
      groupsByCluster.set(clusterLink.source_cluster, {
        sourceCluster: clusterLink.source_cluster,
        links: [clusterLink],
      });
    }
  }
  return [...groupsByCluster.values()];
};

export const getClusterLinkSortData = (
  clusterLink: McmClusterLink,
): Record<string, string | number> => {
  const { link, target_cluster } = clusterLink;
  return {
    name: link.name.toLowerCase(),
    type: link.type.toLowerCase(),
    target: (target_cluster ?? "").toLowerCase(),
    description: (link.description ?? "").toLowerCase(),
    usedBy: link.used_by?.length ?? 0,
    addresses: getLinkDisplayAddresses(clusterLink).join(",").toLowerCase(),
  };
};

export const CLUSTER_LINK_GROUP_SORT_COLUMN = "cluster";

// Keep each source cluster contiguous so its rows can span pages.
export const sortGlobalClusterLinks = (
  links: McmClusterLink[],
  column: string | null | undefined,
  direction: "ascending" | "descending",
): McmClusterLink[] => {
  const groups = groupGlobalClusterLinks(links);
  const order = direction === "ascending" ? 1 : -1;
  if (column === CLUSTER_LINK_GROUP_SORT_COLUMN) {
    groups.sort(
      (a, b) => order * a.sourceCluster.localeCompare(b.sourceCluster),
    );
  }
  if (!column || column === CLUSTER_LINK_GROUP_SORT_COLUMN) {
    return groups.flatMap((group) => group.links);
  }

  return groups.flatMap(({ links }) =>
    links
      .map((link) => ({ link, value: getClusterLinkSortData(link)[column] }))
      .sort((a, b) => {
        if (a.value < b.value) return -order;
        if (a.value > b.value) return order;
        return 0;
      })
      .map(({ link }) => link),
  );
};

export const isBidirectional = (type: ClusterLinkType): boolean => {
  return type.toLowerCase() === "bidirectional";
};

export const isUnidirectional = (type: ClusterLinkType): boolean => {
  return type.toLowerCase() === "unidirectional";
};

export const isPublic = (type: ClusterLinkType): boolean => {
  return type.toLowerCase() === "public";
};

// Deleting a bidirectional link also deletes its reverse link on the target
// cluster; deleting a unidirectional link also deletes its link identity there.
export const hasTargetCleanup = (type: ClusterLinkType): boolean => {
  return isBidirectional(type) || isUnidirectional(type);
};

export const isClusterLinkTargetPending = ({
  link,
}: McmClusterLink): boolean => {
  return hasTargetCleanup(link.type) && !link.config?.["volatile.uuid"];
};

export const clusterLinkTargetPendingMessage =
  "Target-side changes through Cluster Manager are unavailable until LXD records the target cluster’s UUID in the cluster link. LXD attempts to refresh the link every 24 hours.";

export const invalidateClusterLinkQueries = async (
  queryClient: QueryClient,
  ...clusters: string[]
): Promise<void> => {
  await Promise.all(
    [null, ...clusters].map(async (cluster) =>
      queryClient.invalidateQueries({
        queryKey: [queryKeys.clusters, queryKeys.links, cluster],
      }),
    ),
  );
};

export const invalidateClusterIdentityQueries = async (
  queryClient: QueryClient,
  cluster: string,
  membershipChanged: boolean,
): Promise<void> => {
  const refresh = [
    queryClient.invalidateQueries({
      queryKey: [queryKeys.clusters, queryKeys.identities, cluster],
    }),
  ];
  // The auth-group response includes the identities assigned to each group.
  if (membershipChanged) {
    refresh.push(
      queryClient.invalidateQueries({
        queryKey: [queryKeys.clusters, queryKeys.authGroups, cluster],
      }),
    );
  }
  await Promise.all(refresh);
};

// Target cleanup requires the UUID recorded on the link and a registered tunnel.
export const canCleanUpTarget = (
  { link }: McmClusterLink,
  targetCluster?: Cluster,
): boolean =>
  hasTargetCleanup(link.type) &&
  !!link.config?.["volatile.uuid"] &&
  !!targetCluster?.tunnel_registered;

export const findCluster = (
  clusters: Cluster[],
  name: string | null,
): Cluster | undefined =>
  name ? clusters.find((cluster) => cluster.name === name) : undefined;

export const getLinkIdentity = (
  identities: LxdIdentity[],
  linkName: string | undefined | null,
) => {
  if (!linkName) return undefined;

  return identities.find(
    (identity) =>
      identity.name === linkName &&
      identity.type.startsWith("Cluster link certificate"),
  );
};

// Public links never present a client certificate, so LXD reports a reachable remote as "Unauthenticated"
const isReachableMember = (
  member: LxdClusterLinkMemberState,
  type: ClusterLinkType,
): boolean => {
  return (
    member.status === "Active" ||
    (type === "public" && member.status === "Unauthenticated")
  );
};

export const getClusterLinksStatus = (
  { link }: McmClusterLink,
  identity?: LxdIdentity,
  state?: LxdClusterLinkState,
): StatusCaption => {
  if (identity?.type.toLowerCase().includes("(pending)")) {
    return "Pending";
  }
  // A public link gets confirmed addresses when its certificate is accepted.
  if (link.type === "public" && !link.config?.["volatile.addresses"]) {
    return "Pending";
  }
  if (
    state?.cluster_link_members.some((member) =>
      isReachableMember(member, link.type),
    )
  ) {
    return "Reachable";
  }
  return "Unreachable";
};

export const findClusterLinkIdentity = (
  identities: LxdIdentity[],
  fingerprint: string,
): LxdIdentity | undefined => {
  return identities.find(
    (identity) =>
      identity.authentication_method === "tls" &&
      identity.type === "Cluster link certificate" &&
      identity.id.toLowerCase() === fingerprint.toLowerCase(),
  );
};
