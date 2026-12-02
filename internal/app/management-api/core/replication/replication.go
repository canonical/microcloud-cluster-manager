// Package replication holds the rules for setting up the replication of a project from a source cluster to a replica
// cluster in a single request.
package replication

import (
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/canonical/lxd/shared/api"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/api/models/v1"
)

const (
	// Timeout bounds the time spent on setting up a replication, including the rollback after a failure.
	Timeout = 60 * time.Second
	// RollbackTimeout is the part of Timeout kept for rolling back after a failure.
	RollbackTimeout = 15 * time.Second
	// OperationPollInterval is the time between two checks of an asynchronous operation.
	OperationPollInterval = 500 * time.Millisecond

	// ProjectClusterLinkKey is the project config key naming the cluster link the project replicates with.
	ProjectClusterLinkKey = "replica.cluster"
	// ReplicatorClusterLinkKey is the replicator config key naming the cluster link the replicator replicates to.
	ReplicatorClusterLinkKey = "cluster"
)

// RequiredAPIExtensions are the LXD API extensions both clusters must support to set up a replication.
var RequiredAPIExtensions = []string{"cluster_links", "replicators", "project_replica_mode"}

// Validate checks that a replication request names all resources it needs.
func Validate(req models.ReplicationsPost) error {
	required := []struct{ field, value string }{
		{"source_cluster", req.SourceCluster},
		{"project", req.Project},
		{"cluster_link", req.ClusterLink},
		{"replica_cluster", req.ReplicaCluster},
		{"replicator.name", req.Replicator.Name},
	}

	for _, r := range required {
		if strings.TrimSpace(r.value) == "" {
			return api.StatusErrorf(http.StatusBadRequest, "Missing %s", r.field)
		}
	}

	if req.SourceCluster == req.ReplicaCluster {
		return api.StatusErrorf(http.StatusBadRequest, "Source and replica cluster must differ")
	}

	link, ok := req.Replicator.Config[ReplicatorClusterLinkKey]
	if ok && link != req.ClusterLink {
		return api.StatusErrorf(http.StatusBadRequest, "Replicator config %q must be empty or match cluster_link %q", ReplicatorClusterLinkKey, req.ClusterLink)
	}

	return nil
}

// CheckAPIExtensions returns an error if the cluster does not support all required API extensions.
func CheckAPIExtensions(server api.Server, clusterName string) error {
	for _, extension := range RequiredAPIExtensions {
		if !slices.Contains(server.APIExtensions, extension) {
			return api.StatusErrorf(http.StatusBadRequest, "Cluster %q does not support required API extension %q", clusterName, extension)
		}
	}

	return nil
}

// CheckSourceProject checks that the project takes no part in a replication yet, other than having the given cluster
// link already configured.
func CheckSourceProject(project api.Project, clusterName string, linkName string) error {
	if project.ReplicaMode != api.ReplicatorProjectModeNone {
		return api.StatusErrorf(http.StatusConflict, "Project %q on cluster %q is already in replica mode %q", project.Name, clusterName, project.ReplicaMode)
	}

	configuredLink := project.Config[ProjectClusterLinkKey]
	if configuredLink != "" && configuredLink != linkName {
		return api.StatusErrorf(http.StatusConflict, "Project %q on cluster %q already replicates with cluster link %q", project.Name, clusterName, configuredLink)
	}

	return nil
}

// CheckReplicaProject checks that an existing replica project can be reused: it takes no part in a replication, has
// no cluster link or the given one configured, and holds no instances. LXD only lists the instances the user may view.
func CheckReplicaProject(project api.Project, clusterName string, linkName string) error {
	err := CheckSourceProject(project, clusterName, linkName)
	if err != nil {
		return err
	}

	for _, usedBy := range project.UsedBy {
		if strings.HasPrefix(usedBy, "/1.0/instances/") {
			return api.StatusErrorf(http.StatusConflict, "Project %q on cluster %q already contains instances", project.Name, clusterName)
		}
	}

	return nil
}

