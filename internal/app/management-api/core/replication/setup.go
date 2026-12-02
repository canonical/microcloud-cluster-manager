package replication

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/canonical/lxd/shared/api"
	"github.com/canonical/microcloud-cluster-manager/internal/app/management-api/core/cluster_link"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/api/models/v1"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/database/store"
)

// Client sends a request for a managed cluster to its cluster connector. The payload is sent as JSON body unless it is
// nil, and the metadata of the response is decoded into target unless it is nil. A non-2xx response is returned as an
// error carrying the upstream status code.
type Client interface {
	Request(ctx context.Context, cluster store.RemoteClusterWithDetail, method string, path string, payload any, target any) error
}

// SetUp sets up the replication of a project from the source cluster to the replica cluster. All checks run before
// the first change. A failed setup rolls back the changes made on the source cluster, the replica project is left in
// place.
func SetUp(ctx context.Context, client Client, source store.RemoteClusterWithDetail, replica store.RemoteClusterWithDetail, req models.ReplicationsPost) (models.Replication, error) {
	s := &setup{ctx: ctx, client: client, req: req, source: source, replica: replica}

	err := s.check()
	if err != nil {
		return models.Replication{}, err
	}

	err = s.apply()
	if err != nil {
		return models.Replication{}, s.rollback(err)
	}

	return models.Replication{
		SourceCluster:      source.Name,
		Project:            req.Project,
		SourceClusterLink:  req.ClusterLink,
		ReplicaCluster:     replica.Name,
		ReplicaClusterLink: s.replicaLink,
		Replicator:         req.Replicator.Name,
	}, nil
}

// setup tracks the progress of a replication setup, to know what to roll back after a failure. A step is recorded
// before its request is sent, since a failed request may still have been applied, and undoing a step that was not
// applied is harmless.
type setup struct {
	ctx     context.Context
	client  Client
	req     models.ReplicationsPost
	source  store.RemoteClusterWithDetail
	replica store.RemoteClusterWithDetail

	sourceProject api.Project
	// replicaProject is the existing project on the replica cluster, or nil if it is to be created.
	replicaProject *api.Project
	replicaLink    string

	sourceProjectChanged  bool
	replicaProjectChanged bool
	replicatorCreated     bool
	// promotePending reports that LXD may have accepted the promotion of the source project, but it was not seen to
	// finish.
	promotePending bool
}

