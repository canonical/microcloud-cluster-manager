import type { ResolvedClusterLink } from "types/cluster";
import type { ReplicationPost } from "types/replication";
import { isBidirectional } from "util/clusterLinks";

export interface CreateReplicationFormValues {
  project: string;
  clusterLink: string;
  replicatorName: string;
  replicatorDescription: string;
  schedule: string;
}

// Only bidirectional links pointing at a managed cluster can be used for a replication.
export const getReplicationLinks = (
  links: ResolvedClusterLink[],
): ResolvedClusterLink[] =>
  links.filter(
    (link) => isBidirectional(link.link) && link.target_cluster !== null,
  );

export const buildReplicationPost = (
  sourceCluster: string,
  replicaCluster: string,
  values: CreateReplicationFormValues,
): ReplicationPost => {
  const schedule = values.schedule.trim();

  return {
    source_cluster: sourceCluster,
    project: values.project,
    cluster_link: values.clusterLink,
    replica_cluster: replicaCluster,
    replicator: {
      name: values.replicatorName.trim(),
      description: values.replicatorDescription,
      config: schedule ? { schedule } : {},
    },
  };
};