// CheckSourceLink checks that the source cluster link is bidirectional and points at the replica cluster.
func CheckSourceLink(link api.ClusterLink, sourceCluster string, replicaCluster string, replicaUUID string) error {
	if !strings.EqualFold(link.Type, api.ClusterLinkTypeBidirectional) {
		return api.StatusErrorf(http.StatusBadRequest, "Cluster link %q on cluster %q must be %s, not %q", link.Name, sourceCluster, api.ClusterLinkTypeBidirectional, link.Type)
	}

	targetUUID := link.Config["volatile.uuid"]
	if targetUUID == "" || replicaUUID == "" {
		return api.StatusErrorf(http.StatusConflict, "Could not verify that cluster link %q on cluster %q points at cluster %q", link.Name, sourceCluster, replicaCluster)
	}

	if targetUUID != replicaUUID {
		return api.StatusErrorf(http.StatusBadRequest, "Cluster link %q on cluster %q does not point at cluster %q", link.Name, sourceCluster, replicaCluster)
	}

	return nil
}

// CheckLinkState checks that at least one member of the linked cluster is reachable and trusts the source cluster.
// A reachable member that does not trust it reports the link as unauthenticated, e.g. because the identity of the
// source cluster on the linked cluster is missing.
func CheckLinkState(state api.ClusterLinkState, linkName string, sourceCluster string, replicaCluster string) error {
	unauthenticated := false
	for _, member := range state.ClusterLinkMembersState {
		switch member.Status {
		case api.ClusterLinkMemberStatusActive:
			return nil
		case api.ClusterLinkMemberStatusUnauthenticated:
			unauthenticated = true
		}
	}

	if unauthenticated {
		return api.StatusErrorf(http.StatusConflict, "Cluster %q does not trust cluster link %q of cluster %q, check the cluster link identity on cluster %q", replicaCluster, linkName, sourceCluster, replicaCluster)
	}

	return api.StatusErrorf(http.StatusConflict, "Cluster link %q on cluster %q cannot reach cluster %q", linkName, sourceCluster, replicaCluster)
}

// ProjectPutWithClusterLink returns the writable project with the given cluster link configured.
func ProjectPutWithClusterLink(project api.Project, linkName string) api.ProjectPut {
	put := project.Writable()
	put.Config = maps.Clone(put.Config)
	if put.Config == nil {
		put.Config = map[string]string{}
	}

	put.Config[ProjectClusterLinkKey] = linkName
	return put
}

// ReplicatorPost returns the request creating the replicator for the given cluster link.
func ReplicatorPost(replicator models.ReplicationReplicator, linkName string) api.ReplicatorsPost {
	config := maps.Clone(replicator.Config)
	if config == nil {
		config = map[string]string{}
	}

	config[ReplicatorClusterLinkKey] = linkName

	return api.ReplicatorsPost{
		Name: replicator.Name,
		ReplicatorPut: api.ReplicatorPut{
			Description: replicator.Description,
			Config:      config,
		},
	}
}

// OperationResult reports whether an operation finished, and the error it finished with, if any.
func OperationResult(op api.Operation) (done bool, err error) {
	if !op.StatusCode.IsFinal() {
		return false, nil
	}

	if op.StatusCode == api.Success {
		return true, nil
	}

	if op.Err != "" {
		return true, api.StatusErrorf(http.StatusBadGateway, "Operation %q %s: %s", op.ID, strings.ToLower(op.Status), op.Err)
	}

	return true, api.StatusErrorf(http.StatusBadGateway, "Operation %q %s", op.ID, strings.ToLower(op.Status))
}

// ProjectPath returns the cluster connector path of a project.
func ProjectPath(projectName string) string {
	return "/projects/" + url.PathEscape(projectName)
}

// ProjectStatePath returns the cluster connector path of the state of a project.
func ProjectStatePath(projectName string) string {
	return ProjectPath(projectName) + "/state"
}

// ReplicatorsPath returns the cluster connector path of the replicators in a project.
func ReplicatorsPath(projectName string) string {
	return "/replicators?" + projectQuery(projectName)
}

// ReplicatorPath returns the cluster connector path of a replicator in a project.
func ReplicatorPath(projectName string, replicatorName string) string {
	return "/replicators/" + url.PathEscape(replicatorName) + "?" + projectQuery(projectName)
}

// OperationPath returns the cluster connector path of an operation.
func OperationPath(operationID string) string {
	return "/operations/" + url.PathEscape(operationID)
}

func projectQuery(projectName string) string {
	return url.Values{"project": []string{projectName}}.Encode()
}