// check is the preflight of the setup. It verifies everything that can be verified before the first change and
// stops at the first failed check.
func (s *setup) check() error {
	for _, cluster := range []store.RemoteClusterWithDetail{s.source, s.replica} {
		var server api.Server
		err := s.get(cluster, "/info", &server)
		if err != nil {
			return fmt.Errorf("Failed to load the server information of cluster %q: %w", cluster.Name, err)
		}

		err = CheckAPIExtensions(server, cluster.Name)
		if err != nil {
			return err
		}
	}

	err := s.get(s.source, ProjectPath(s.req.Project), &s.sourceProject)
	if err != nil {
		return fmt.Errorf("Failed to load project %q on cluster %q: %w", s.req.Project, s.source.Name, err)
	}

	err = CheckSourceProject(s.sourceProject, s.source.Name, s.req.ClusterLink)
	if err != nil {
		return err
	}

	var sourceLink api.ClusterLink
	err = s.get(s.source, cluster_link.ConnectorPath(s.source.Name, s.req.ClusterLink), &sourceLink)
	if err != nil {
		return fmt.Errorf("Failed to load cluster link %q on cluster %q: %w", s.req.ClusterLink, s.source.Name, err)
	}

	err = CheckSourceLink(sourceLink, s.source.Name, s.replica.Name, s.replica.ClusterUUID)
	if err != nil {
		return err
	}

	var linkState api.ClusterLinkState
	err = s.get(s.source, cluster_link.ConnectorPath(s.source.Name, s.req.ClusterLink, "state"), &linkState)
	if err != nil {
		return fmt.Errorf("Failed to load the state of cluster link %q on cluster %q: %w", s.req.ClusterLink, s.source.Name, err)
	}

	err = CheckLinkState(linkState, s.req.ClusterLink, s.source.Name, s.replica.Name)
	if err != nil {
		return err
	}

	var replicaLinks []api.ClusterLink
	err = s.get(s.replica, cluster_link.ConnectorPath(s.replica.Name), &replicaLinks)
	if err != nil {
		return fmt.Errorf("Failed to load cluster links on cluster %q: %w", s.replica.Name, err)
	}

	reverseLink, unresolved := cluster_link.FindReverseLinkByUUID(replicaLinks, s.source.ClusterUUID)
	if reverseLink == nil {
		if unresolved {
			return api.StatusErrorf(http.StatusConflict, "Could not verify which cluster link on cluster %q points at cluster %q", s.replica.Name, s.source.Name)
		}

		return api.StatusErrorf(http.StatusNotFound, "No %s cluster link on cluster %q points at cluster %q", api.ClusterLinkTypeBidirectional, s.replica.Name, s.source.Name)
	}

	s.replicaLink = reverseLink.Name

	var replicaProject api.Project
	err = s.get(s.replica, ProjectPath(s.req.Project), &replicaProject)
	if err == nil {
		err = CheckReplicaProject(replicaProject, s.replica.Name, s.replicaLink)
		if err != nil {
			return err
		}

		s.replicaProject = &replicaProject
	} else if !api.StatusErrorCheck(err, http.StatusNotFound) {
		return fmt.Errorf("Failed to load project %q on cluster %q: %w", s.req.Project, s.replica.Name, err)
	}

	err = s.get(s.source, ReplicatorPath(s.req.Project, s.req.Replicator.Name), nil)
	if err == nil {
		return api.StatusErrorf(http.StatusConflict, "Replicator %q already exists in project %q on cluster %q", s.req.Replicator.Name, s.req.Project, s.source.Name)
	}

	if !api.StatusErrorCheck(err, http.StatusNotFound) {
		return fmt.Errorf("Failed to load replicator %q in project %q on cluster %q: %w", s.req.Replicator.Name, s.req.Project, s.source.Name, err)
	}

	return nil
}

// apply runs the replication setup steps in order and records each step before it is run.
func (s *setup) apply() error {
	// Step 1: set the cluster link in the source project configuration.
	if s.sourceProject.Config[ProjectClusterLinkKey] != s.req.ClusterLink {
		s.sourceProjectChanged = true
		err := s.send(s.source, http.MethodPut, ProjectPath(s.req.Project), ProjectPutWithClusterLink(s.sourceProject, s.req.ClusterLink), nil)
		if err != nil {
			return fmt.Errorf("Failed to set cluster link %q in project %q on cluster %q: %w", s.req.ClusterLink, s.req.Project, s.source.Name, err)
		}
	}

	// Steps 2 and 3: create the replica project, or reuse the existing one, with the matching cluster link set.
	s.replicaProjectChanged = true
	var err error
	if s.replicaProject == nil {
		post := api.ProjectsPost{Name: s.req.Project, ProjectPut: ProjectPutWithClusterLink(api.Project{}, s.replicaLink)}
		err = s.send(s.replica, http.MethodPost, "/projects", post, nil)
	} else if s.replicaProject.Config[ProjectClusterLinkKey] != s.replicaLink {
		err = s.send(s.replica, http.MethodPut, ProjectPath(s.req.Project), ProjectPutWithClusterLink(*s.replicaProject, s.replicaLink), nil)
	}

	if err != nil {
		return fmt.Errorf("Failed to set up project %q with cluster link %q on cluster %q: %w", s.req.Project, s.replicaLink, s.replica.Name, err)
	}

	// Step 4: demote the replica project to standby.
	_, err = s.setReplicaMode(s.replica, api.ReplicatorProjectModeStandby)
	if err != nil {
		return fmt.Errorf("Failed to demote project %q on cluster %q to %s: %w", s.req.Project, s.replica.Name, api.ReplicatorProjectModeStandby, err)
	}

	// Step 5: create the replicator on the source cluster.
	s.replicatorCreated = true
	err = s.send(s.source, http.MethodPost, ReplicatorsPath(s.req.Project), ReplicatorPost(s.req.Replicator, s.req.ClusterLink), nil)
	if err != nil {
		return fmt.Errorf("Failed to create replicator %q in project %q on cluster %q: %w", s.req.Replicator.Name, s.req.Project, s.source.Name, err)
	}

	// Step 6: promote the source project to leader.
	s.promotePending, err = s.setReplicaMode(s.source, api.ReplicatorProjectModeLeader)
	if err != nil {
		return fmt.Errorf("Failed to promote project %q on cluster %q to %s: %w", s.req.Project, s.source.Name, api.ReplicatorProjectModeLeader, err)
	}

	return nil
}

