package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/canonical/lxd/shared/api"
	"github.com/canonical/microcloud-cluster-manager/internal/app/management-api/core/cluster_link"
	"github.com/canonical/microcloud-cluster-manager/internal/app/management-api/core/replication"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/api/models/v1"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/database/store"
	"github.com/canonical/microcloud-cluster-manager/test/helpers"
)

// fakeReplicationClient answers replication setup requests from canned responses and records the requests that change
// state. A GET without a response is answered with 404, any other request without a response succeeds.
type fakeReplicationClient struct {
	responses map[string]any
	errors    map[string]error
	mutations []string
	payloads  map[string]any
}

func (c *fakeReplicationClient) Request(_ context.Context, cluster store.RemoteClusterWithDetail, method string, path string, payload any, target any) error {
	key := cluster.Name + " " + method + " " + path
	if method != http.MethodGet {
		c.mutations = append(c.mutations, key)
		c.payloads[key] = payload
	}

	err, ok := c.errors[key]
	if ok {
		return err
	}

	resp, ok := c.responses[key]
	if !ok {
		if method == http.MethodGet {
			return api.StatusErrorf(http.StatusNotFound, "not found")
		}

		return nil
	}

	if target == nil {
		return nil
	}

	data, err := json.Marshal(resp)
	if err != nil {
		return err
	}

	return json.Unmarshal(data, target)
}

var (
	replicationSource  = store.RemoteClusterWithDetail{Name: "src", ClusterUUID: "uuid-src"}
	replicationReplica = store.RemoteClusterWithDetail{Name: "rep", ClusterUUID: "uuid-rep"}
)

const (
	sourceStatePut  = "src PUT /projects/default/state"
	replicaStatePut = "rep PUT /projects/default/state"
	replicatorPost  = "src POST /replicators?project=default"
	replicatorDel   = "src DELETE /replicators/rep1?project=default"
	sourceProjPut   = "src PUT /projects/default"
	replicaProjPost = "rep POST /projects"
)

// newFakeReplicationClient returns a client for two clusters that are ready for a replication of project default
// over the cluster links to-rep and to-src.
func newFakeReplicationClient() *fakeReplicationClient {
	server := api.Server{APIExtensions: replication.RequiredAPIExtensions}
	running := api.Operation{ID: "op", StatusCode: api.Running, Status: "Running"}

	return &fakeReplicationClient{
		payloads: map[string]any{},
		errors:   map[string]error{},
		responses: map[string]any{
			"src GET /info":             server,
			"rep GET /info":             server,
			"src GET /projects/default": api.Project{Name: "default", Config: map[string]string{"features.images": "true"}},
			"src GET " + cluster_link.ConnectorPath("src", "to-rep"): api.ClusterLink{
				Name: "to-rep", Type: api.ClusterLinkTypeBidirectional, Config: map[string]string{"volatile.uuid": "uuid-rep"},
			},
			"src GET " + cluster_link.ConnectorPath("src", "to-rep", "state"): api.ClusterLinkState{
				ClusterLinkMembersState: []api.ClusterLinkMemberState{{Status: api.ClusterLinkMemberStatusActive}},
			},
			"rep GET " + cluster_link.ConnectorPath("rep"): []api.ClusterLink{
				{Name: "to-src", Type: api.ClusterLinkTypeBidirectional, Config: map[string]string{"volatile.uuid": "uuid-src"}},
			},
			replicaStatePut:          running,
			"rep GET /operations/op": api.Operation{ID: "op", StatusCode: api.Success, Status: "Success"},
			sourceStatePut:           api.Operation{ID: "op", StatusCode: api.Success, Status: "Success"},
		},
	}
}

func newReplicationRequest() models.ReplicationsPost {
	return models.ReplicationsPost{
		SourceCluster:  "src",
		Project:        "default",
		ClusterLink:    "to-rep",
		ReplicaCluster: "rep",
		Replicator:     models.ReplicationReplicator{Name: "rep1", Config: map[string]string{"schedule": "@daily"}},
	}
}

func runReplicationSetUp(client *fakeReplicationClient) (models.Replication, error) {
	return replication.SetUp(context.Background(), client, replicationSource, replicationReplica, newReplicationRequest())
}

func checkMutations(client *fakeReplicationClient, want ...string) error {
	if !slices.Equal(client.mutations, want) {
		return fmt.Errorf("expected requests %q, got %q", want, client.mutations)
	}

	return nil
}

