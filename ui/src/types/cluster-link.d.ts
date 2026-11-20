interface LxdClusterLink {
  name: string;
  description?: string;
  type: ClusterLinkType;
  used_by?: string[];
  config?: {
    "volatile.addresses"?: string;
    "volatile.uuid"?: string;
    "volatile.pending_address"?: string;
    "volatile.pending_certificate"?: string;
  };
}

export interface McmClusterLink {
  link: LxdClusterLink;
  source_cluster: string;
  target_cluster: string | null;
}

export interface McmClusterLinkListError {
  cluster: string;
  error: string;
}

export interface McmClusterLinkList {
  cluster_links: McmClusterLink[];
  errors: McmClusterLinkListError[];
}

export interface McmClusterLinkPost {
  target_cluster: string;
  name: string;
  source_auth_groups: string[];
  target_auth_groups?: string[];
  description: string;
  type: ClusterLinkType;
  remote_address?: string;
}

export type ClusterLinkType = "bidirectional" | "unidirectional" | "public";

export interface LxdClusterLinkState {
  cluster_link_members: LxdClusterLinkMemberState[];
}

export type StatusCaption = "Pending" | "Reachable" | "Unreachable";

export interface LxdClusterLinkMemberState {
  address: string;
  server_name: string;
  status: "Active" | "Unreachable" | "Unauthenticated";
}
