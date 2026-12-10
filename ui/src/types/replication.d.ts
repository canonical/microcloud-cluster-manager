export interface ReplicationPost {
  source_cluster: string;
  project: string;
  cluster_link: string;
  replica_cluster: string;
  replicator: {
    name: string;
    description?: string;
    config?: Record<string, string>;
  };
}

export interface Replication {
  source_cluster: string;
  project: string;
  source_cluster_link: string;
  replica_cluster: string;
  replica_cluster_link: string;
  replicator: string;
}