func testReplicationSetUp_Success() (testName string, testFunc func(t *testing.T)) {
	return "Replication SetUp runs all steps in order", func(t *testing.T) {
		condition := "A setup should configure both projects, demote, create the replicator and promote, in this order"

		client := newFakeReplicationClient()
		result, err := runReplicationSetUp(client)
		if err == nil {
			err = checkMutations(client, sourceProjPut, replicaProjPost, replicaStatePut, replicatorPost, sourceStatePut)
		}

		if err == nil && (result.ReplicaClusterLink != "to-src" || result.Replicator != "rep1") {
			err = fmt.Errorf("unexpected result %+v", result)
		}

		if err == nil {
			put, _ := client.payloads[sourceProjPut].(api.ProjectPut)
			post, _ := client.payloads[replicaProjPost].(api.ProjectsPost)
			replicator, _ := client.payloads[replicatorPost].(api.ReplicatorsPost)
			switch {
			case put.Config["replica.cluster"] != "to-rep" || put.Config["features.images"] != "true":
				err = fmt.Errorf("unexpected source project %+v", put)
			case post.Name != "default" || len(post.Config) != 1 || post.Config["replica.cluster"] != "to-src":
				err = fmt.Errorf("unexpected replica project %+v", post)
			case replicator.Config["cluster"] != "to-rep" || replicator.Config["schedule"] != "@daily":
				err = fmt.Errorf("unexpected replicator %+v", replicator)
			}
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplicationSetUp_ReusesEmptyReplicaProject() (testName string, testFunc func(t *testing.T)) {
	return "Replication SetUp reuses an empty replica project", func(t *testing.T) {
		condition := "An existing empty replica project should be updated instead of created, keeping its config"

		client := newFakeReplicationClient()
		client.responses["rep GET /projects/default"] = api.Project{Name: "default", Config: map[string]string{"limits.cpu": "4"}}

		_, err := runReplicationSetUp(client)
		if err == nil {
			err = checkMutations(client, sourceProjPut, "rep PUT /projects/default", replicaStatePut, replicatorPost, sourceStatePut)
		}

		if err == nil {
			put, _ := client.payloads["rep PUT /projects/default"].(api.ProjectPut)
			if put.Config["replica.cluster"] != "to-src" || put.Config["limits.cpu"] != "4" {
				err = fmt.Errorf("unexpected replica project %+v", put)
			}
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplicationSetUp_PreflightFailure() (testName string, testFunc func(t *testing.T)) {
	return "Replication SetUp changes nothing when the preflight fails", func(t *testing.T) {
		condition := "A replica project linked to another cluster link should be rejected before any change"

		client := newFakeReplicationClient()
		client.responses["rep GET /projects/default"] = api.Project{Name: "default", Config: map[string]string{"replica.cluster": "other"}}

		_, err := runReplicationSetUp(client)
		if !api.StatusErrorCheck(err, http.StatusConflict) {
			err = fmt.Errorf("expected conflict, got %v", err)
		} else {
			err = checkMutations(client)
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplicationSetUp_RollbackAfterAmbiguousReplicatorCreation() (testName string, testFunc func(t *testing.T)) {
	return "Replication SetUp rolls back a replicator creation with an unknown outcome", func(t *testing.T) {
		condition := "A failed replicator creation should be followed by deleting the replicator and restoring the source project"

		client := newFakeReplicationClient()
		client.errors[replicatorPost] = errors.New("connection reset")

		_, err := runReplicationSetUp(client)
		if err == nil || !strings.Contains(err.Error(), "Rollback:") {
			err = fmt.Errorf("expected rollback error, got %v", err)
		} else {
			err = checkMutations(client, sourceProjPut, replicaProjPost, replicaStatePut, replicatorPost, replicatorDel, sourceProjPut)
		}

		if err == nil {
			restored, _ := client.payloads[sourceProjPut].(api.ProjectPut)
			if _, ok := restored.Config["replica.cluster"]; ok {
				err = fmt.Errorf("source project was not restored: %+v", restored)
			}
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplicationSetUp_PromotionOutcome() (testName string, testFunc func(t *testing.T)) {
	return "Replication SetUp only rolls back a promotion that LXD rejected", func(t *testing.T) {
		condition := "A rejected promotion should be rolled back, a promotion with an unknown outcome should not"

		var err error

		rejected := newFakeReplicationClient()
		rejected.errors[sourceStatePut] = api.StatusErrorf(http.StatusBadRequest, "rejected")
		_, setUpErr := runReplicationSetUp(rejected)
		mutationsErr := checkMutations(rejected, sourceProjPut, replicaProjPost, replicaStatePut, replicatorPost, sourceStatePut, replicatorDel, sourceProjPut)
		if !api.StatusErrorCheck(setUpErr, http.StatusBadRequest) || mutationsErr != nil {
			err = errors.Join(err, fmt.Errorf("rejected promotion: error %v, %v", setUpErr, mutationsErr))
		}

		ambiguous := newFakeReplicationClient()
		ambiguous.errors[sourceStatePut] = api.StatusErrorf(http.StatusBadGateway, "tunnel closed")
		_, setUpErr = runReplicationSetUp(ambiguous)
		mutationsErr = checkMutations(ambiguous, sourceProjPut, replicaProjPost, replicaStatePut, replicatorPost, sourceStatePut)
		if setUpErr == nil || !strings.Contains(setUpErr.Error(), "Rollback skipped") || mutationsErr != nil {
			err = errors.Join(err, fmt.Errorf("ambiguous promotion: error %v, %v", setUpErr, mutationsErr))
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}