// rollback undoes the recorded steps on the source cluster in reverse order on a best-effort basis and returns the
// cause extended with the rollback outcome. The replica project is left in place. If the promotion of the source
// project may still complete, nothing is undone, since that would leave a leader without replicator and cluster link.
func (s *setup) rollback(cause error) error {
	if s.promotePending {
		return fmt.Errorf("%w. Rollback skipped: the promotion of project %q on cluster %q may still complete, check its replica mode", cause, s.req.Project, s.source.Name)
	}

	// The setup deadline may have passed already, the rollback gets its own.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(s.ctx), RollbackTimeout)
	defer cancel()

	rollback := *s
	rollback.ctx = ctx

	var notes []string
	if s.replicatorCreated {
		err := rollback.send(s.source, http.MethodDelete, ReplicatorPath(s.req.Project, s.req.Replicator.Name), nil, nil)
		switch {
		case api.StatusErrorCheck(err, http.StatusNotFound):
		case err != nil:
			notes = append(notes, fmt.Sprintf("failed to delete replicator %q on cluster %q: %v", s.req.Replicator.Name, s.source.Name, err))
		default:
			notes = append(notes, fmt.Sprintf("deleted replicator %q on cluster %q", s.req.Replicator.Name, s.source.Name))
		}
	}

	if s.sourceProjectChanged {
		err := rollback.send(s.source, http.MethodPut, ProjectPath(s.req.Project), s.sourceProject.Writable(), nil)
		if err != nil {
			notes = append(notes, fmt.Sprintf("failed to restore the configuration of project %q on cluster %q: %v", s.req.Project, s.source.Name, err))
		} else {
			notes = append(notes, fmt.Sprintf("restored the configuration of project %q on cluster %q", s.req.Project, s.source.Name))
		}
	}

	if s.replicaProjectChanged {
		notes = append(notes, fmt.Sprintf("project %q on cluster %q is left as is", s.req.Project, s.replica.Name))
	}

	if len(notes) == 0 {
		return cause
	}

	return fmt.Errorf("%w. Rollback: %s", cause, strings.Join(notes, "; "))
}

// setReplicaMode updates the replica mode of the project on the given cluster and waits for the operation to finish.
// pending reports that LXD may have accepted the update, but the operation was not seen to finish.
func (s *setup) setReplicaMode(cluster store.RemoteClusterWithDetail, mode string) (pending bool, err error) {
	var op api.Operation
	err = s.send(cluster, http.MethodPut, ProjectStatePath(s.req.Project), api.ProjectStatePut{ReplicaMode: mode}, &op)
	if err != nil {
		// Only a rejection by LXD proves that the update was not accepted.
		return !api.StatusErrorCheck(err, http.StatusBadRequest, http.StatusForbidden, http.StatusNotFound, http.StatusConflict), err
	}

	if op.ID == "" {
		return false, api.StatusErrorf(http.StatusBadGateway, "Cluster %q did not return an operation", cluster.Name)
	}

	for {
		done, err := OperationResult(op)
		if done {
			return false, err
		}

		select {
		case <-s.ctx.Done():
			return true, api.StatusErrorf(http.StatusGatewayTimeout, "Timed out waiting for operation %q on cluster %q", op.ID, cluster.Name)
		case <-time.After(OperationPollInterval):
		}

		err = s.get(cluster, OperationPath(op.ID), &op)
		if err != nil {
			return true, fmt.Errorf("Failed to load operation %q on cluster %q: %w", op.ID, cluster.Name, err)
		}
	}
}

func (s *setup) get(cluster store.RemoteClusterWithDetail, path string, target any) error {
	return s.client.Request(s.ctx, cluster, http.MethodGet, path, nil, target)
}

func (s *setup) send(cluster store.RemoteClusterWithDetail, method string, path string, payload any, target any) error {
	return s.client.Request(s.ctx, cluster, method, path, payload, target)
}
