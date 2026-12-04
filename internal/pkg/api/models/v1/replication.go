package models

// ReplicationReplicator holds the settings of the replicator created on the source cluster.
type ReplicationReplicator struct {
	Name        string            `json:"name"`
	Description string            `json:"description"`
	Config      map[string]string `json:"config"`
}

// ReplicationsPost is the request to set up the replication of a project from a source cluster to a replica cluster.
type ReplicationsPost struct {
	SourceCluster  string                `json:"source_cluster"`
	Project        string                `json:"project"`
	ClusterLink    string                `json:"cluster_link"`
	ReplicaCluster string                `json:"replica_cluster"`
	Replicator     ReplicationReplicator `json:"replicator"`
}

// Replication describes a replication set up between a source cluster and a replica cluster.
type Replication struct {
	SourceCluster      string `json:"source_cluster"`
	Project            string `json:"project"`
	SourceClusterLink  string `json:"source_cluster_link"`
	ReplicaCluster     string `json:"replica_cluster"`
	ReplicaClusterLink string `json:"replica_cluster_link"`
	Replicator         string `json:"replicator"`
}
